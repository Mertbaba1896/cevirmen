import Foundation

/// Enerji tabanlı konuşma algılayıcı (Android ve web sürümüyle aynı ayarlar).
/// 20 ms'lik 16 kHz çerçevelerle çalışır; sessizlikte hiçbir şey gönderilmez.
final class VoiceActivityDetector {
    enum Event {
        case speechStart(preRoll: [[Int16]])
        case speech
        case speechEnd
        case silence
    }

    static let frameMs = 20
    private static let hangoverMs = 700
    private static let preRollFrames = 15   // 300 ms
    private static let framesToStart = 3

    private var floor: Double = 300
    private var above = 0
    private var silentMs = 0
    private var preRoll: [[Int16]] = []
    private(set) var isSpeaking = false
    private(set) var level: Double = 0

    func reset() {
        isSpeaking = false
        above = 0
        silentMs = 0
        preRoll = []
    }

    /// `factor`: çeviri sesi çalarken eşiği yükseltmek için (yankı koruması).
    func process(_ frame: [Int16], factor: Double) -> Event {
        var sum: Double = 0
        for s in frame { let v = Double(s); sum += v * v }
        let rms = frame.isEmpty ? 0 : (sum / Double(frame.count)).squareRoot()
        level = min(1, rms / 6000)

        if !isSpeaking {
            let threshold = max(floor * 2.5, 150) * factor
            if rms > threshold {
                above += 1
            } else {
                above = 0
                floor = 0.95 * floor + 0.05 * max(rms, 50)
            }
            preRoll.append(frame)
            if preRoll.count > Self.preRollFrames { preRoll.removeFirst() }
            if above >= Self.framesToStart {
                isSpeaking = true
                silentMs = 0
                above = 0
                let p = preRoll
                preRoll = []
                return .speechStart(preRoll: p)
            }
            return .silence
        }

        let threshold = max(floor * 1.8, 120)
        silentMs = rms < threshold ? silentMs + Self.frameMs : 0
        if silentMs >= Self.hangoverMs {
            isSpeaking = false
            silentMs = 0
            return .speechEnd
        }
        return .speech
    }
}
