import AVFoundation
import QuartzCore

/// Mikrofon (16 kHz PCM16, 20 ms çerçeveler) ve çeviri sesi oynatma (24 kHz).
/// Tüm genel metotlar motorun seri kuyruğundan çağrılır.
final class AudioIO {
    struct Route {
        var headphones: Bool
        var outputName: String?
        var inputName: String?
        var inputIsHeadset: Bool
    }

    static let frameSamples = 320  // 20 ms @ 16 kHz

    var onFrame: (([Int16]) -> Void)?          // motor kuyruğunda çağrılır
    var onRouteChanged: ((Route) -> Void)?      // motor kuyruğunda çağrılır
    var onNote: ((String?) -> Void)?

    private let queue: DispatchQueue
    private let engine = AVAudioEngine()
    private let player = AVAudioPlayerNode()
    private let playFormat = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: 24_000, channels: 1, interleaved: false)!
    private let micFormat = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 16_000, channels: 1, interleaved: true)!
    private var converter: AVAudioConverter?
    private var pending: [Int16] = []
    private var running = false
    private var micSource: MicSource = .phone
    private var observers: [NSObjectProtocol] = []

    /// Çeviri sesi oynatmasının biteceği an (CACurrentMediaTime).
    private(set) var playbackEndsAt: CFTimeInterval = 0
    var speakEnabled = true
    private(set) var route = Route(headphones: false, outputName: nil, inputName: nil, inputIsHeadset: false)

    init(queue: DispatchQueue) {
        self.queue = queue
        engine.attach(player)
        engine.connect(player, to: engine.mainMixerNode, format: playFormat)
        let nc = NotificationCenter.default
        observers.append(nc.addObserver(forName: .AVAudioEngineConfigurationChange, object: engine, queue: nil) { [weak self] _ in
            self?.queue.async { self?.restartAfterConfigChange() }
        })
        observers.append(nc.addObserver(forName: AVAudioSession.routeChangeNotification, object: nil, queue: nil) { [weak self] n in
            let reason = (n.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt).flatMap { AVAudioSession.RouteChangeReason(rawValue: $0) }
            self?.queue.async { self?.handleRouteChange(reason) }
        })
        observers.append(nc.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: nil) { [weak self] n in
            let type = (n.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt).flatMap { AVAudioSession.InterruptionType(rawValue: $0) }
            self?.queue.async { if type == .ended { self?.resumeAfterInterruption() } }
        })
        observers.append(nc.addObserver(forName: AVAudioSession.mediaServicesWereResetNotification, object: nil, queue: nil) { [weak self] _ in
            self?.queue.async { self?.resumeAfterInterruption() }
        })
        route = Self.currentRoute()
    }

    deinit { observers.forEach { NotificationCenter.default.removeObserver($0) } }

    // MARK: - Başlat / durdur

    func start(mic: MicSource) throws {
        micSource = mic
        try configureSession()
        try startEngine()
        running = true
        route = Self.currentRoute()
        onRouteChanged?(route)
    }

    func stop() {
        running = false
        player.stop()
        engine.inputNode.removeTap(onBus: 0)
        engine.stop()
        pending.removeAll()
        held.removeAll()
        prebuffering = false
        playbackEndsAt = 0
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    private func configureSession() throws {
        let s = AVAudioSession.sharedInstance()
        var opts: AVAudioSession.CategoryOptions = [.allowBluetoothA2DP]
        // Kulaklık mikrofonu istenirse Bluetooth "arama" (HFP) moduna izin ver.
        // Bu modda ses kalitesi telefon görüşmesi seviyesine düşer.
        if micSource == .headset { opts.insert(.allowBluetooth) }
        // .default modu: sesli görüşme işlemesi (yankı giderme, kısma) yok, ham ses.
        try s.setCategory(.playAndRecord, mode: .default, options: opts)
        try? s.setPreferredIOBufferDuration(0.02)
        try s.setActive(true)
        selectInput()
    }

    private func selectInput() {
        let s = AVAudioSession.sharedInstance()
        let inputs = s.availableInputs ?? []
        var note: String?
        if micSource == .headset {
            let headsetTypes: [AVAudioSession.Port] = [.bluetoothHFP, .headsetMic, .usbAudio]
            if let h = inputs.first(where: { headsetTypes.contains($0.portType) }) {
                try? s.setPreferredInput(h)
            } else {
                note = "Kulaklık mikrofonu bulunamadı, telefonun mikrofonu kullanılıyor."
                if let b = inputs.first(where: { $0.portType == .builtInMic }) { try? s.setPreferredInput(b) }
            }
        } else if let b = inputs.first(where: { $0.portType == .builtInMic }) {
            try? s.setPreferredInput(b)
        }
        onNote?(note)
    }

    private func startEngine() throws {
        let input = engine.inputNode
        input.removeTap(onBus: 0)
        let inFormat = input.outputFormat(forBus: 0)
        guard inFormat.sampleRate > 0, inFormat.channelCount > 0 else {
            throw NSError(domain: "Audio", code: 1, userInfo: [NSLocalizedDescriptionKey: "Mikrofon bulunamadı."])
        }
        converter = AVAudioConverter(from: inFormat, to: micFormat)
        pending.removeAll()
        input.installTap(onBus: 0, bufferSize: 1024, format: inFormat) { [weak self] buffer, _ in
            self?.convert(buffer)
        }
        engine.prepare()
        try engine.start()
        player.play()
    }

    private func restartAfterConfigChange() {
        guard running else { return }
        engine.stop()
        do { try startEngine() } catch { onNote?("Ses yeniden başlatılamadı: \(error.localizedDescription)") }
        route = Self.currentRoute()
        onRouteChanged?(route)
    }

    private func resumeAfterInterruption() {
        guard running else { return }
        try? configureSession()
        if !engine.isRunning { try? startEngine() }
        route = Self.currentRoute()
        onRouteChanged?(route)
    }

    private func handleRouteChange(_ reason: AVAudioSession.RouteChangeReason?) {
        if running, reason == .newDeviceAvailable || reason == .oldDeviceUnavailable {
            selectInput()
        }
        route = Self.currentRoute()
        onRouteChanged?(route)
    }

    // MARK: - Mikrofon

    /// Ses iş parçacığında çağrılır: 16 kHz'e çevirip 20 ms çerçeveleri kuyruğa yollar.
    private func convert(_ buffer: AVAudioPCMBuffer) {
        guard let converter else { return }
        let ratio = micFormat.sampleRate / buffer.format.sampleRate
        let capacity = AVAudioFrameCount(Double(buffer.frameLength) * ratio + 64)
        guard let out = AVAudioPCMBuffer(pcmFormat: micFormat, frameCapacity: capacity) else { return }
        var fed = false
        var error: NSError?
        _ = converter.convert(to: out, error: &error) { _, status in
            if fed { status.pointee = .noDataNow; return nil }
            fed = true
            status.pointee = .haveData
            return buffer
        }
        guard error == nil, out.frameLength > 0, let ch = out.int16ChannelData?[0] else { return }
        let samples = Array(UnsafeBufferPointer(start: ch, count: Int(out.frameLength)))
        queue.async { [weak self] in
            guard let self, self.running else { return }
            self.pending.append(contentsOf: samples)
            while self.pending.count >= Self.frameSamples {
                let frame = Array(self.pending[0..<Self.frameSamples])
                self.pending.removeFirst(Self.frameSamples)
                self.onFrame?(frame)
            }
        }
    }

    // MARK: - Oynatma

    var isPlaybackActive: Bool { CACurrentMediaTime() < playbackEndsAt + 0.3 }

    /// 24 kHz PCM16 LE çeviri sesini çalar — yalnızca kulaklık takılıysa.
    func play(pcm24 data: Data) {
        guard running, speakEnabled, route.headphones else { return }
        let n = data.count / 2
        guard n > 0, let buf = AVAudioPCMBuffer(pcmFormat: playFormat, frameCapacity: AVAudioFrameCount(n)),
              let dst = buf.floatChannelData?[0] else { return }
        buf.frameLength = AVAudioFrameCount(n)
        data.withUnsafeBytes { raw in
            for i in 0..<n {
                let v = Int16(littleEndian: raw.loadUnaligned(fromByteOffset: i * 2, as: Int16.self))
                dst[i] = Float(v) / 32768
            }
        }
        let now = CACurrentMediaTime()
        // Parçalar internetten düzensiz gelir: yeni bir konuşmaya 0,3 sn tamponla başla,
        // böylece parçalar arasında kesilme olmaz.
        if now >= playbackEndsAt && !prebuffering {
            prebuffering = true
            playbackEndsAt = now + Self.prebufferSeconds
            queue.asyncAfter(deadline: .now() + Self.prebufferSeconds) { [weak self] in self?.flushPrebuffer() }
        }
        if prebuffering {
            held.append(buf)
        } else {
            player.scheduleBuffer(buf, completionHandler: nil)
            if !player.isPlaying { player.play() }
        }
        playbackEndsAt = max(now, playbackEndsAt) + Double(n) / 24_000
    }

    private static let prebufferSeconds = 0.3
    private var prebuffering = false
    private var held: [AVAudioPCMBuffer] = []

    private func flushPrebuffer() {
        prebuffering = false
        let bufs = held
        held = []
        guard running else { return }
        bufs.forEach { player.scheduleBuffer($0, completionHandler: nil) }
        if !player.isPlaying { player.play() }
    }

    // MARK: - Ses yolu

    static func currentRoute() -> Route {
        let r = AVAudioSession.sharedInstance().currentRoute
        let headphoneTypes: [AVAudioSession.Port] = [.headphones, .bluetoothA2DP, .bluetoothHFP, .bluetoothLE, .usbAudio]
        let out = r.outputs.first(where: { headphoneTypes.contains($0.portType) })
        let inp = r.inputs.first
        let headsetInputs: [AVAudioSession.Port] = [.bluetoothHFP, .headsetMic, .usbAudio]
        return Route(headphones: out != nil,
                     outputName: out?.portName ?? r.outputs.first?.portName,
                     inputName: inp?.portName,
                     inputIsHeadset: inp.map { headsetInputs.contains($0.portType) } ?? false)
    }

    /// Oturum etkin olmasa da kulaklık var mı? (başlatmadan önceki kontrol için)
    static func headphonesConnectedNow() -> Bool {
        let s = AVAudioSession.sharedInstance()
        if currentRoute().headphones { return true }
        let types: [AVAudioSession.Port] = [.bluetoothHFP, .headsetMic, .usbAudio]
        return (s.availableInputs ?? []).contains(where: { types.contains($0.portType) })
    }
}
