import React, { useEffect, useLayoutEffect } from 'react';
import { FileSpreadsheet, ListOrdered, MessageCircleQuestion, WifiOff } from 'lucide-react';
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
// Die App-Bilder macht scripts/webseite-bilder.mjs aus docs/webseite-aufnahmen,
// den Fahrer im Kopf zeichnet scripts/webseite-fahrer.mjs.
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
    <div className="lp-hinten" aria-hidden="true"><div className="lp-radhalter"><svg className="lp-rad" viewBox="0 0 1000 1000" focusable="false">
      <g fill="none" stroke="currentColor">
        <circle cx="500" cy="500" r="484" strokeWidth="15" />
        <circle cx="500" cy="500" r="458" strokeWidth="3" />
        <circle cx="500" cy="500" r="46" strokeWidth="5" />
        <circle cx="500" cy="500" r="18" strokeWidth="5" />
        <path d={SPEICHEN} strokeWidth="2.4" />
      </g>
    </svg></div></div>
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

// Auszug aus dem hinterlegten Reglement, nur bekannte Übungen aus dem 1er-Kunstrad:
// Nummer, Bezeichnung, Punkte.
const REGLEMENT = [
  ['1103a', 'Sattelstand HR.', '5,7'],
  ['1104a', 'Frontlenkerstand HR.', '4,0'],
  ['1121a', 'Kopfstand HR.', '4,4'],
  ['1124c', 'Lenkerhandstand S', '8,8'],
  ['1175a', 'Drehsprung 1-fach', '4,8'],
  ['1186a', 'Maute Sprung', '7,3'],
  ['1201a', 'Reitsitzsteiger HR.', '2,4'],
];

// Der Beispiel-Bogen neben der Wettkampf-Aufnahme: dieselben Übungen und Zeichen, aus denen
// das Ergebnis auf dem Handy entstanden ist. Je Kampfgericht Kreuz, Welle, Strich, Sturz.
const BOGEN = [
  ['Sattelstand HR.', 5.7, [1, 1], []],
  ['Frontlenkerstand HR.', 4, [1, 1], []],
  ['Maute Sprung', 7.3, [], []],
  ['Lenkerhandstand S', 8.8, [], [0, 1]],
  ['Kopfstand HR.', 4.4, [], []],
  ['Drehsprung 2-fach T', 6.8, [0, 1], []],
  ['Standsteiger HR.', 4, [], []],
  ['Standsteiger rw. R.', 5.9, [1], []],
  ['Kehrstandsteiger rw. HR.', 5.5, [1], [0, 1]],
  ['Dornstandsteiger rw. R.', 6, [], []],
  ['Steuerrohrst. rw. frh. HR.', 4.4, [0, 1], []],
  ['Kehrsteuerrohrst. rw. frh. R.', 5.2, [], []],
  ['Lenkersitzst. rw. frh. HR.', 4.4, [1], [2]],
  ['Kehrlenkersitzst. rw. frh.', 4.8, [], []],
  ['Überg. Reitsitzst. Steuerr.', 5.3, [0, 1], [2, 1]],
  ['Reitsitzsteiger rw. R.', 4.5, [], [0, 0, 1]],
  ['Kehrreitsitzst. rw. frh. R.', 5.2, [], [1]],
  ['Damensitzsteiger rw. R.', 6.2, [0, 0, 1], [1]],
  ['Sattellenkerhandstand S', 8.6, [0, 1], [1]],
  ['Kehrlenkerdoppelstützw. S', 4.6, [], [2]],
  ['Kehrlenkerstand R.', 4.6, [1], [1]],
  ['Sattellenkerstand rw. R.', 6.9, [], []],
  ['Dornstandsteiger R.', 3.2, [1], []],
  ['Reitsitzsteiger R.', 2.6, [], [0, 1]],
];
const zahl = (n, stellen = 2) => n.toFixed(stellen).replace('.', ',');
const abzug = kg => BOGEN.reduce((s, z) => s + z[kg].reduce((t, n, i) => t + n * [.2, .5, 1, 2][i], 0), 0);

function Bogen() {
  const KG = [196, 280], SP = 20, zeile = i => 116 + i * 20;
  const aufgestellt = BOGEN.reduce((s, z) => s + z[1], 0), ab = [abzug(2), abzug(3)], ende = aufgestellt - (ab[0] + ab[1]) / 2;
  const zeichen = (i, x, y, k = .56) => <path key={`${i}/${x}/${y}`} d={ZEICHEN[i].d} transform={`translate(${x - 12 * k} ${y - 12 * k}) scale(${k})`} />;
  return (
    <svg className="lp-bogen" viewBox="0 0 376 660" role="img" aria-label="Wertungsbogen mit Beispieldaten: 24 Übungen, daneben die Abzüge beider Kampfgerichte">
      <rect width="376" height="660" rx="5" className="lp-bogen-papier" />
      <text x="16" y="34" className="lp-bogen-titel">Wertungsbogen</text>
      <text x="16" y="53">Vereinspokal, 28.11.2026</text>
      <text x="360" y="34" textAnchor="end">Startnummer 7</text>
      <text x="360" y="53" textAnchor="end">Anna Muster</text>
      <g className="lp-bogen-klein"><text x="16" y="96">Übung</text><text x="186" y="96" textAnchor="end">Punkte</text>
        {KG.map((x, k) => <text key={x} x={x + 40} y="82" textAnchor="middle">Kampfgericht {k + 1}</text>)}</g>
      <g fill="none" stroke="#5C6880" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">{KG.flatMap(x => ZEICHEN.map((_, i) => zeichen(i, x + 10 + i * SP, 93, .5)))}</g>
      <path fill="none" stroke="#D3D8E2" d={BOGEN.map((_, i) => `M16 ${zeile(i) - 14}H360`).join('') + `M16 ${zeile(24) - 14}H360` + KG.map(x => `M${x} 102V${zeile(24) - 14}`).join('')} />
      {BOGEN.map(([name, punkte], i) => <g key={name}><text x="16" y={zeile(i)}>{name}</text><text x="186" y={zeile(i)} textAnchor="end">{zahl(punkte, 1)}</text></g>)}
      <g className="lp-bogen-tinte">{BOGEN.flatMap((z, i) => KG.flatMap((x, k) => z[k + 2].flatMap((n, a) => Array.from({ length: n }, (_, m) => zeichen(a, x + 10 + a * SP + (n > 1 ? m * 7 - 3.5 : 0), zeile(i) - 4)))))}</g>
      <g className="lp-bogen-fett"><text x="16" y={zeile(24) + 6}>Abzug</text>{KG.map((x, k) => <text key={x} x={x + 80} y={zeile(24) + 6} textAnchor="end">{zahl(ab[k])}</text>)}
        <text x="16" y={zeile(25) + 8}>Endergebnis</text><text x="360" y={zeile(25) + 8} textAnchor="end">{zahl(ende)}</text></g>
    </svg>
  );
}

const KACHELN = [
  { icon: ListOrdered, titel: 'Programme', text: 'Stell deine Kür zusammen und ArtCyc rechnet die Punkte aus. Im Training wertest du die Kür wie im Wettkampf.' },
  { icon: WifiOff, titel: 'Auch ohne Internet', text: 'Du kannst dein Training auch in einer Halle ohne Empfang eintragen. Es wird später übertragen.' },
  { icon: FileSpreadsheet, titel: 'Wettkämpfe in Excel', text: 'Du kannst deine Wettkämpfe als Excel-Datei speichern, auch in der Vorlage „Wettkampfstatistik“.' },
  { icon: MessageCircleQuestion, titel: 'KI-Coach', text: 'Er beantwortet dir Fragen zu deinem Training. Zurzeit gibt es ihn nur im Browser am Rechner.' },
];

const FRAGEN = [
  { q: 'Was kostet ArtCyc?', a: <p>Nichts. ArtCyc ist im App Store und im Browser kostenlos.</p> },
  { q: 'Brauche ich ein iPhone?', a: <p>Nein. Unter <a href="/web">artcyc.app/web</a> läuft ArtCyc auch im Browser, am Rechner und auf dem Android-Handy. Mit demselben Konto siehst du überall dieselben Daten. Die App für iPhone und iPad braucht iOS 18 oder neuer. Nur dort gibt es Widgets und abends einen Rückblick auf dein Training.</p> },
  { q: 'Geht ArtCyc auch ohne Internet?', a: <p>Ja, das meiste. Du kannst Trainings eintragen, Wettkämpfe werten und Programme bearbeiten. Sobald du wieder Internet hast, wird alles übertragen. Zum Anmelden, für den KI-Coach und zum Einlesen von Wertungsbögen solltest du Internet haben.</p> },
  { q: 'Wie lade ich meinen Trainer ein?', a: <p>Du erstellst in den Einstellungen einen Code und gibst ihn deinem Trainer. Er sieht dann deine Trainings, Wettkämpfe und Ziele. Für jeden Trainer legst du einzeln fest, ob er nur eintragen oder auch ändern und löschen darf.</p> },
  { q: 'Wozu sind Gruppen da?', a: <p>Gruppen sind für Lehrgänge, Kader und Vereine gedacht. Die Leitung sieht dort nur das Feedback zu dir, nicht deine Trainings und Wettkämpfe. Wenn jemand alles sehen soll, lädst du ihn als Trainer ein.</p> },
  { q: 'Wie zuverlässig ist das Einlesen?', a: <p>ArtCyc vergleicht die Abzüge mit den Summen auf dem Wertungsbogen und gibt dir einen Hinweis, wenn etwas nicht passt. Schau vor dem Speichern trotzdem kurz drüber.</p> },
  { q: 'Kann ich Gelöschtes zurückholen?', a: <p>Meistens ja. Trainings, Wettkämpfe, Übungen, Programme und Feedback findest du noch 30 Tage lang in den Einstellungen unter „Zuletzt gelöscht“, in der iPhone-App unter „Papierkorb“. Ein gelöschtes Sportlerprofil oder Konto ist dagegen sofort weg.</p> },
  { q: 'Wer sieht meine Daten?', a: <p>Dein Trainer sieht deine Trainings und Wettkämpfe. Die Leitung einer Gruppe sieht nur das Feedback zu dir. Deine Daten liegen in einem Rechenzentrum in der EU. Mehr dazu steht in der <a href="/datenschutz">Datenschutzerklärung</a>.</p> },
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
          <p>Schreib uns eine E-Mail oder tippe in der App unter Einstellungen auf „Idee oder Problem melden“.</p>
          <a className="lp-knopf lp-knopf-haupt" href={`mailto:${MAIL}`}>{MAIL}</a>
        </div>
      </div>
    </section>
  );
}

function Start() {
  return (
    <>
      <header className="lp-kopf lp-kopf-start">
        <Rad />
        <div className="lp-wrap">
          <Leiste />
          <div className="lp-kopf-raster">
            <div className="lp-kopf-text">
              <p className="lp-vorzeile">Die App für den Kunstradsport</p>
              <h1>Training und<br />Wettkampf<br />im Blick.</h1>
              <p className="lp-lead">Mit ArtCyc siehst du bei jeder Übung, wie oft sie im Training klappt und wie viele Abzüge du dafür im Wettkampf bekommst.</p>
            </div>
            <div className="lp-kopf-tun">
              <Knoepfe />
              <p className="lp-notiz">Kostenlos auf iPhone, iPad und im Browser</p>
            </div>
            <div className="lp-fahrer" aria-hidden="true" />
            <Handy sofort bild="uebersicht" alt="Übersicht in ArtCyc: letztes Training mit Maute-Sprung 7 von 7, Kopfstand 10 von 10 und Lenkerhandstand 3 von 4, darunter letzter Wettkampf und Bestleistung" />
          </div>
        </div>
      </header>

      <main>
        <section className="lp-teil lp-andersrum" id="funktionen">
          <div className="lp-wrap lp-raster">
            <div className="lp-text">
              <p className="lp-oben">Training</p>
              <h2>Geklappt oder nicht?<br />Einfach antippen.</h2>
              <p>Wähl eine Übung aus oder öffne sie direkt aus deinem Trainingsplan. So hast du jederzeit im Überblick, wie gut deine Übungen klappen und welche Fortschritte du machst.</p>
              <div className="lp-versuche" role="img" aria-label="Sechs Versuche: fünf geklappt, der dritte nicht">
                {[1, 1, 0, 1, 1, 1].map((ok, i) => <span key={i} className={ok ? undefined : 'lp-daneben'}>{i + 1}</span>)}
              </div>
            </div>
            <Handy bild="erfassen" alt="Training erfassen in ArtCyc: Lenkerhandstand S, 5 Versuche geklappt, 1 nicht geklappt" />
          </div>
        </section>

        <section className="lp-teil">
          <div className="lp-wrap lp-raster">
            <div className="lp-text">
              <p className="lp-oben">Wettkampf</p>
              <h2>ArtCyc liest deinen<br />Wertungsbogen ein.</h2>
              <p>Wenn du den Wertungsbogen vom Wettkampf als PDF hast, übernimmt ArtCyc daraus Übungen, Abzüge und Endergebnis. Du schaust kurz drüber und speicherst.</p>
              <p>Du kannst die Abzüge auch selbst eintragen, für jedes Kampfgericht einzeln.</p>
              <ul className="lp-zeichen">
                {ZEICHEN.map(z => (
                  <li key={z.name}>
                    <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={z.d} /></svg>
                    <span>{z.name}</span><b>−{z.wert}</b>
                  </li>
                ))}
              </ul>
            </div>
            <div className="lp-paar">
              <Bogen />
              <Handy bild="wettkampf" alt="Derselbe Wettkampf in ArtCyc: Endergebnis 123,70 von 128,90 aufgestellten Punkten, dazu beide Kampfgerichte und die Abzüge je Übung" />
            </div>
          </div>
        </section>

        <section className="lp-teil lp-andersrum">
          <div className="lp-wrap lp-raster">
            <div className="lp-text">
              <p className="lp-oben">Statistik</p>
              <h2>Jede Übung hat<br />ihre eigene Seite.</h2>
              <p>Dort siehst du die Erfolgsquote im Training, die Abzüge im Wettkampf und das Feedback von deinen Trainern. Der Verlauf zeigt dir, wie sich die Übung über Wochen und Monate entwickelt.</p>
              <p>Setz dir ein Ziel, zum Beispiel 85 % Erfolgsquote bis zum Meldeschluss einer Meisterschaft. ArtCyc zeigt dir, ob du gut in der Zeit liegst.</p>
            </div>
            <Handy bild="uebung" alt="Seite einer Übung in ArtCyc: Lenkerhandstand S mit 83 Prozent, Ziel 85 Prozent, noch 58 Tage, darunter die Erfolgsquote aus allen Trainings" />
          </div>
        </section>

        <section className="lp-band">
          <div className="lp-wrap lp-raster">
            <div className="lp-text">
              <p className="lp-oben">Trainer und Gruppen</p>
              <h2 className="lp-lang">Feedback vom Trainer,<br />direkt bei der Übung.</h2>
              <p>Dein Trainer speichert sein Feedback direkt bei der Übung. Du kannst es jederzeit abrufen und dir noch einmal vor Augen führen, worauf du achten sollst.</p>
              <p>Für Lehrgänge oder Kader kannst du auch eine Gruppe anlegen. Beitreten kann man ganz einfach per Code oder über eine Einladung per <span className="lp-nb">E-Mail</span>.</p>
              <Haken>{['Zum Feedback kann dein Trainer ein Video verlinken', 'Trainer können mehrere Sportler betreuen', 'Trainer, die du einlädst, sehen deine Trainings und Wettkämpfe', 'Du bestimmst, wer etwas ändern oder löschen darf']}</Haken>
            </div>
            <Handy bild="feedback" alt="Feedback zum Lenkerhandstand S in ArtCyc: drei Einträge vom Lehrgang, jeweils was auffiel und was beim nächsten Mal zu tun ist" />
          </div>
        </section>

        <section className="lp-regl">
          <div className="lp-wrap lp-raster">
            <div className="lp-text">
              <p className="lp-oben">Reglement</p>
              <h2>Über 2.000 Übungen<br />sind schon drin.</h2>
              <p>Such einfach nach dem Namen oder der Übungsnummer. Vom 1er bis zum 6er ist alles aus dem offiziellen Reglement dabei.</p>
            </div>
            <table className="lp-tafel">
              <thead><tr><th scope="col">Nr.</th><th scope="col">Übung</th><th scope="col">Punkte</th></tr></thead>
              <tbody>
                {REGLEMENT.map(([nr, name, punkte]) => (
                  <tr key={nr}><td>{nr}</td><td>{name}</td><td>{punkte}</td></tr>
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
          </div>
        </section>

        <section className="lp-faq" id="fragen">
          <div className="lp-wrap">
            <h2 className="lp-titel">Häufige Fragen</h2>
            <Fragen />
            <Knoepfe />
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
        <h2>In der App</h2>
        <p>Am schnellsten erreichst du uns direkt in der App. Tippe dafür in den Einstellungen auf „Idee oder Problem melden“.</p>
      </section>
      <section>
        <h2>Häufige Fragen</h2>
        <p>Was ArtCyc kostet, ob es auf Android läuft und wie du deinen Trainer einlädst, steht schon bei den <a href="/faq">häufigen Fragen</a>.</p>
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
      <section><h2>2. Welche Daten wir verarbeiten</h2><p>Konto-Daten (Name, E-Mail) sowie die von dir eingegebenen Trainings-, Wettkampf- und Sportlerdaten. Diese sind nötig, um die App-Funktionen bereitzustellen. Rückmeldungen zur App speichern wir mit App-Version, Gerät sowie Name und E-Mail aus deinem Konto; ohne Anmeldung nur mit der E-Mail, die du freiwillig angibst. Zugestellt werden sie uns per E-Mail über den Versanddienst Resend.</p></section>
      <section><h2>3. Hosting & Speicherung</h2><p>Die App wird über Vercel ausgeliefert; Daten werden bei Supabase (Rechenzentrum EU) gespeichert. Mit diesen Anbietern bestehen Verträge zur Auftragsverarbeitung.</p></section>
      <section><h2>4. KI-Funktionen (KI-Coach und Zusammenfassung von Feedback)</h2><p>Zwei Funktionen der App arbeiten mit einem KI-Dienst, und nur, wenn du es erlaubt hast. Der <b>KI-Coach</b> überträgt mit deiner Frage die Übungen, Trainings samt Notizen, Programme, Wettkämpfe, Ziele und das Feedback des gewählten Sportlers. Dazu gehören Namen: deiner, der des Sportlers und die der Personen, die Feedback gegeben haben. Die <b>automatische Zusammenfassung von Feedback</b> überträgt den Namen der Übung und den Text des Feedbacks dazu, auch Namen, die jemand hineingeschrieben hat. Trägst du einen neuen Verein ein, wird mit deiner Erlaubnis auch dessen Name abgeglichen. Die Übertragung läuft über OpenRouter (OpenRouter, Inc., USA) an Google (Google LLC, USA) oder Anthropic (Anthropic PBC, USA). Die Anfragen werden dort nur zur Beantwortung verarbeitet und nicht dauerhaft bei uns gespeichert. Rechtsgrundlage ist deine Einwilligung (Art. 6 Abs. 1 lit. a DSGVO). Die App fragt danach, bevor du den KI-Coach zum ersten Mal benutzt; zurücknehmen kannst du sie jederzeit in den Einstellungen unter „KI-Funktionen“. Ohne deine Erlaubnis findet keine Übermittlung statt. Das Einlesen von Wertungsbögen als PDF kommt ohne KI aus.</p></section>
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
        <p>© {new Date().getFullYear()} ArtCyc{mitBildern && '. Die Bilder zeigen ArtCyc auf dem iPhone mit Beispieldaten.'}</p>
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
  '/privacy': { zeige: Datenschutz, titel: 'Datenschutz · ArtCyc' },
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
    // Die App sperrt das Vergrößern mit zwei Fingern, auf der Webseite soll es gehen.
    document.querySelector('meta[name="viewport"]')?.setAttribute('content', 'width=device-width, initial-scale=1, viewport-fit=cover');
    // Der Kopf ist immer nachtblau, also auch die Browserleiste darüber.
    for (const m of document.querySelectorAll('meta[name="theme-color"]')) {
      m.removeAttribute('media');
      m.setAttribute('content', '#0E1830');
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

  // Steht der Kopf noch oben im Bild? Danach richtet sich die Farbe von Safaris Leisten (landing.css).
  useEffect(() => {
    const kopf = document.querySelector('.lp-kopf');
    if (!kopf || !window.IntersectionObserver) return undefined;
    const waechter = new IntersectionObserver(([e]) => document.documentElement.classList.toggle('lp-unten', !e.isIntersecting), { rootMargin: '0px 0px -90% 0px' });
    waechter.observe(kopf);
    return () => waechter.disconnect();
  }, []);

  return <div className="lp"><seite.zeige /><Fuss mitBildern={seite.zeige === Start} /></div>;
}
