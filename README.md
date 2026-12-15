# Canlı Çevirmen

Kulaklıkla gerçek zamanlı konuşma çevirisi. Telefonun mikrofonu karşınızdakini dinler, çeviri yalnızca kulaklığınızdan okunur.

API anahtarı bu depoda **yoktur**. Her kullanıcı kendi ücretsiz Gemini anahtarını (aistudio.google.com/apikey) uygulamanın ⚙️ Ayarlar bölümüne girer.

## 1) Web sürümü (kurulum yok)

iPhone'da Safari ile açın: https://mertbaba1896.github.io/cevirmen/

Sınırı: Safari, ekran kilitlenince ya da başka uygulamaya geçince mikrofonu kapatır.

## 2) iPhone uygulaması (arka planda da çalışır)

- Ekran kilitliyken ve başka uygulamadayken çevirmeye devam eder.
- Ayarlardan **telefon mikrofonu** ya da **kulaklık mikrofonu** seçilebilir.
- Bağlantı koparsa bildirim gönderir ve kendisi yeniden bağlanır.

### Ücretsiz kurulum (Windows ya da Mac bilgisayarla)

1. Uygulama dosyasını indirin:
   https://github.com/Mertbaba1896/cevirmen/releases/download/ios-latest/CanliCevirmen.ipa
2. Bilgisayara **Sideloadly**'yi kurun (sideloadly.io). Windows'ta ayrıca Apple'ın sitesinden **iTunes** ve **iCloud** (Microsoft Store sürümü değil) gerekir.
3. iPhone'u kabloyla bilgisayara bağlayın ve telefonda "Bu bilgisayara güven" deyin.
4. Sideloadly'de:
   - IPA dosyasını pencereye sürükleyin.
   - **Apple ID** kutusuna kendi Apple kimliğinizi yazın ve **Start**'a basın.
   - Şifre istenirse Apple şifrenizi girin. Şifre yalnızca Apple'a gider.
5. iPhone'da:
   - **Ayarlar → Genel → VPN ve Cihaz Yönetimi** bölümüne girin.
   - Apple kimliğinize dokunun ve **Güven**'e basın.
6. iOS 16 ve sonrasında:
   - **Ayarlar → Gizlilik ve Güvenlik → Geliştirici Modu**'nu açın.
   - Telefon yeniden başlar; açılınca **Aç**'a dokunun.
7. Canlı Çevirmen'i açın:
   - ⚙️ simgesine dokunup API anahtarınızı girin.
   - Kulaklığınızı takın ve **Başlat**'a basın.

**Not:** Ücretsiz Apple hesabıyla yüklenen uygulama **7 gün sonra açılmaz.** Aynı adımlarla Sideloadly'den tekrar yükleyin; ayarlarınız ve anahtarınız korunur.

### Kaynak

- `ios/`: SwiftUI kaynak kodu (XcodeGen ile `project.yml`).
- `.github/workflows/ios.yml`: GitHub'ın macOS makinesinde imzasız IPA üretir ve "Releases" bölümüne koyar.
