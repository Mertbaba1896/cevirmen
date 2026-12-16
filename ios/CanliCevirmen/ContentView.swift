import SwiftUI

struct ContentView: View {
    @EnvironmentObject var model: MainViewModel
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        NavigationStack {
            VStack(spacing: 12) {
                headsetBanner
                languagePickers
                statusLine
                levelMeter
                if let err = model.state.errorMessage { errorCard(err) }
                transcript
                startButton
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 8)
            .navigationTitle("Canlı Çevirmen")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button { model.showSettings = true } label: { Image(systemName: "gearshape.fill") }
                        .accessibilityLabel("Ayarlar")
                }
            }
            .sheet(isPresented: $model.showSettings) { SettingsView().environmentObject(model) }
            .alert("Mikrofon izni gerekli", isPresented: $model.showMicDenied) {
                Button("Ayarları aç") { model.openAppSettings() }
                Button("Vazgeç", role: .cancel) {}
            } message: {
                Text("Karşınızdakinin konuşmasını duyabilmek için mikrofon izni gerekiyor. Ayarlar → Canlı Çevirmen → Mikrofon'u açın.")
            }
            .alert("Kulaklık takılı değil", isPresented: $model.showNoHeadset) {
                Button("Yine de başlat") { Task { await model.start(skipHeadsetCheck: true) } }
                Button("Vazgeç", role: .cancel) {}
            } message: {
                Text("Çeviri, yankı olmaması için yalnızca kulaklıktan okunur. Kulaklık takmadan başlatırsanız çeviriler sadece ekranda görünür.")
            }
        }
        .onChange(of: scenePhase) { phase in
            if phase == .active { model.refreshRoute() }
        }
    }

    // MARK: - Parçalar

    private var headsetBanner: some View {
        let s = model.state
        let ok = s.headphones
        return HStack(spacing: 10) {
            Image(systemName: ok ? "headphones" : "headphones.circle")
                .font(.title3)
            VStack(alignment: .leading, spacing: 2) {
                Text(ok ? "Kulaklık: \(s.outputName ?? "bağlı")" : "Kulaklık takılı değil — çeviri sadece ekranda görünür")
                    .font(.subheadline.weight(.semibold))
                if s.running, let mic = s.inputName {
                    Text("Mikrofon: \(mic)").font(.caption).foregroundStyle(.secondary)
                }
                if let note = s.micNote {
                    Text(note).font(.caption).foregroundStyle(.orange)
                }
            }
            Spacer(minLength: 0)
        }
        .padding(12)
        .background(ok ? Color.green.opacity(0.15) : Color.orange.opacity(0.18), in: RoundedRectangle(cornerRadius: 12))
        .foregroundStyle(ok ? Color.green : Color.orange)
    }

    private var languagePickers: some View {
        HStack(spacing: 10) {
            languageMenu(title: "Karşı tarafın dili", selection: $model.source, includeAuto: true)
            Image(systemName: "arrow.right").foregroundStyle(.secondary).padding(.top, 16)
            languageMenu(title: "Benim dilim", selection: $model.target, includeAuto: false)
        }
        .disabled(model.state.running)
        .opacity(model.state.running ? 0.6 : 1)
    }

    private func languageMenu(title: String, selection: Binding<String>, includeAuto: Bool) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title).font(.caption).foregroundStyle(.secondary)
            Menu {
                Picker(title, selection: selection) {
                    if includeAuto { Text("Otomatik algıla").tag(Languages.auto) }
                    ForEach(Languages.all) { l in Text(l.nameTr).tag(l.code) }
                }
            } label: {
                HStack {
                    Text(Languages.displayName(selection.wrappedValue))
                        .font(.body.weight(.semibold))
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                    Spacer(minLength: 4)
                    Image(systemName: "chevron.down").font(.caption)
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 10)
                .frame(maxWidth: .infinity)
                .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 10))
            }
        }
        .frame(maxWidth: .infinity)
    }

    private var statusLine: some View {
        let color: Color = {
            switch model.state.statusKind {
            case .idle: return .gray
            case .working: return .yellow
            case .ok: return .green
            case .problem: return .red
            }
        }()
        return HStack(spacing: 8) {
            Circle().fill(color).frame(width: 10, height: 10)
            Text(model.state.statusText).font(.subheadline).foregroundStyle(.secondary)
            Spacer(minLength: 0)
        }
    }

    private var levelMeter: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Capsule().fill(Color.gray.opacity(0.25))
                Capsule()
                    .fill(model.state.speaking ? Color.green : Color.gray)
                    .frame(width: geo.size.width * min(1, model.state.level.squareRoot()))
                    .animation(.linear(duration: 0.08), value: model.state.level)
            }
        }
        .frame(height: 8)
        .accessibilityLabel("Mikrofon seviyesi")
    }

    private func errorCard(_ msg: String) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(msg).font(.subheadline)
            HStack {
                if model.state.errorKeyRelated {
                    Button("Ayarlar") { model.dismissError(); model.showSettings = true }
                }
                Spacer()
                Button("Tamam") { model.dismissError() }
            }
        }
        .padding(12)
        .background(Color.red.opacity(0.18), in: RoundedRectangle(cornerRadius: 12))
    }

    private var transcript: some View {
        let visible = model.state.entries.filter { !$0.original.isEmpty || !$0.translation.isEmpty }
        return ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 10) {
                    if visible.isEmpty {
                        Text(model.state.running
                             ? "Karşınızdaki konuştuğunda orijinal metin ve çevirisi burada görünecek."
                             : "Kulaklığınızı takın, dilleri seçin ve Başlat'a basın.\nTelefonu karşınızdakine doğru tutun.")
                            .font(.callout)
                            .foregroundStyle(.secondary)
                            .multilineTextAlignment(.center)
                            .frame(maxWidth: .infinity)
                            .padding(.top, 40)
                    }
                    ForEach(visible) { e in
                        VStack(alignment: .leading, spacing: 4) {
                            if !e.original.isEmpty {
                                Text((e.language.map { "[\(Languages.displayName($0))] " } ?? "") + e.original)
                                    .font(.subheadline)
                                    .foregroundStyle(.secondary)
                            }
                            Text(e.translation.isEmpty ? "…" : e.translation)
                                .font(.title3.weight(.semibold))
                                .foregroundStyle(e.translation.isEmpty ? .secondary : .primary)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(12)
                        .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12))
                        .id(e.id)
                    }
                }
            }
            .onChange(of: model.state.entries) { entries in
                if let last = entries.last {
                    withAnimation(.easeOut(duration: 0.2)) { proxy.scrollTo(last.id, anchor: .bottom) }
                }
            }
        }
        .frame(maxHeight: .infinity)
    }

    private var startButton: some View {
        let running = model.state.running
        return Button { model.toggle() } label: {
            ZStack {
                Circle()
                    .fill((running ? Color.red : Color.accentColor).opacity(0.25))
                    .frame(width: 120, height: 120)
                    .scaleEffect(running ? 1 + model.state.level * 0.35 : 1)
                    .animation(.easeOut(duration: 0.1), value: model.state.level)
                Circle()
                    .fill(running ? Color.red : Color.accentColor)
                    .frame(width: 96, height: 96)
                VStack(spacing: 2) {
                    Image(systemName: running ? "stop.fill" : "mic.fill").font(.title)
                    Text(running ? "Durdur" : "Başlat").font(.footnote.weight(.bold))
                }
                .foregroundStyle(.white)
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel(running ? "Durdur" : "Başlat")
    }
}

struct SettingsView: View {
    @EnvironmentObject var model: MainViewModel
    @Environment(\.dismiss) private var dismiss
    @State private var keyInput = ""
    @State private var mic = AppSettings.micSource
    @State private var speak = AppSettings.speak
    @State private var sensitivity = AppSettings.sensitivity
    @State private var voice = AppSettings.voice

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    SecureField(model.hasKey ? "Değiştirmek için yeni anahtar" : "AIza…", text: $keyInput)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                    if model.hasKey {
                        Label("API anahtarı kayıtlı", systemImage: "checkmark.seal.fill").foregroundStyle(.green)
                        Button("Anahtarı sil", role: .destructive) {
                            AppSettings.deleteApiKey(); model.keyChanged()
                        }
                    }
                    Link("Ücretsiz anahtar al (aistudio.google.com/apikey)",
                         destination: URL(string: "https://aistudio.google.com/apikey")!)
                } header: {
                    Text("Gemini API anahtarı")
                } footer: {
                    Text("Anahtar yalnızca bu telefonda, şifreli Anahtar Zinciri'nde saklanır.")
                }

                Section {
                    Picker("Mikrofon", selection: $mic) {
                        ForEach(MicSource.allCases) { Text($0.title).tag($0) }
                    }
                    .pickerStyle(.inline)
                    .labelsHidden()
                } header: {
                    Text("Mikrofon")
                } footer: {
                    Text(mic == .headset
                         ? "Bluetooth kulaklık mikrofonu açılınca kulaklık \"arama\" moduna geçer: ses kalitesi düşer ve kulaklık karşınızdaki kişinin sesini iyi duymayabilir (kulaklıklar sadece takan kişinin sesini almak için yapılır)."
                         : "Telefonun kendi mikrofonu karşınızdakini en net duyar ve kulaklık yüksek kalitede çalmaya devam eder.")
                }

                Section {
                    Picker("Ses", selection: $voice) {
                        ForEach(Voices.all) { Text($0.title).tag($0.name) }
                    }
                } header: {
                    Text("Çeviriyi okuyan ses")
                } footer: {
                    Text("\"Konuşanın kendi sesi\" karşınızdakinin sesini taklit eder; mikrofon kısık ya da gürültülüyse ses bozuk çıkabilir. Sabit bir ses daha temiz duyulur. Değişiklik bir sonraki Başlat'ta geçerli olur.")
                }

                Section {
                    Picker("Hassasiyet", selection: $sensitivity) {
                        ForEach(MicSensitivity.allCases) { Text($0.title).tag($0) }
                    }
                } header: {
                    Text("Mikrofon hassasiyeti")
                } footer: {
                    Text("Karşınızdakinin sesi algılanmıyorsa \"Yüksek\" seçin. Konuşurken ana ekrandaki çubuk yeşil olmalı.")
                }

                Section {
                    Toggle("Çeviriyi sesli oku (kulaklıktan)", isOn: $speak)
                } footer: {
                    Text("Çeviri yalnızca kulaklık takılıyken sesli okunur; hoparlörden çalmaz, böylece kendi sesini tekrar çevirmez.")
                }

                Section("Bilgi") {
                    Text("Uygulama arka planda ve ekran kilitliyken de çalışmaya devam eder. Durdurmak için uygulamaya dönüp Durdur'a basın.")
                    Text("Gizlilik: Ücretsiz katmanda Google, gönderilen sesi ürünlerini geliştirmek için kullanabilir. Gizli konuşmalarda kullanmayın; karşınızdakine çeviri uygulaması kullandığınızı söyleyin.")
                }
                .font(.footnote)
                .foregroundStyle(.secondary)
            }
            .navigationTitle("Ayarlar")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Kapat") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Kaydet") {
                        let k = keyInput.trimmingCharacters(in: .whitespacesAndNewlines)
                        if !k.isEmpty { AppSettings.saveApiKey(k) }
                        AppSettings.micSource = mic
                        AppSettings.speak = speak
                        AppSettings.sensitivity = sensitivity
                        AppSettings.voice = voice
                        model.keyChanged()
                        dismiss()
                    }
                    .fontWeight(.bold)
                }
            }
        }
    }
}
