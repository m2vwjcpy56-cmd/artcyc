import React, { useEffect, useLayoutEffect } from 'react';
import { ClipboardList, FileSpreadsheet, ListOrdered, MessageCircleQuestion, Undo2, WifiOff } from 'lucide-react';
import './landing.css';

// =============================================================
// ArtCyc — öffentliche Webseite (artcyc.app)
// Die Web-App liegt unter /web. Diese Seite ist die Außenwirkung:
// Start (auch unter /funktionen), Fragen, Kontakt, Impressum, Datenschutz,
// Konto löschen.
//
// Gestaltung: src/landing.css, alles unter der Klasse .lp, damit die App nichts
// davon abbekommt. Bilder und Schriften: public/webseite (nicht im
// Offline-Speicher der App, siehe globIgnores in vite.config.js).
// Die App-Bilder macht scripts/webseite-bilder.mjs aus docs/webseite-aufnahmen.
// Wenn sich die App sichtbar ändert, dort mit erneuern: alte Bilder versprechen
// sonst Falsches.
// =============================================================

const APP_STORE = 'https://apps.apple.com/de/app/artcyc/id6783066572';
const MAIL = 'info@artcyc.app';

function Apfel() {
  return (
    <svg width="17" height="21" viewBox="0 0 18 22" aria-hidden="true">
      <path fill="currentColor" d="M14.9 11.7c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9C4.4 5.9 2.8 6.9 1.9 8.5c-1.8 3.2-.5 7.9 1.3 10.5.9 1.3 1.9 2.7 3.2 2.6 1.3-.1 1.8-.8 3.3-.8s2 .8 3.4.8c1.4 0 2.3-1.3 3.1-2.6 1-1.5 1.4-2.9 1.4-3-.1 0-2.7-1-2.7-4.3zM12.4 4c.7-.9 1.2-2.1 1.1-3.3-1 0-2.3.7-3 1.6-.7.8-1.2 2-1.1 3.2 1.1.1 2.3-.6 3-1.5z" />
    </svg>
  );
}

// Das Rad vom Anmeldebild der App (AuthWheel in ArtCycCoach.jsx), hier mit
// gekreuzten Speichen wie am Kunstrad des Fahrers.
const SPEICHEN = Array.from({ length: 32 }, (_, i) => {
  const a = (i * 2 * Math.PI) / 32, b = a + (i % 2 ? 1 : -1) * 1.25;
  const p = (r, w) => `${(500 + r * Math.cos(w)).toFixed(1)} ${(500 + r * Math.sin(w)).toFixed(1)}`;
  return `M${p(46, b)}L${p(456, a)}`;
}).join('');

function Rad() {
  return (
    <div className="lp-radhalter"><svg className="lp-rad" viewBox="0 0 1000 1000" focusable="false">
      <g fill="none" stroke="currentColor">
        <circle cx="500" cy="500" r="484" strokeWidth="15" />
        <circle cx="500" cy="500" r="458" strokeWidth="3" />
        <circle cx="500" cy="500" r="46" strokeWidth="5" />
        <circle cx="500" cy="500" r="18" strokeWidth="5" />
        <path d={SPEICHEN} strokeWidth="2.4" />
      </g>
    </svg></div>
  );
}

function Leiste() {
  return (
    <nav className="lp-leiste" aria-label="Hauptmenü">
      <a className="lp-marke" href="/"><img src="/favicon.svg" alt="" width="38" height="38" />ArtCyc</a>
      <div className="lp-leiste-links">
        <a href="/#funktionen">Funktionen</a>
        <a href="/#fragen">Fragen</a>
        <a className="lp-leiste-app" href="/web">Web-App</a>
      </div>
    </nav>
  );
}

function Handy({ bild, alt, sofort }) {
  return (
    <div className="lp-handy">
      <img src={`/webseite/iphone-${bild}.webp`} width="952" height="1972" alt={alt} loading={sofort ? 'eager' : 'lazy'} decoding="async" />
    </div>
  );
}

const Knoepfe = () => (
  <div className="lp-knoepfe">
    <a className="lp-knopf lp-knopf-haupt" href={APP_STORE}><Apfel />Im App Store laden</a>
    <a className="lp-knopf lp-knopf-rand" href="/web">Im Browser öffnen</a>
  </div>
);

const Haken = ({ children }) => <ul className="lp-haken">{children.map(t => <li key={t}>{t}</li>)}</ul>;

// ---- Start ---------------------------------------------------------------

// Zeichen und Werte vom Wertungsbogen (UCI-Reglement, so rechnet auch die App).
const ZEICHEN = [
  { name: 'Kreuz', wert: '0,2', d: 'M6 6l12 12M18 6L6 18' },
  { name: 'Welle', wert: '0,5', d: 'M3 14c2.6-5.4 5.6-5.4 9-2s6.4 3.4 9-2' },
  { name: 'Strich', wert: '1,0', d: 'M12 4v16' },
  { name: 'Sturz', wert: '2,0', d: 'M12 4.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15z' },
];

// Auszug aus dem hinterlegten Reglement: Nummer, Disziplin, Bezeichnung, Punkte.
const REGLEMENT = [
  ['1103a', '1er', 'Sattelstand HR.', '5,7'],
  ['1124c', '1er', 'Lenkerhandstand S', '8,8'],
  ['1175a', '1er', 'Drehsprung 1-fach', '4,8'],
  ['1186a', '1er', 'Maute Sprung', '7,3'],
  ['2268a', '2er', 'Reitsitz / Schulterstand HR.', '2,0'],
  ['4241a', '4er', 'Mühle', '2,0'],
  ['6121a', '6er', 'Drei Mühlen', '0,8'],
];

const KACHELN = [
  { icon: ClipboardList, titel: 'Trainingsplan', text: 'Schreib auf, was du immer machst. Verknüpfte Übungen erfasst du direkt aus dem Plan.' },
  { icon: ListOrdered, titel: 'Programme', text: 'Stell deine Kür zusammen. Die aufgestellte Punktzahl rechnet die App mit.' },
  { icon: WifiOff, titel: 'Auch ohne Netz', text: 'Kein Empfang in der Halle? Du erfasst einfach weiter, übertragen wird später.' },
  { icon: FileSpreadsheet, titel: 'Excel und CSV', text: 'Deine Wettkämpfe als Wettkampfstatistik in der Excel-Vorlage oder als einfache Tabelle.' },
  { icon: MessageCircleQuestion, titel: 'KI-Coach', text: 'Frag deine eigenen Daten, zum Beispiel was zuletzt besser wurde. Zurzeit in der Web-App.' },
  { icon: Undo2, titel: 'Papierkorb', text: 'Aus Versehen gelöscht? 30 Tage lang holst du es zurück.' },
];

const FRAGEN = [
  { q: 'Was kostet ArtCyc?', a: <p>Im App Store lädst du ArtCyc kostenlos. Im Browser kostet es auch nichts.</p> },
  { q: 'Brauche ich ein iPhone?', a: <p>Nein. Unter <a href="/web">artcyc.app/web</a> läuft ArtCyc im Browser, am Rechner genauso wie auf dem Android-Handy. Mit demselben Konto siehst du überall dieselben Daten. Nur Wertungsbögen vom Foto lesen kann allein die App für iPhone und iPad. Sie braucht iOS 18 oder neuer.</p> },
  { q: 'Geht das auch ohne Internet?', a: <p>Das meiste ja. Training erfassen, Wettkämpfe werten und Programme bearbeiten gehen offline. Übertragen wird, sobald du wieder Netz hast. Für die Anmeldung, den Foto-Scan und den KI-Coach brauchst du Internet.</p> },
  { q: 'Wie bekommt mein Trainer Zugriff?', a: <p>Du lädst ihn in den Einstellungen mit einem Code ein. Er sieht dann deine Trainings, Wettkämpfe und Ziele. Für jeden Trainer legst du einzeln fest, ob er nur eintragen oder auch ändern und löschen darf.</p> },
  { q: 'Wozu sind Gruppen da?', a: <p>Für Lehrgang, Kader oder Verein. In einer Gruppe geht es nur um Feedback. Deine Trainings sieht die Leitung dort nicht. Wer alles sehen soll, den lädst du als Trainer ein.</p> },
  { q: 'Wie genau ist der Foto-Scan?', a: <p>Die App rechnet das Ergebnis nach und vergleicht es mit dem Bogen. Was sie unsicher gelesen hat, markiert sie. Schau vor dem Speichern trotzdem kurz drüber.</p> },
  { q: 'Wer sieht meine Daten?', a: <p>Andere Nutzer sehen deine Trainings nur, wenn du sie als Trainer einlädst. Gespeichert wird in einem Rechenzentrum in der EU. Mehr steht in der <a href="/datenschutz">Datenschutzerklärung</a>.</p> },
  { q: 'Welche Sprachen gibt es?', a: <p>Deutsch, Englisch, Französisch, Italienisch, Spanisch, Tschechisch, Ungarisch und Japanisch.</p> },
];

function Fragen() {
  return (
    <div className="lp-fragen">
      {FRAGEN.map(f => (
        <details key={f.q}>
          <summary>{f.q}</summary>
          <div className="lp-antwort">{f.a}</div>
        </details>
      ))}
    </div>
  );
}

function KontaktKarte() {
  return (
    <section className="lp-kontakt" id="kontakt">
      <div className="lp-wrap">
        <div className="lp-kontakt-karte">
          <h2>Fragen, Fehler oder Wünsche?</h2>
          <p>Schreib uns. Aus der App geht es am schnellsten: Einstellungen, dann „Idee oder Problem melden“.</p>
          <a className="lp-knopf lp-knopf-haupt" href={`mailto:${MAIL}`}>{MAIL}</a>
        </div>
      </div>
    </section>
  );
}

function Start() {
  return (
    <>
      <header className="lp-kopf">
        <div className="lp-wrap">
          <Leiste />
          <div className="lp-kopf-raster">
            <div className="lp-kopf-text">
              <p className="lp-vorzeile">Die App für Kunstradsport</p>
              <h1>Wissen,<br />was sitzt.</h1>
              <p className="lp-lead">ArtCyc zählt jeden Versuch im Training und jeden Abzug im Wettkampf. So siehst du für jede Übung, wie sicher sie ist.</p>
              <Knoepfe />
              <p className="lp-notiz">Kostenlos auf iPhone, iPad und im Browser</p>
            </div>
            <div className="lp-szene">
              <div className="lp-szene-hinten" aria-hidden="true">
                <Rad />
                <div className="lp-fahrer" />
              </div>
              <Handy sofort bild="uebersicht" alt="Übersicht in ArtCyc: letztes Training mit Maute-Sprung 7 von 7, Sattelstand 6 von 6 und Lenkerhandstand 3 von 4, darunter letzter Wettkampf und Bestleistung" />
            </div>
          </div>
        </div>
      </header>

      <main>
        <section className="lp-teil lp-andersrum" id="funktionen">
          <div className="lp-wrap lp-raster">
            <div className="lp-text">
              <p className="lp-oben">Training</p>
              <h2>Geklappt oder nicht? Ein Tipp.</h2>
              <p>Übung wählen, fahren, antippen. Nach dem Training weißt du genau, wie oft der Lenkerhandstand stand. Nach ein paar Wochen siehst du, ob es mehr wird.</p>
              <Haken>{['Mit Seil und ohne Seil getrennt gezählt', 'Auf Wunsch drei Stufen statt zwei', 'Direkt aus deinem Trainingsplan']}</Haken>
            </div>
            <Handy bild="erfassen" alt="Training erfassen in ArtCyc: Lenkerhandstand S, 5 Versuche geklappt, 1 nicht geklappt" />
          </div>
        </section>

        <section className="lp-teil">
          <div className="lp-wrap lp-raster">
            <div className="lp-text">
              <p className="lp-oben">Wettkampf</p>
              <h2>Bogen fotografieren. Abzüge sehen.</h2>
              <p>Die iPhone-App liest den Wertungsbogen vom Foto: Übungen, Abzüge, Endergebnis. Du schaust drüber und speicherst. Hast du den Bogen als PDF, geht das auch im Browser.</p>
              <p>Oder du tippst die Zeichen selbst ein, für jedes Kampfgericht einzeln.</p>
              <ul className="lp-zeichen">
                {ZEICHEN.map(z => (
                  <li key={z.name}>
                    <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={z.d} /></svg>
                    <span>{z.name}</span><b>−{z.wert}</b>
                  </li>
                ))}
              </ul>
            </div>
            <Handy bild="wettkampf" alt="Ausgewerteter Wettkampf in ArtCyc: Endergebnis 123,70 von 128,90 aufgestellten Punkten, dazu beide Kampfgerichte und die Abzüge je Übung" />
          </div>
        </section>

        <section className="lp-teil lp-andersrum">
          <div className="lp-wrap lp-raster">
            <div className="lp-text">
              <p className="lp-oben">Statistik</p>
              <h2>Was wird besser? Was kostet Punkte?</h2>
              <p>Jede Übung hat ihre eigene Seite: Erfolgsquote im Training, Abzug im Wettkampf, Verlauf über Wochen und Monate.</p>
              <Haken>{['Die Übungen mit dem höchsten Abzug stehen oben', 'Setz dir ein Ziel mit Quote und Datum', 'Ganze Programme im Training werten wie im Wettkampf']}</Haken>
            </div>
            <Handy bild="uebung" alt="Seite einer Übung in ArtCyc: Lenkerhandstand S mit 83 Prozent, Ziel 85 Prozent, noch 58 Tage, darunter die Erfolgsquote aus allen Trainings" />
          </div>
        </section>

        <section className="lp-band">
          <div className="lp-wrap lp-raster">
            <div className="lp-text">
              <p className="lp-oben">Trainer und Gruppen</p>
              <h2>Was die Trainerin sagt, steht an der Übung.</h2>
              <p>Feedback landet in ArtCyc direkt bei der Übung. Beim nächsten Training liest du nach, worauf du achten wolltest.</p>
              <p>Für Lehrgang oder Kader legst du eine Gruppe an. Alle treten per Code oder <span className="lp-nb">E-Mail</span> bei.</p>
              <Haken>{['Trainer betreuen mehrere Sportler in einem Konto', 'Wer als Trainer eingeladen ist, sieht deine Trainings und Wettkämpfe', 'Du bestimmst, wer ändern und löschen darf']}</Haken>
            </div>
            <Handy bild="feedback" alt="Feedback in ArtCyc: zum Drehsprung steht, was auffiel und was beim nächsten Mal zu tun ist" />
          </div>
        </section>

        <section className="lp-regl">
          <div className="lp-wrap lp-raster">
            <div className="lp-text">
              <p className="lp-oben">Reglement</p>
              <h2>Über 2.000 Übungen, alle mit Nummer und Punkten.</h2>
              <p>Du legst nichts von Hand an. Such nach dem Namen oder der Übungsnummer und tippe an. Vom 1er bis zum 6er ist alles aus dem offiziellen Reglement hinterlegt.</p>
            </div>
            <table className="lp-tafel">
              <thead><tr><th scope="col">Nr.</th><th scope="col">Übung</th><th scope="col">Punkte</th></tr></thead>
              <tbody>
                {REGLEMENT.map(([nr, art, name, punkte]) => (
                  <tr key={nr}><td>{nr}</td><td>{name} <span>{art}</span></td><td>{punkte}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="lp-mehr">
          <div className="lp-wrap">
            <h2 className="lp-titel">Und das kann ArtCyc noch</h2>
            <div className="lp-kacheln">
              {KACHELN.map(k => (
                <div className="lp-kachel" key={k.titel}>
                  <k.icon size={24} strokeWidth={1.9} aria-hidden="true" />
                  <h3>{k.titel}</h3>
                  <p>{k.text}</p>
                </div>
              ))}
            </div>
            <Knoepfe />
          </div>
        </section>

        <section className="lp-faq" id="fragen">
          <div className="lp-wrap">
            <h2 className="lp-titel">Häufige Fragen</h2>
            <Fragen />
          </div>
        </section>

        <KontaktKarte />
      </main>
    </>
  );
}

// ---- Textseiten ----------------------------------------------------------
function Textseite({ titel, unter, children, nackt }) {
  return (
    <>
      <header className="lp-kopf lp-kopf-klein">
        <div className="lp-wrap">
          <Leiste />
          <h1>{titel}</h1>
          {unter && <p className="lp-lead">{unter}</p>}
        </div>
      </header>
      <main className={nackt ? 'lp-wrap' : 'lp-wrap lp-doc'}>{children}</main>
    </>
  );
}

function FragenSeite() {
  return (
    <>
      <Textseite titel="Häufige Fragen" nackt><Fragen /></Textseite>
      <KontaktKarte />
    </>
  );
}

function Kontakt() {
  return (
    <Textseite titel="Kontakt">
      <section>
        <h2>E-Mail</h2>
        <p><a href={`mailto:${MAIL}`}>{MAIL}</a></p>
      </section>
      <section>
        <h2>Aus der App</h2>
        <p>Fragen, Fehler oder Wünsche meldest du am schnellsten direkt in der App: Einstellungen, dann „Idee oder Problem melden“.</p>
      </section>
      <section>
        <h2>Oft gefragt</h2>
        <p>Kosten, Android, Trainer einladen: Vieles steht schon bei den <a href="/faq">häufigen Fragen</a>.</p>
      </section>
    </Textseite>
  );
}

// ---- Impressum ----------------------------------------------------------
function Impressum() {
  return (
    <Textseite titel="Impressum">
      <section>
        <h2>Angaben gemäß § 5 DDG</h2>
        <p>Ruben Geyer<br />
          Borsigstr. 26<br />
          73249 Wernau</p>
      </section>
      <section>
        <h2>Kontakt</h2>
        <p>E-Mail: info@artcyc.app<br />Telefon: +49 160 8280306</p>
      </section>
    </Textseite>
  );
}

// ---- Datenschutz --------------------------------------------------------
function Datenschutz() {
  return (
    <Textseite titel="Datenschutzerklärung">
      <section><h2>1. Verantwortlicher</h2><p>Ruben Geyer, Borsigstr. 26, 73249 Wernau. Kontakt: info@artcyc.app (weitere Angaben im Impressum).</p></section>
      <section><h2>2. Welche Daten wir verarbeiten</h2><p>Konto-Daten (Name, E-Mail) sowie die von dir eingegebenen Trainings-, Wettkampf- und Sportlerdaten. Diese sind nötig, um die App-Funktionen bereitzustellen.</p></section>
      <section><h2>3. Hosting & Speicherung</h2><p>Die App wird über Vercel ausgeliefert; Daten werden bei Supabase (Rechenzentrum EU) gespeichert. Mit diesen Anbietern bestehen Verträge zur Auftragsverarbeitung.</p></section>
      <section><h2>4. KI-Funktionen (Scan und KI-Coach)</h2><p>Zwei Funktionen der App arbeiten mit einem KI-Dienst. Beim <b>Wertungsbogen-Scan</b> wird das aufgenommene Foto zur automatischen Texterkennung übertragen. Beim <b>KI-Coach</b> werden deine Übungen, Trainings, Wettkämpfe und Programme sowie dein Name übertragen, damit sich die Antwort auf deine Daten beziehen kann; Namen anderer Sportlerinnen und Sportler werden dabei nicht übertragen. Die Übertragung läuft in beiden Fällen über OpenRouter (OpenRouter, Inc., USA) an Google Gemini (Google, auch USA). Die Fotos und Anfragen werden dort nur zur Beantwortung verarbeitet und nicht dauerhaft bei uns gespeichert. Beide Funktionen sind freiwillig; Rechtsgrundlage ist deine Einwilligung bzw. die Vertragserfüllung (Art. 6 Abs. 1 lit. a/b DSGVO). Nutzt du sie nicht, findet diese Übermittlung nicht statt.</p></section>
      <section><h2>5. Zweck & Rechtsgrundlage</h2><p>Die Verarbeitung erfolgt zur Vertragserfüllung (Art. 6 Abs. 1 lit. b DSGVO) bzw. auf Grundlage deiner Einwilligung.</p></section>
      <section><h2>6. Deine Rechte</h2><p>Du hast das Recht auf Auskunft, Berichtigung, Löschung und Datenübertragbarkeit. Konto und Daten kannst du jederzeit in der App löschen (Einstellungen → Konto löschen). Wie das geht und was dabei gelöscht wird, steht auf <a href="/konto-loeschen">Konto und Daten löschen</a>.</p></section>
      <section><h2>7. Kontakt</h2><p>Bei Datenschutz-Fragen: info@artcyc.app.</p></section>
    </Textseite>
  );
}
// ---- Konto löschen -------------------------------------------------------
// Pflichtseite für Google Play: Apps mit Konten brauchen eine eigene,
// ohne Anmeldung erreichbare Adresse, unter der die Löschung angefordert
// werden kann. Ein Nebensatz in der Datenschutzerklärung reicht Google nicht.
// Der englische Teil steht mit drin, weil es nur EINE solche Adresse gibt und
// der Prüfer nicht zwingend Deutsch liest.
//
// Inhaltlich muss das hier zur App passen: `delete_my_account` (Postgres-RPC,
// src/lib/supabase.js) löscht sofort und endgültig, der Papierkorb greift
// dabei NICHT. Sportler, die man nur betreut, gehören deren eigenem Konto und
// bleiben. Wer das in der App ändert, ändert bitte auch diese Seite.
function KontoLoeschen() {
  return (
    <Textseite titel="Konto und Daten löschen" unter="ArtCyc Coach · Ruben Geyer">
      <section>
        <h2>In der App (sofort)</h2>
        <p>Öffne <b>Einstellungen → Konto löschen</b> und bestätige. Das Konto und alle
          zugehörigen Daten werden unmittelbar gelöscht. Es gibt keine Wartezeit und
          keine Wiederherstellung — auch nicht über den Papierkorb.</p>
      </section>

      <section>
        <h2>Per E-Mail (wenn du dich nicht anmelden kannst)</h2>
        <p>Schreib an <a href="mailto:info@artcyc.app?subject=Konto%20l%C3%B6schen"
         >info@artcyc.app</a> von der Adresse, mit der das Konto
          angelegt wurde. Die Löschung erfolgt innerhalb von 30 Tagen; du bekommst eine
          Bestätigung.</p>
      </section>

      <section>
        <h2>Was gelöscht wird</h2>
        <ul>
          <li>Konto samt Name und E-Mail-Adresse</li>
          <li>Trainings, Wettkämpfe, Übungen und Programme</li>
          <li>Sportlerinnen und Sportler, die du selbst angelegt hast</li>
          <li>Inhalte im Papierkorb</li>
        </ul>
      </section>

      <section>
        <h2>Was bleibt</h2>
        <p>Sportlerinnen und Sportler, die du nur <b>betreust</b>, gehören deren eigenem
          Konto und bleiben bestehen — du verlierst lediglich den Zugriff. Sicherungskopien
          der Datenbank werden turnusmäßig überschrieben; bis dahin können Reste darin
          liegen. Aus ihnen wird nichts wiederhergestellt.</p>
      </section>

      <section>
        <h2>Fragen</h2>
        <p><a href="mailto:info@artcyc.app">info@artcyc.app</a> ·
          weitere Angaben im <a href="/impressum">Impressum</a> und
          in der <a href="/datenschutz">Datenschutzerklärung</a>.</p>
      </section>

      <section lang="en">
        <h2>In English</h2>
        <p>To delete your ArtCyc Coach account and all associated data, open
          <b> Settings → Delete account</b> in the app and confirm; deletion is immediate
          and permanent. If you cannot sign in, email <a href="mailto:info@artcyc.app"
         >info@artcyc.app</a> from your account address — we delete
          within 30 days. Deleted: account name and email, trainings, competitions,
          exercises, programs, athletes you created, and anything in the trash. Kept:
          athletes you only coach, which belong to their own accounts. Database backups
          are rotated and overwritten; nothing is restored from them.</p>
      </section>
    </Textseite>
  );
}

// ---- Fuß -----------------------------------------------------------------
function Fuss({ mitBildern }) {
  return (
    <footer className="lp-fuss">
      <div className="lp-wrap">
        <nav aria-label="Fußzeile">
          <a href="/#funktionen">Funktionen</a>
          <a href="/faq">Fragen</a>
          <a href="/kontakt">Kontakt</a>
          <a href="/web">Web-App</a>
        </nav>
        <nav aria-label="Rechtliches">
          <a href="/impressum">Impressum</a>
          <a href="/datenschutz">Datenschutz</a>
          <a href="/konto-loeschen">Konto löschen</a>
        </nav>
        <p>© {new Date().getFullYear()} ArtCyc{mitBildern && '. Die App-Bilder zeigen die Web-App auf dem iPhone mit Beispieldaten.'}</p>
      </div>
    </footer>
  );
}

const TITEL = 'ArtCyc: Training und Wettkampf im Kunstradsport';
const SEITEN = {
  '/': { zeige: Start, titel: TITEL },
  // Die frühere eigene Seite „Funktionen“ ist in der Startseite aufgegangen.
  // Alte Links landen dort, wo es um die Funktionen geht.
  '/funktionen': { zeige: Start, titel: TITEL, ziel: 'funktionen' },
  '/faq': { zeige: FragenSeite, titel: 'Häufige Fragen · ArtCyc' },
  '/kontakt': { zeige: Kontakt, titel: 'Kontakt · ArtCyc' },
  '/impressum': { zeige: Impressum, titel: 'Impressum · ArtCyc' },
  '/datenschutz': { zeige: Datenschutz, titel: 'Datenschutz · ArtCyc' },
  '/konto-loeschen': { zeige: KontoLoeschen, titel: 'Konto und Daten löschen · ArtCyc' },
};

export default function Landing() {
  const pfad = (typeof window !== 'undefined' ? window.location.pathname : '/').replace(/\/+$/, '') || '/';
  const seite = SEITEN[pfad] || SEITEN['/'];

  // Vor dem ersten Zeichnen, damit nichts umspringt. Hell oder dunkel regelt
  // landing.css über prefers-color-scheme; `data-theme` braucht nur index.css,
  // die sonst den hellen App-Grund auf <body> malt.
  useLayoutEffect(() => {
    const html = document.documentElement;
    html.classList.add('lp-html');
    document.title = seite.titel;
    // Der Kopf ist immer nachtblau, also auch die Browserleiste darüber.
    for (const m of document.querySelectorAll('meta[name="theme-color"]')) {
      m.removeAttribute('media');
      m.setAttribute('content', '#0B0F17');
    }
    const dunkel = window.matchMedia?.('(prefers-color-scheme: dark)');
    const setze = () => html.setAttribute('data-theme', dunkel?.matches ? 'dark' : 'light');
    setze();
    dunkel?.addEventListener?.('change', setze);
    return () => dunkel?.removeEventListener?.('change', setze);
  }, []);

  // Sprungziele gibt es erst, wenn React gezeichnet hat. Der Browser hat den
  // Anker aus der Adresse da schon vergeblich gesucht.
  useEffect(() => {
    const ziel = seite.ziel || window.location.hash.slice(1);
    if (ziel) document.getElementById(ziel)?.scrollIntoView({ behavior: 'instant' });
  }, []);

  return <div className="lp"><seite.zeige /><Fuss mitBildern={seite.zeige === Start} /></div>;
}
