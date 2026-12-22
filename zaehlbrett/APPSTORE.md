# Zählbrett → App Store

Bargeld zählen für den Kassenabschluss. Eigenständige iPhone-App, **unabhängig von
ArtCyc Coach** (eigener Ordner, eigene Bundle-ID, eigenes Xcode-Projekt).

| | |
|---|---|
| App-Name | **Zählbrett** |
| Bundle-ID | `zaehlbrett.app` |
| Version | **0.1.0** (Beta) |
| Geräte | nur iPhone, nur Hochformat, ab iOS 15 |
| Daten | nur lokal auf dem Gerät, kein Login, kein Internet nötig |
| Datenschutz-URL | https://artcyc.app/zaehlbrett/datenschutz |
| Support-URL | https://artcyc.app/zaehlbrett |

## So kommt die App in den Store: automatisch per GitHub

Du brauchst **keinen Mac**. Der Workflow `.github/workflows/zaehlbrett-ios.yml` baut die
App auf einem Mac in der Cloud, signiert sie und lädt sie zu App Store Connect hoch:
- den **Build** für TestFlight,
- die **Texte** aus `fastlane/metadata/de-DE/` (Name, Untertitel, Beschreibung, Keywords, URLs),
- die **Screenshots** aus `fastlane/screenshots/de-DE/` (iPhone 1320 × 2868 px, 6,9″; iPad `ipad-*` 2048 × 2732 px, 13″). Das sind echte Screenshots aus dem iOS-Simulator (iPhone 17 Pro Max, iPad Pro 13″, Statusleiste 9:41) ohne Rahmen und Überschrift. `npm run screenshots` würde sie durch die alten gestalteten Bilder ersetzen, deshalb nur noch `npm run screenshots web` für die Webseite nutzen,
- die **Altersfreigabe** aus `fastlane/rating.json` (4+, keine kritischen Inhalte).

Er läuft bei jeder Änderung in `zaehlbrett/` auf `main` und manuell über
GitHub → **Actions** → „Zählbrett iOS“ → **Run workflow**.
Die Build-Nummer zählt automatisch hoch. Eine neue Version stellst du in
`package.json` → `version` ein.

### Einmalig von dir (Apple lässt das nur den Kontoinhaber machen, ca. 10 Minuten)

**0. iCloud für die App-ID einschalten.** Auf
<https://developer.apple.com/account/resources/identifiers> die App-ID
`zaehlbrett.app` öffnen → **iCloud** anhaken → sichern. Ohne diesen
Haken scheitert das Signieren mit „provisioning profile doesn't include the
com.apple.developer.ubiquity-kvstore-identifier entitlement", und das passiert
erst im Build, nicht vorher.

**1. App anlegen.** In <https://appstoreconnect.apple.com> → Apps → **+** → Neue App:
iOS · Name **Zählbrett** · Sprache **Deutsch** · Bundle-ID **zaehlbrett.app** ·
SKU `zaehlbrett`. Steht die Bundle-ID noch nicht in der Liste, legst du sie vorher unter
<https://developer.apple.com/account/resources/identifiers> mit **+** → App IDs → App an.
Ist der Name vergeben: „Zählbrett – Kasse zählen“ nehmen und in `fastlane/metadata/de-DE/name.txt` eintragen.
Gibt es noch den alten Eintrag mit `de.neueweberei.zaehlbrett`, blockiert der den Namen:
den alten Eintrag vorher umbenennen (App-Informationen → Name, z. B. „Zählbrett alt“) oder entfernen.

**2. API-Schlüssel erzeugen.** App Store Connect → **Benutzer und Zugriff** → **Integrationen**
→ **App Store Connect API** → Teamschlüssel **+** → Name „GitHub“, Zugriff **Admin**
(Admin ist nötig, damit das Zertifikat automatisch erstellt werden kann) → `.p8`-Datei herunterladen
(geht nur einmal!). Notiere **Schlüssel-ID** und **Issuer-ID** (steht oben über der Liste).
Die **Team-ID** steht auf <https://developer.apple.com/account> → Mitgliedschaft.

**3. In GitHub eintragen.** Repo → **Settings** → **Secrets and variables** → **Actions** →
**New repository secret**, viermal:

| Name | Inhalt |
|---|---|
| `APPSTORE_API_KEY_ID` | Schlüssel-ID |
| `APPSTORE_API_ISSUER_ID` | Issuer-ID |
| `APPSTORE_API_KEY_P8` | kompletter Text der .p8-Datei, inklusive `-----BEGIN PRIVATE KEY-----` |
| `APPLE_TEAM_ID` | Team-ID (10 Zeichen) |

Für Texte und Screenshots zusätzlich der Kontakt fürs Apple-Prüfteam (Apple zeigt ihn nicht öffentlich;
als Secret, weil dieses Repo öffentlich ist):

| Name | Inhalt |
|---|---|
| `APPSTORE_REVIEW_FIRST_NAME` | Vorname |
| `APPSTORE_REVIEW_LAST_NAME` | Nachname |
| `APPSTORE_REVIEW_PHONE` | Telefon mit Ländervorwahl, z. B. `+49 170 1234567` |
| `APPSTORE_REVIEW_EMAIL` | E-Mail-Adresse |

**4. Starten.** GitHub → Actions → „Zählbrett iOS → TestFlight / App Store“ → **Run workflow**.
Nach ca. 15 Minuten ist der Build hochgeladen, nach weiteren 10–30 Minuten in **TestFlight**.

### Zum Schluss in App Store Connect (2 Minuten)

- **TestFlight:** dich als internen Tester eintragen, dann über die TestFlight-App installieren.
- **App-Datenschutz:** „Keine Daten erfasst“ wählen. Das geht nur per Hand.
- **Preise:** kostenlos.
- **Zur Prüfung einreichen:** bei Version 0.1.0 den Build auswählen → „Zur Prüfung hinzufügen“.

## Lokal am Mac (optional)

```bash
cd zaehlbrett
npm install
npm run ios:sync
npm run ios:open
```

## Was im Projekt steckt

- Web-App (Vite) in `src/` + `index.html`, verpackt mit **Capacitor 8** (Swift Package Manager)
- Speichern über `@capacitor/preferences`, Haptik über `@capacitor/haptics`, Schriften eingebaut, komplett offline
- Icon und Startbildschirm hell/dunkel aus `assets/icon.svg` (`npm run icons`)
- `PrivacyInfo.xcprivacy` (kein Tracking, keine Datenerhebung, UserDefaults-Grund CA92.1),
  `ITSAppUsesNonExemptEncryption = false`
- **iCloud-Abgleich** über `NSUbiquitousKeyValueStore`: eigenes Plugin
  `ios/App/App/CloudStorePlugin.swift`, Zusammenführen in `src/cloud.js`.
  Lokal bleibt die Wahrheit – ohne iCloud-Anmeldung läuft alles rein auf dem Gerät.
  Angemeldet wird das Plugin in `MainViewController.swift`; Capacitor findet
  Plugins im App-Ziel **nicht** von allein, und der Fehler zeigt sich erst zur
  Laufzeit. Im Simulator ist der Abgleich nicht prüfbar: die iCloud-Berechtigung
  wird dort nicht angewandt, `available` meldet korrekt `false` und die App
  bleibt lokal. Echt prüfen lässt sich das erst auf dem Gerät über TestFlight,
  mit zwei angemeldeten Geräten.

## Hinweis zur Prüfung durch Apple

Apple lehnt manchmal sehr einfache Apps ab (Richtlinie 4.2 „Minimum Functionality“).
Kommt eine Ablehnung, sind gute nächste Schritte: Teilen der Aufstellung als Text oder PDF,
Widget mit der letzten Summe oder mehrere Kassen.
