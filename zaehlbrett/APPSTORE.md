# Zählbrett → App Store

Bargeld zählen für den Kassenabschluss. Eigenständige iPhone-App, **unabhängig von
ArtCyc Coach** (eigener Ordner, eigene Bundle-ID, eigenes Xcode-Projekt).

| | |
|---|---|
| App-Name | **Zählbrett** |
| Bundle-ID | `zaehlbrett.app` |
| Im App Store | https://apps.apple.com/de/app/id6843005451 |
| Version | steht in `package.json` |
| Geräte | iPhone und iPad, ab iOS 15 |
| Sprache | Deutsch und Englisch (`src/en.js`), nach der Sprache des Geräts oder in den Einstellungen |
| Daten | auf dem Gerät und in der eigenen iCloud, kein Login, kein Internet nötig |
| Datenschutz-URL | https://artcyc.app/zaehlbrett/datenschutz |
| Support-URL | https://artcyc.app/zaehlbrett |

## So kommt die App in den Store: automatisch per GitHub

Du brauchst **keinen Mac**. Der Workflow `.github/workflows/zaehlbrett-ios.yml` baut die
App auf einem Mac in der Cloud, signiert sie und lädt sie zu App Store Connect hoch:
- den **Build** für TestFlight,
- die **Texte** aus `fastlane/metadata/de-DE/` und `en-GB/` (Name, Untertitel, Beschreibung, Keywords, „Neue Funktionen“, URLs),
- die **Notizen fürs Apple-Prüfteam** aus `fastlane/review-notes.txt` (Englisch, bei jeder Version oben „What is new“ anpassen, keine Kontaktdaten),
- die **Screenshots** aus `fastlane/screenshots/` (`de-DE` und `en-GB`; iPhone 1320 × 2868 px, 6,9″; iPad `ipad-*` 2048 × 2732 px, 13″). Das sind echte Screenshots aus dem iOS-Simulator (iPhone 17 Pro Max, iPad Air 13″, Statusleiste 9:41) ohne Rahmen und Überschrift. `npm run screenshots` würde sie durch die alten gestalteten Bilder ersetzen, deshalb nur noch `npm run screenshots web` nutzen: Das setzt die deutschen iPhone-Screenshots und die beiden aus `docs/zaehlbrett-screenshots/` in einen iPhone-Rahmen und legt sie für die Webseite ab,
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
**New repository secret**, siebenmal:

| Name | Inhalt |
|---|---|
| `APPSTORE_API_KEY_ID` | Schlüssel-ID |
| `APPSTORE_API_ISSUER_ID` | Issuer-ID |
| `APPSTORE_API_KEY_P8` | kompletter Text der .p8-Datei, inklusive `-----BEGIN PRIVATE KEY-----` |
| `APPLE_TEAM_ID` | Team-ID (10 Zeichen) |
| `IOS_DIST_P12_BASE64` | Verteilzertifikat mit privatem Schlüssel als `.p12`, base64 |
| `IOS_DIST_P12_PASSWORD` | Passwort dieser `.p12` |
| `IOS_PROFILE_BASE64` | Bereitstellungsprofil „Zaehlbrett App Store CI“, base64 |

Den Kontakt fürs Apple-Prüfteam (Name, Telefon, E-Mail) trägst du nur bei der allerersten Version in
App Store Connect ein (Version → App-Prüfung). Danach übernimmt ihn der Ablauf aus der vorigen Version
(`scripts/review-info.mjs`). In GitHub steht davon nichts.

**4. Starten.** GitHub → Actions → „Zählbrett iOS → TestFlight / App Store“ → **Run workflow**.
Nach ca. 15 Minuten ist der Build hochgeladen, nach weiteren 10–30 Minuten in **TestFlight**.

### Zum Schluss in App Store Connect (2 Minuten)

- **TestFlight:** dich als internen Tester eintragen, dann über die TestFlight-App installieren.
- **App-Datenschutz:** „Keine Daten erfasst“ wählen. Das geht nur per Hand.
- **Preise:** kostenlos.
- **Zur Prüfung einreichen:** bei der neuen Version den Build auswählen → „Zur Prüfung hinzufügen“.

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

Bei 1.1.2 hat Apple nach Zweck, Zielgruppe, Bedienung und fremden Diensten gefragt. Die Antworten
stehen seitdem in `fastlane/review-notes.txt` und gehen mit jeder Version mit.
