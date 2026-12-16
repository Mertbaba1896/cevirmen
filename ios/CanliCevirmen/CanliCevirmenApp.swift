import AVFoundation
import SwiftUI
import UIKit

@main
struct CanliCevirmenApp: App {
    @StateObject private var model = MainViewModel()

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(model)
                .preferredColorScheme(.dark)
        }
    }
}

@MainActor
final class MainViewModel: ObservableObject {
    @Published var state = EngineState()
    @Published var source = AppSettings.sourceLanguage { didSet { AppSettings.sourceLanguage = source } }
    @Published var target = AppSettings.targetLanguage { didSet { AppSettings.targetLanguage = target } }
    @Published var hasKey = AppSettings.apiKey != nil
    @Published var showSettings = false
    @Published var showMicDenied = false
    @Published var showNoHeadset = false

    private let engine = TranslationEngine()

    init() {
        engine.onState = { [weak self] s in self?.state = s }
    }

    func toggle() {
        if state.running { engine.stop() } else { Task { await start(skipHeadsetCheck: false) } }
    }

    func start(skipHeadsetCheck: Bool) async {
        guard let key = AppSettings.apiKey else { showSettings = true; return }
        guard await requestMic() else { showMicDenied = true; return }
        Notifier.requestPermission()
        if !skipHeadsetCheck && AppSettings.speak && !AudioIO.headphonesConnectedNow() {
            showNoHeadset = true
            return
        }
        engine.start(EngineConfig(apiKey: key, source: source, target: target,
                                  mic: AppSettings.micSource, speak: AppSettings.speak,
                                  gain: AppSettings.sensitivity.gain, voice: AppSettings.voice))
    }

    func stop() { engine.stop() }
    func dismissError() { engine.dismissError() }
    func refreshRoute() { engine.refreshRoute() }

    func keyChanged() { hasKey = AppSettings.apiKey != nil }

    private func requestMic() async -> Bool {
        await withCheckedContinuation { cont in
            if #available(iOS 17.0, *) {
                AVAudioApplication.requestRecordPermission { cont.resume(returning: $0) }
            } else {
                AVAudioSession.sharedInstance().requestRecordPermission { cont.resume(returning: $0) }
            }
        }
    }

    func openAppSettings() {
        if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
    }
}
