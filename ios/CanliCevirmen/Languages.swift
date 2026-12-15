import Foundation

struct Language: Identifiable, Hashable {
    let code: String
    let nameTr: String
    let nameEn: String
    var id: String { code }
}

enum Languages {
    static let auto = "auto"

    static let all: [Language] = [
        Language(code: "tr", nameTr: "Türkçe", nameEn: "Turkish"),
        Language(code: "en", nameTr: "İngilizce", nameEn: "English"),
        Language(code: "de", nameTr: "Almanca", nameEn: "German"),
        Language(code: "fr", nameTr: "Fransızca", nameEn: "French"),
        Language(code: "es", nameTr: "İspanyolca", nameEn: "Spanish"),
        Language(code: "it", nameTr: "İtalyanca", nameEn: "Italian"),
        Language(code: "ru", nameTr: "Rusça", nameEn: "Russian"),
        Language(code: "ar", nameTr: "Arapça", nameEn: "Arabic"),
        Language(code: "fa", nameTr: "Farsça", nameEn: "Persian"),
        Language(code: "zh-Hans", nameTr: "Çince (Basitleştirilmiş)", nameEn: "Chinese (Simplified)"),
        Language(code: "zh-Hant", nameTr: "Çince (Geleneksel)", nameEn: "Chinese (Traditional)"),
        Language(code: "ja", nameTr: "Japonca", nameEn: "Japanese"),
        Language(code: "ko", nameTr: "Korece", nameEn: "Korean"),
        Language(code: "pt-BR", nameTr: "Portekizce (Brezilya)", nameEn: "Portuguese (Brazil)"),
        Language(code: "pt-PT", nameTr: "Portekizce (Portekiz)", nameEn: "Portuguese (Portugal)"),
        Language(code: "nl", nameTr: "Felemenkçe", nameEn: "Dutch"),
        Language(code: "pl", nameTr: "Lehçe", nameEn: "Polish"),
        Language(code: "uk", nameTr: "Ukraynaca", nameEn: "Ukrainian"),
        Language(code: "az", nameTr: "Azerbaycanca", nameEn: "Azerbaijani"),
        Language(code: "kk", nameTr: "Kazakça", nameEn: "Kazakh"),
        Language(code: "uz", nameTr: "Özbekçe", nameEn: "Uzbek"),
        Language(code: "el", nameTr: "Yunanca", nameEn: "Greek"),
        Language(code: "bg", nameTr: "Bulgarca", nameEn: "Bulgarian"),
        Language(code: "ro", nameTr: "Rumence", nameEn: "Romanian"),
        Language(code: "hu", nameTr: "Macarca", nameEn: "Hungarian"),
        Language(code: "cs", nameTr: "Çekçe", nameEn: "Czech"),
        Language(code: "sk", nameTr: "Slovakça", nameEn: "Slovak"),
        Language(code: "sl", nameTr: "Slovence", nameEn: "Slovenian"),
        Language(code: "hr", nameTr: "Hırvatça", nameEn: "Croatian"),
        Language(code: "sr", nameTr: "Sırpça", nameEn: "Serbian"),
        Language(code: "mk", nameTr: "Makedonca", nameEn: "Macedonian"),
        Language(code: "sq", nameTr: "Arnavutça", nameEn: "Albanian"),
        Language(code: "sv", nameTr: "İsveççe", nameEn: "Swedish"),
        Language(code: "no", nameTr: "Norveççe", nameEn: "Norwegian"),
        Language(code: "da", nameTr: "Danca", nameEn: "Danish"),
        Language(code: "fi", nameTr: "Fince", nameEn: "Finnish"),
        Language(code: "is", nameTr: "İzlandaca", nameEn: "Icelandic"),
        Language(code: "et", nameTr: "Estonca", nameEn: "Estonian"),
        Language(code: "lv", nameTr: "Letonca", nameEn: "Latvian"),
        Language(code: "lt", nameTr: "Litvanca", nameEn: "Lithuanian"),
        Language(code: "be", nameTr: "Belarusça", nameEn: "Belarusian"),
        Language(code: "ka", nameTr: "Gürcüce", nameEn: "Georgian"),
        Language(code: "hy", nameTr: "Ermenice", nameEn: "Armenian"),
        Language(code: "he", nameTr: "İbranice", nameEn: "Hebrew"),
        Language(code: "hi", nameTr: "Hintçe", nameEn: "Hindi"),
        Language(code: "ur", nameTr: "Urduca", nameEn: "Urdu"),
        Language(code: "bn", nameTr: "Bengalce", nameEn: "Bengali"),
        Language(code: "pa", nameTr: "Pencapça", nameEn: "Punjabi"),
        Language(code: "gu", nameTr: "Gucaratça", nameEn: "Gujarati"),
        Language(code: "mr", nameTr: "Marathi", nameEn: "Marathi"),
        Language(code: "ta", nameTr: "Tamilce", nameEn: "Tamil"),
        Language(code: "te", nameTr: "Telugu", nameEn: "Telugu"),
        Language(code: "kn", nameTr: "Kannada", nameEn: "Kannada"),
        Language(code: "ml", nameTr: "Malayalam", nameEn: "Malayalam"),
        Language(code: "si", nameTr: "Seylanca", nameEn: "Sinhala"),
        Language(code: "ne", nameTr: "Nepalce", nameEn: "Nepali"),
        Language(code: "sd", nameTr: "Sindhi", nameEn: "Sindhi"),
        Language(code: "th", nameTr: "Tayca", nameEn: "Thai"),
        Language(code: "vi", nameTr: "Vietnamca", nameEn: "Vietnamese"),
        Language(code: "id", nameTr: "Endonezce", nameEn: "Indonesian"),
        Language(code: "ms", nameTr: "Malayca", nameEn: "Malay"),
        Language(code: "fil", nameTr: "Filipince", nameEn: "Filipino"),
        Language(code: "jv", nameTr: "Cava dili", nameEn: "Javanese"),
        Language(code: "su", nameTr: "Sunda dili", nameEn: "Sundanese"),
        Language(code: "km", nameTr: "Kmerce", nameEn: "Khmer"),
        Language(code: "lo", nameTr: "Laoca", nameEn: "Lao"),
        Language(code: "my", nameTr: "Birmanca", nameEn: "Burmese"),
        Language(code: "mn", nameTr: "Moğolca", nameEn: "Mongolian"),
        Language(code: "sw", nameTr: "Svahili", nameEn: "Swahili"),
        Language(code: "am", nameTr: "Amharca", nameEn: "Amharic"),
        Language(code: "ha", nameTr: "Hausa", nameEn: "Hausa"),
        Language(code: "zu", nameTr: "Zulu", nameEn: "Zulu"),
        Language(code: "af", nameTr: "Afrikaanca", nameEn: "Afrikaans"),
        Language(code: "ak", nameTr: "Akan", nameEn: "Akan"),
        Language(code: "rw", nameTr: "Kinyarwanda", nameEn: "Kinyarwanda"),
        Language(code: "ca", nameTr: "Katalanca", nameEn: "Catalan"),
        Language(code: "eu", nameTr: "Baskça", nameEn: "Basque"),
        Language(code: "gl", nameTr: "Galiçyaca", nameEn: "Galician"),
    ]

    /// Tam kod eşleşmesi, yoksa ana dil eşleşmesi ("pt" → "pt-BR").
    static func byCode(_ code: String?) -> Language? {
        guard let code, !code.isEmpty else { return nil }
        let lc = code.lowercased()
        if let l = all.first(where: { $0.code.lowercased() == lc }) { return l }
        let base = lc.split(separator: "-").first.map(String.init) ?? lc
        return all.first(where: { ($0.code.lowercased().split(separator: "-").first.map(String.init) ?? "") == base })
    }

    static func displayName(_ code: String) -> String {
        code == auto ? "Otomatik algıla" : (byCode(code)?.nameTr ?? code)
    }

    static func same(_ a: String?, _ b: String?) -> Bool {
        guard let a, let b, !a.isEmpty, !b.isEmpty else { return false }
        func base(_ s: String) -> String { s.lowercased().split(separator: "-").first.map(String.init) ?? s.lowercased() }
        return base(a) == base(b)
    }
}
