import Foundation
import Network
import QuartzCore
import UserNotifications

struct TranscriptEntry: Identifiable, Equatable {
    let id: Int
    var original: String
    var translation: String
    var language: String?
    var inputFinished = false
    var outputFinished = false
}

enum StatusKind { case idle, working, ok, problem }

struct EngineState: Equatable {
    var running = false
    var statusText = "Hazır"
    var statusKind: StatusKind = .idle
    var entries: [TranscriptEntry] = []
    var level: Double = 0
    var speaking = false
    var errorMessage: String?
    var errorKeyRelated = false
    var headphones = false
    var outputName: String?
    var inputName: String?
    var micNote: String?
}

struct EngineConfig {
    var apiKey: String
    var source: String
    var target: String
    var mic: MicSource
    var speak: Bool
    var gain: Double = 3
    var voice: String = ""
}

/// Mikrofon → konuşma algılama → Gemini Live → kulaklık.
/// Tüm durum tek bir seri kuyrukta tutulur; arayüze anlık görüntü gönderilir.
final class TranslationEngine {
    private let queue = DispatchQueue(label: "engine", qos: .userInitiated)
    private lazy var opQueue: OperationQueue = {
        let q = OperationQueue()
        q.underlyingQueue = queue
        q.maxConcurrentOperationCount = 1
        return q
    }()
    private lazy var audio = AudioIO(queue: queue)
    private let vad = VoiceActivityDetector()
    private let pathMonitor = NWPathMonitor()

    var onState: ((EngineState) -> Void)?   // ana iş parçacığında çağrılır

    private var state = EngineState()
    private var config: EngineConfig?
    private var online = true

    private var active: LiveSession?
    private var replacement: LiveSession?
    private var attempt = 0
    private var reconnectWork: DispatchWorkItem?
    private var inputCloseWork: DispatchWorkItem?
    private var lastSentAt: CFTimeInterval = 0
    private var frameCount = 0

    private static let packetFrames = 5        // 100 ms
    private static let backlogFrames = 150     // 3 sn
    private static let tailFrames = 125        // 2,5 sn
    private var tailLeft = 0
    private var targetGain = 3.0
    private var gain = 3.0
    private var voiceFailed = false
    private var packet: [[Int16]] = []
    private var backlog: [[Int16]] = []

    // Metin eşleştirme
    private var nextId = 1
    private var inputId = -1
    private var outputId = -1
    private var lastOutputAt: CFTimeInterval = 0

    init() {
        queue.async { [self] in
            audio.onFrame = { [weak self] f in self?.onFrame(f) }
            audio.onRouteChanged = { [weak self] r in self?.onRoute(r) }
            audio.onNote = { [weak self] n in
                guard let self else { return }
                self.state.micNote = n
                self.publish()
            }
            onRoute(AudioIO.currentRoute())
        }
        pathMonitor.pathUpdateHandler = { [weak self] path in
            self?.onNetwork(path.status == .satisfied)
        }
        pathMonitor.start(queue: queue)
    }

    // MARK: - Genel

    func start(_ cfg: EngineConfig) {
        queue.async { [self] in
            guard !state.running else { return }
            config = cfg
            state.entries = []
            state.errorMessage = nil
            state.micNote = nil
            nextId = 1; inputId = -1; outputId = -1
            vad.reset(); packet = []; backlog = []; attempt = 0; tailLeft = 0
            targetGain = cfg.gain; gain = cfg.gain; voiceFailed = false
            audio.speakEnabled = cfg.speak
            do {
                try audio.start(mic: cfg.mic)
            } catch {
                audio.stop()
                fail("Mikrofon açılamadı: \(error.localizedDescription)", keyRelated: false)
                return
            }
            state.running = true
            setStatus("Bağlanıyor…", .working)
            openSession(asReplacement: false)
        }
    }

    func stop() {
        queue.async { [self] in shutdown(status: "Hazır") }
    }

    func dismissError() {
        queue.async { [self] in state.errorMessage = nil; publish() }
    }

    func refreshRoute() {
        queue.async { [self] in onRoute(AudioIO.currentRoute()) }
    }

    // MARK: - Oturum

    private func openSession(asReplacement: Bool) {
        guard state.running, let cfg = config else { return }
        guard online else {
            setStatus("İnternet bağlantısı yok — gelince otomatik devam edecek", .problem)
            return
        }
        if !asReplacement { setStatus(attempt == 0 ? "Bağlanıyor…" : state.statusText, .working) }
        let s = LiveSession(apiKey: cfg.apiKey, source: cfg.source, target: cfg.target,
                            voice: voiceFailed ? "" : cfg.voice, queue: opQueue)
        s.onReady = { [weak self] s in self?.onReady(s) }
        s.onMessage = { [weak self] s, m in self?.onMessage(s, m) }
        s.onClose = { [weak self] s, c, r in self?.onClosed(s, c, r) }
        if asReplacement { replacement = s } else { active = s }
        s.start()
    }

    private func onReady(_ s: LiveSession) {
        guard state.running else { s.close(); return }
        if s === replacement {
            let old = active
            active = s
            replacement = nil
            queue.asyncAfter(deadline: .now() + 4) { old?.close() }
        }
        guard s === active else { return }
        attempt = 0
        lastSentAt = CACurrentMediaTime()
        setStatus(vad.isSpeaking ? "Konuşma algılandı, çevriliyor…" : "Dinliyor", .ok)
        if !backlog.isEmpty && vad.isSpeaking {
            stride(from: 0, to: backlog.count, by: Self.packetFrames).forEach { i in
                s.sendAudio(Array(backlog[i..<min(i + Self.packetFrames, backlog.count)]))
            }
            lastSentAt = CACurrentMediaTime()
        }
        backlog = []
        Notifier.clearConnectionAlert()
    }

    private func onMessage(_ s: LiveSession, _ msg: [String: Any]) {
        if msg["goAway"] != nil, s === active, replacement == nil {
            openSession(asReplacement: true)
        }
        guard s === active, let sc = msg["serverContent"] as? [String: Any] else { return }
        if let it = sc["inputTranscription"] as? [String: Any] {
            onInputText(it["text"] as? String ?? "", it["finished"] as? Bool ?? false, it["languageCode"] as? String)
        }
        if let turn = sc["modelTurn"] as? [String: Any], let parts = turn["parts"] as? [[String: Any]] {
            for p in parts {
                if let inline = p["inlineData"] as? [String: Any], let b64 = inline["data"] as? String,
                   let data = Data(base64Encoded: b64) {
                    audio.play(pcm24: data)
                }
            }
        }
        if let ot = sc["outputTranscription"] as? [String: Any] {
            onOutputText(ot["text"] as? String ?? "", ot["finished"] as? Bool ?? false)
        }
        if sc["turnComplete"] as? Bool == true { onTurnComplete() }
    }

    private struct CloseInfo { var fatal = false; var quota = false; var message: String }

    private func classify(_ code: Int, _ reason: String) -> CloseInfo {
        let r = reason.lowercased()
        if ["api key", "permission", "unauthenticated", "not valid"].contains(where: { r.contains($0) }) || r.range(of: "invalid.*key", options: .regularExpression) != nil {
            return CloseInfo(fatal: true, message: "API anahtarı geçersiz: \(reason)")
        }
        if ["quota", "resource_exhausted", "rate"].contains(where: { r.contains($0) }) {
            return CloseInfo(quota: true, message: "Ücretsiz kullanım sınırı aşıldı, biraz bekleniyor.")
        }
        if r.contains("not found") || r.contains("not supported") {
            return CloseInfo(fatal: true, message: "Model veya ayar desteklenmiyor: \(reason)")
        }
        return CloseInfo(message: "Bağlantı koptu" + (reason.isEmpty ? "" : ": \(reason)"))
    }

    private func onClosed(_ s: LiveSession, _ code: Int, _ reason: String) {
        if s.closedByUs || !state.running { return }
        // Seçilen ses kabul edilmezse konuşanın kendi sesiyle devam et.
        if !s.voice.isEmpty, reason.range(of: "voice|speech_?config", options: [.regularExpression, .caseInsensitive]) != nil {
            voiceFailed = true
            state.errorMessage = "Seçilen ses kullanılamadı, konuşanın kendi sesine geçildi. (\(reason))"
            state.errorKeyRelated = false
            if s === replacement { replacement = nil }
            if s === active { active = nil }
            openSession(asReplacement: active != nil)
            return
        }
        let info = classify(code, reason)
        if s === replacement {
            replacement = nil
            if info.fatal { fail(info.message, keyRelated: true); return }
            queue.asyncAfter(deadline: .now() + 2) { [weak self] in
                guard let self, self.state.running, self.replacement == nil, self.active?.ready == true else { return }
                self.openSession(asReplacement: true)
            }
            return
        }
        guard s === active else { return }
        active = nil
        if info.fatal { fail(info.message, keyRelated: true); return }
        if let r = replacement, r.ready { active = r; replacement = nil; return }
        scheduleReconnect(info)
    }

    private func scheduleReconnect(_ info: CloseInfo) {
        reconnectWork?.cancel()
        guard online else {
            setStatus("İnternet bağlantısı yok — gelince otomatik devam edecek", .problem)
            return
        }
        let steps: [Double] = [1, 2, 4, 8, 16, 30]
        var base = steps[min(attempt, steps.count - 1)]
        if info.quota { base = max(20, base) }
        attempt += 1
        setStatus("\(info.message) — \(Int(base)) sn içinde yeniden deneniyor (\(attempt). deneme)", .problem)
        if attempt == 2 { Notifier.connectionLost() }
        let w = DispatchWorkItem { [weak self] in
            guard let self, self.state.running else { return }
            self.openSession(asReplacement: false)
        }
        reconnectWork = w
        queue.asyncAfter(deadline: .now() + base + Double.random(in: 0...0.5), execute: w)
    }

    private func onNetwork(_ isOnline: Bool) {
        let was = online
        online = isOnline
        guard state.running else { return }
        if !isOnline {
            setStatus("İnternet bağlantısı yok — gelince otomatik devam edecek", .problem)
            if was { Notifier.connectionLost() }
        } else if !was, active?.ready != true {
            reconnectWork?.cancel()
            attempt = 0
            if let a = active { a.close(); active = nil }
            openSession(asReplacement: false)
        }
    }

    private func fail(_ message: String, keyRelated: Bool) {
        shutdown(status: "Hazır")
        state.errorMessage = message
        state.errorKeyRelated = keyRelated
        publish()
        Notifier.stopped(message)
    }

    private func shutdown(status: String) {
        reconnectWork?.cancel(); reconnectWork = nil
        inputCloseWork?.cancel(); inputCloseWork = nil
        active?.close(); replacement?.close()
        active = nil; replacement = nil
        if state.running { audio.stop() }
        state.running = false
        state.level = 0
        state.speaking = false
        setStatus(status, .idle)
    }

    // MARK: - Ses çerçeveleri

    /// Yazılım kazancı: iPhone mikrofonu uzaktaki konuşmacıyı kısık alır. Ses yükseltilir;
    /// kırpılma olursa kazanç hemen düşer, sonra yavaşça hedefe döner.
    private func amplify(_ f: [Int16]) -> [Int16] {
        var peak = 0
        for s in f { let a = abs(Int(s)); if a > peak { peak = a } }
        if Double(peak) * gain > 30_000 {
            gain = max(1, 30_000 / Double(max(peak, 1)))
        } else if gain < targetGain {
            gain = min(targetGain, gain * 1.01)
        }
        if gain == 1 { return f }
        return f.map { s in Int16(max(-32_768, min(32_767, Double(s) * gain))) }
    }

    private func onFrame(_ raw: [Int16]) {
        guard state.running else { return }
        let f = amplify(raw)
        let ev = vad.process(f, factor: audio.isPlaybackActive ? 2.5 : 1)
        switch ev {
        case .speechStart(let pre):
            inputCloseWork?.cancel()
            if tailLeft > 0 {
                tailLeft = 0          // aynı konuşma devam ediyor; ön kayıt zaten gönderildi
                queueFrame(f)
            } else {
                pre.forEach(queueFrame)   // ön kayıt bu çerçeveyi de içerir
            }
            if active?.ready == true { setStatus("Konuşma algılandı, çevriliyor…", .ok) }
        case .speech:
            queueFrame(f)
        case .speechEnd:
            // Çeviri modeli birkaç saniye geriden gelir: ses erken kesilirse cümlenin sonu
            // çevrilmeden kalır. Bu yüzden konuşma bittikten sonra 2,5 sn daha ses gönderilir.
            queueFrame(f)
            tailLeft = Self.tailFrames
        case .silence:
            if tailLeft > 0 {
                queueFrame(f)
                tailLeft -= 1
                if tailLeft == 0 { endUtterance() }
            } else if let a = active, a.ready, CACurrentMediaTime() - lastSentAt > 60 {
                // Sunucu 120 sn sessizlikte oturumu kapatır: ara sıra 100 ms boş ses gönder.
                a.sendAudio(Array(repeating: [Int16](repeating: 0, count: AudioIO.frameSamples), count: Self.packetFrames))
                lastSentAt = CACurrentMediaTime()
            }
        }
        frameCount += 1
        if frameCount % 3 == 0 {
            state.level = vad.level
            state.speaking = vad.isSpeaking || tailLeft > 0
            publish()
        }
    }

    private func endUtterance() {
        if !packet.isEmpty { active?.sendAudio(packet); packet = [] }
        if let a = active, a.ready {
            a.sendAudioStreamEnd()
            lastSentAt = CACurrentMediaTime()
            setStatus("Dinliyor", .ok)
        } else {
            backlog = []
        }
        inputCloseWork?.cancel()
        let w = DispatchWorkItem { [weak self] in self?.markInputFinished(); self?.publish() }
        inputCloseWork = w
        queue.asyncAfter(deadline: .now() + 2.5, execute: w)
    }

    private func queueFrame(_ f: [Int16]) {
        guard let a = active, a.ready else {
            backlog.append(f)
            if backlog.count > Self.backlogFrames { backlog.removeFirst() }
            return
        }
        packet.append(f)
        if packet.count >= Self.packetFrames {
            a.sendAudio(packet)
            packet = []
            lastSentAt = CACurrentMediaTime()
        }
    }

    private func onRoute(_ r: AudioIO.Route) {
        state.headphones = r.headphones
        state.outputName = r.outputName
        state.inputName = r.inputName
        publish()
    }

    // MARK: - Metin eşleştirme (orijinal ↔ çeviri)

    private func index(of id: Int) -> Int? { state.entries.firstIndex(where: { $0.id == id }) }

    private func markInputFinished() {
        if let i = index(of: inputId) { state.entries[i].inputFinished = true }
        inputId = -1
    }

    private func onInputText(_ text: String, _ finished: Bool, _ lang: String?) {
        if let lang, let cfg = config, Languages.same(lang, cfg.target) {
            // Kendi dilimizdeki konuşma (ör. siz konuşurken) çevrilmez.
            if finished { markInputFinished() }
            return
        }
        if !text.isEmpty {
            if let i = index(of: inputId), !state.entries[i].inputFinished {
                state.entries[i].original += text
                if let lang { state.entries[i].language = lang }
            } else {
                let e = TranscriptEntry(id: nextId, original: String(text.drop(while: { $0.isWhitespace })), translation: "", language: lang)
                nextId += 1
                state.entries.append(e)
                inputId = e.id
                if outputId < 0 { outputId = e.id }
                if state.entries.count > 100 { state.entries.removeFirst() }
            }
        }
        if finished { markInputFinished() }
        publish()
    }

    private func onOutputText(_ text: String, _ finished: Bool) {
        let now = CACurrentMediaTime()
        if !text.isEmpty {
            var idx = index(of: outputId)
            if let i = idx, !state.entries[i].translation.isEmpty,
               state.entries[i].outputFinished || (state.entries[i].inputFinished && now - lastOutputAt > 1.5) {
                state.entries[i].outputFinished = true
                let prev = state.entries[i].id
                idx = state.entries.firstIndex(where: { $0.id > prev })
            }
            if idx == nil {
                if let last = state.entries.indices.last, !state.entries[last].outputFinished {
                    idx = last
                } else {
                    state.entries.append(TranscriptEntry(id: nextId, original: "", translation: "", inputFinished: true))
                    nextId += 1
                    idx = state.entries.count - 1
                }
            }
            let i = idx!
            outputId = state.entries[i].id
            let joined = state.entries[i].translation + text
            state.entries[i].translation = String(joined.drop(while: { $0.isWhitespace }))
            lastOutputAt = now
        }
        if finished, let i = index(of: outputId) { state.entries[i].outputFinished = true }
        publish()
    }

    private func onTurnComplete() {
        if let i = index(of: outputId) {
            state.entries[i].inputFinished = true
            state.entries[i].outputFinished = !state.entries[i].translation.isEmpty
        }
        if inputId == outputId { inputId = -1 }
        publish()
    }

    // MARK: - Arayüz

    private func setStatus(_ text: String, _ kind: StatusKind) {
        state.statusText = text
        state.statusKind = kind
        publish()
    }

    private func publish() {
        let snapshot = state
        DispatchQueue.main.async { [weak self] in self?.onState?(snapshot) }
    }
}

/// Uygulama arka plandayken bağlantı sorunlarını bildirim olarak gösterir.
enum Notifier {
    static func requestPermission() {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in }
    }

    static func connectionLost() {
        post(id: "conn", title: "Bağlantı koptu", body: "İnternet bağlantısı gelince çeviri otomatik devam edecek.")
    }

    static func clearConnectionAlert() {
        UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: ["conn"])
    }

    static func stopped(_ message: String) {
        post(id: "stopped", title: "Çeviri durdu", body: message)
    }

    private static func post(id: String, title: String, body: String) {
        let c = UNMutableNotificationContent()
        c.title = title
        c.body = body
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: id, content: c, trigger: nil))
    }
}
