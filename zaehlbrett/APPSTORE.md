# Zählbrett → App Store

Bargeld zählen für den Kassenabschluss. Eigenständige iPhone-App, **unabhängig von
ArtCyc Coach** (eigener Ordner, eigene Bundle-ID, eigenes Xcode-Projekt).

| | |
|---|---|
| App-Name | **Zählbrett** |
| Bundle-ID | `de.neueweberei.zaehlbrett` |
| Version | **0.1.0** (Beta), Build 1 |
| Geräte | nur iPhone, nur Hochformat, ab iOS 15 |
| Daten | nur lokal auf dem Gerät, kein Login, kein Internet nötig |

## Schon erledigt

- Web-App (Vite) in `src/` + `index.html`, verpackt mit **Capacitor 8** (Swift Package Manager, kein CocoaPods)
- Xcode-Projekt: `ios/App/App.xcodeproj`
- App-Icon (1024 px, ohne Transparenz) und Startbildschirm hell/dunkel aus `assets/icon.svg` (`npm run icons`)
- Speichern über `@capacitor/preferences`, damit iOS die Daten nicht wegräumt. Dazu kommt Haptik beim Tippen auf + / −
- Schriften sind in die App eingebaut, sie läuft komplett offline
- Export-Compliance vorbeantwortet (`ITSAppUsesNonExemptEncryption = false`)
- Datenschutz-Manifest `PrivacyInfo.xcprivacy` (kein Tracking, keine Datenerhebung, UserDefaults-Grund CA92.1)

## Auf dem Mac (einmalig)

```bash
cd zaehlbrett
npm install
npm run ios:sync
npm run ios:open
```

In Xcode: Target **App** → **Signing & Capabilities** → „Automatically manage signing“ an,
**Team** = dein Apple-Developer-Account (derselbe wie bei ArtCyc Coach).

## App in App Store Connect anlegen

<https://appstoreconnect.apple.com> → Apps → **+** → Neue App
- Plattform **iOS**, Name **Zählbrett**, Primärsprache **Deutsch**
- Bundle-ID **de.neueweberei.zaehlbrett**, SKU z. B. `zaehlbrett`

Ist der Name „Zählbrett“ schon vergeben, geht z. B. „Zählbrett – Kasse zählen“.

## Hochladen → TestFlight (Beta)

1. Xcode: Ziel **Any iOS Device (arm64)** → **Product → Archive**
2. Organizer → **Distribute App** → **TestFlight & App Store** → Upload
3. App Store Connect → TestFlight → dich als internen Tester eintragen → in der TestFlight-App installieren

Bei jedem neuen Upload **Build-Nummer +1** (Target → General → Build).
Neue Version: `package.json` → `version` **und** in Xcode „Version“ anpassen.

## Danach: echte App-Store-Veröffentlichung

Diese Angaben verlangt Apple. Die Texte kannst du so übernehmen:

**Untertitel (max. 30 Zeichen):** Bargeld zählen, Kasse abschließen

**Beschreibung:**
> Zählbrett macht den Kassenabschluss einfach. Du zählst wie gewohnt deine Scheine und
> Münzen und tippst nur die Stückzahl ein. Zählbrett rechnet sofort aus, wie viel Geld
> in jeder Stückelung steckt, und zeigt die Gesamtsumme, getrennt nach Scheinen und Münzen.
>
> • Alle Euro-Scheine von 5 bis 500 € und alle Münzen von 1 Cent bis 2 €
> • Stückzahl eintippen oder mit + / − zählen
> • Gesamtsumme immer im Blick
> • Zählungen mit Datum und Uhrzeit speichern und später nachschauen
> • Funktioniert ohne Internet und ohne Konto. Deine Daten bleiben auf deinem iPhone.

**Keywords (max. 100 Zeichen):** Kasse,Kassenabschluss,Bargeld,zählen,Münzen,Scheine,Kassensturz,Euro,Wechselgeld,Tageskasse

**Kategorie:** Finanzen (zweite: Business) · **Altersfreigabe:** 4+ · **Preis:** kostenlos

**App-Datenschutz:** „Keine Daten erfasst“ auswählen.

**Datenschutz-URL (Pflicht):** `https://artcyc.app/zaehlbrett/datenschutz`

**Support-URL (Pflicht):** `https://artcyc.app/zaehlbrett`

Beide Seiten liegen im ArtCyc-Repo unter `public/zaehlbrett/` und sind online, sobald der
Branch in `main` gemergt und auf Vercel deployt ist.

**Screenshots:** fertig in `appstore/screenshots/`, Größe 1320 × 2868 px (6,9″, iPhone 16 Pro Max).
In App Store Connect bei „iPhone 6,9″-Display“ in dieser Reihenfolge hochladen:
1. `01-zaehlen.png`: Stückzahl eintippen, Summe steht
2. `02-muenzen.png`: Jede Münze zählt, bis zum Cent
3. `03-gespeichert.png`: Kassenabschluss gespeichert
4. `04-offline.png`: Ohne Konto, ohne Internet (Dunkelmodus)

Kleinere iPhone-Größen braucht Apple nicht, es skaliert die 6,9″-Bilder selbst.

## Hinweis zur Prüfung durch Apple

Apple lehnt manchmal sehr einfache Apps ab (Richtlinie 4.2 „Minimum Functionality“).
Zählbrett hat mit Speichern, Verlauf, Offline-Betrieb und Haptik eine echte Funktion.
Kommt trotzdem eine Ablehnung, sind gute nächste Schritte: Teilen der Aufstellung als
Text oder PDF, Widget mit der letzten Summe oder mehrere Kassen.
