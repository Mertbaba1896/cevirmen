import Foundation

/// Gemini Live API (gemini-4-live-translate) ile tek bir WebSocket oturumu.
/// Tüm geri çağrılar motorun seri kuyruğunda çalışır.
final class LiveSession: NSObject, URLSessionWebSocketDelegate {
    static let model = "gemini-4-live-translate"
    private static let endpoint = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent"

    var ready = false
    var closedByUs = false
    private var finished = false

    private var urlSession: URLSession!
    private var task: URLSessionWebSocketTask!
    private let setupMessage: String

    var onReady: ((LiveSession) -> Void)?
    var onMessage: ((LiveSession, [String: Any]) -> Void)?
    var onClose: ((LiveSession, Int, String) -> Void)?

    let voice: String

    init(apiKey: String, source: String, target: String, voice: String, queue: OperationQueue) {
        self.voice = voice
        setupMessage = Self.buildSetup(source: source, target: target, voice: voice)
        super.init()
        var comps = URLComponents(string: Self.endpoint)!
        comps.queryItems = [URLQueryItem(name: "key", value: apiKey)]
        let config = URLSessionConfiguration.default
        config.waitsForConnectivity = false
        config.timeoutIntervalForRequest = 20
        urlSession = URLSession(configuration: config, delegate: self, delegateQueue: queue)
        task = urlSession.webSocketTask(with: comps.url!)
        task.maximumMessageSize = 16 * 1024 * 1024
    }

    static func buildSetup(source: String, target: String, voice: String) -> String {
        var generation: [String: Any] = [
            "responseModalities": ["AUDIO"],
            "translationConfig": ["targetLanguageCode": target, "echoTargetLanguage": false],
        ]
        if !voice.isEmpty {
            generation["speechConfig"] = ["voiceConfig": ["prebuiltVoiceConfig": ["voiceName": voice]]]
        }
        var setup: [String: Any] = [
            "model": "models/\(model)",
            "inputAudioTranscription": [String: Any](),
            "outputAudioTranscription": [String: Any](),
            "generationConfig": generation,
        ]
        if source != Languages.auto {
            let src = Languages.byCode(source)?.nameEn ?? source
            let dst = Languages.byCode(target)?.nameEn ?? target
            setup["systemInstruction"] = ["parts": [["text": "The speaker is talking in \(src) in a face-to-face conversation. Translate what they say into natural, conversational \(dst)."]]]
        }
        let data = try! JSONSerialization.data(withJSONObject: ["setup": setup])
        return String(data: data, encoding: .utf8)!
    }

    func start() {
        task.resume()
        receive()
    }

    func close() {
        closedByUs = true
        task.cancel(with: .normalClosure, reason: nil)
        finish(1000, "")
    }

    func sendAudio(_ frames: [[Int16]]) {
        guard ready, !frames.isEmpty else { return }
        var data = Data(capacity: frames.reduce(0) { $0 + $1.count } * 2)
        for f in frames {
            for s in f { var le = s.littleEndian; withUnsafeBytes(of: &le) { data.append(contentsOf: $0) } }
        }
        let b64 = data.base64EncodedString()
        send("{\"realtimeInput\":{\"audio\":{\"mimeType\":\"audio/pcm;rate=16000\",\"data\":\"\(b64)\"}}}")
    }

    func sendAudioStreamEnd() {
        guard ready else { return }
        send("{\"realtimeInput\":{\"audioStreamEnd\":true}}")
    }

    private func send(_ text: String) {
        task.send(.string(text)) { _ in }
    }

    private func receive() {
        task.receive { [weak self] result in
            guard let self, !self.finished else { return }
            switch result {
            case .success(let msg):
                let data: Data?
                switch msg {
                case .data(let d): data = d
                case .string(let s): data = s.data(using: .utf8)
                @unknown default: data = nil
                }
                if let data, let obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] {
                    self.handle(obj)
                }
                self.receive()
            case .failure:
                break // kapanış, aşağıdaki temsilci metotlarında işlenir
            }
        }
    }

    private func handle(_ obj: [String: Any]) {
        if obj["setupComplete"] != nil {
            ready = true
            onReady?(self)
            return
        }
        onMessage?(self, obj)
    }

    // MARK: - URLSessionWebSocketDelegate

    func urlSession(_ session: URLSession, webSocketTask: URLSessionWebSocketTask, didOpenWithProtocol protocol: String?) {
        send(setupMessage)
    }

    func urlSession(_ session: URLSession, webSocketTask: URLSessionWebSocketTask,
                    didCloseWith closeCode: URLSessionWebSocketTask.CloseCode, reason: Data?) {
        let r = reason.flatMap { String(data: $0, encoding: .utf8) } ?? ""
        finish(closeCode.rawValue, r)
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        var code = 1006
        var reason = error?.localizedDescription ?? ""
        if let ws = task as? URLSessionWebSocketTask, ws.closeCode != .invalid {
            code = ws.closeCode.rawValue
            reason = ws.closeReason.flatMap { String(data: $0, encoding: .utf8) } ?? reason
        }
        if let http = task.response as? HTTPURLResponse, http.statusCode >= 400 {
            switch http.statusCode {
            case 400, 401, 403: reason = "API key not valid (HTTP \(http.statusCode))"
            case 429: reason = "quota exceeded (HTTP 429)"
            default: reason = "HTTP \(http.statusCode)"
            }
        }
        finish(code, reason)
    }

    private func finish(_ code: Int, _ reason: String) {
        guard !finished else { return }
        finished = true
        ready = false
        urlSession.invalidateAndCancel()
        onClose?(self, code, reason)
    }
}
