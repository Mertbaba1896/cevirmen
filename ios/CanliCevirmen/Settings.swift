import Foundation
import Security

enum MicSource: String, CaseIterable, Identifiable {
    case phone, headset
    var id: String { rawValue }
    var title: String {
        switch self {
        case .phone: return "Telefonun mikrofonu (önerilen)"
        case .headset: return "Kulaklığın mikrofonu"
        }
    }
}

enum MicSensitivity: String, CaseIterable, Identifiable {
    case low, normal, high
    var id: String { rawValue }
    var title: String {
        switch self {
        case .low: return "Düşük (gürültülü ortam)"
        case .normal: return "Normal"
        case .high: return "Yüksek (uzaktaki / kısık ses)"
        }
    }
    /// Mikrofon sesine uygulanan yazılım kazancı.
    var gain: Double {
        switch self {
        case .low: return 1.5
        case .normal: return 3
        case .high: return 6
        }
    }
}

/// Çeviriyi okuyan hazır sesler ("" = konuşanın kendi sesini taklit et).
struct VoiceOption: Identifiable, Hashable {
    let name: String
    let title: String
    var id: String { name }
    init(_ name: String, _ title: String) { self.name = name; self.title = title }
}

enum Voices {
    static let all: [VoiceOption] = [
        VoiceOption("", "Konuşanın kendi sesi (taklit)"),
        VoiceOption("Kore", "Kore — kadın, net"),
        VoiceOption("Aoede", "Aoede — kadın, yumuşak"),
        VoiceOption("Leda", "Leda — kadın, genç"),
        VoiceOption("Zephyr", "Zephyr — kadın, canlı"),
        VoiceOption("Charon", "Charon — erkek, sakin"),
        VoiceOption("Orus", "Orus — erkek, tok"),
        VoiceOption("Puck", "Puck — erkek, neşeli"),
        VoiceOption("Fenrir", "Fenrir — erkek, enerjik"),
    ]
}

/// Basit ayarlar (UserDefaults) + API anahtarı (Keychain, yalnızca bu cihaz).
enum AppSettings {
    private static let d = UserDefaults.standard

    static var sourceLanguage: String {
        get { d.string(forKey: "src") ?? Languages.auto }
        set { d.set(newValue, forKey: "src") }
    }
    static var targetLanguage: String {
        get { d.string(forKey: "dst") ?? "tr" }
        set { d.set(newValue, forKey: "dst") }
    }
    static var micSource: MicSource {
        get { MicSource(rawValue: d.string(forKey: "mic") ?? "") ?? .phone }
        set { d.set(newValue.rawValue, forKey: "mic") }
    }
    static var sensitivity: MicSensitivity {
        get { MicSensitivity(rawValue: d.string(forKey: "sens") ?? "") ?? .normal }
        set { d.set(newValue.rawValue, forKey: "sens") }
    }
    static var voice: String {
        get { d.string(forKey: "voice") ?? "Kore" }
        set { d.set(newValue, forKey: "voice") }
    }
    static var speak: Bool {
        get { d.object(forKey: "speak") as? Bool ?? true }
        set { d.set(newValue, forKey: "speak") }
    }

    static var apiKey: String? { Keychain.get("gemini_api_key") }
    static func saveApiKey(_ k: String) { Keychain.set("gemini_api_key", k) }
    static func deleteApiKey() { Keychain.delete("gemini_api_key") }
}

enum Keychain {
    private static func base(_ account: String) -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: "com.canlicevirmen.app",
         kSecAttrAccount as String: account]
    }

    static func get(_ account: String) -> String? {
        var q = base(account)
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess,
              let data = out as? Data, let s = String(data: data, encoding: .utf8), !s.isEmpty else { return nil }
        return s
    }

    static func set(_ account: String, _ value: String) {
        delete(account)
        var q = base(account)
        q[kSecValueData as String] = Data(value.utf8)
        q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(q as CFDictionary, nil)
    }

    static func delete(_ account: String) {
        SecItemDelete(base(account) as CFDictionary)
    }
}
