// =============================================================
// Aushang für die Halle — eine A4-Seite mit dem QR-Code
// =============================================================
//
// Das Blatt hängt am Hallenrand, nicht auf einem Bildschirm. Deshalb
// gelten andere Regeln als überall sonst in der App:
//
//   * Weiß, nicht dunkel. Eine dunkle Fläche frisst eine Tonerpatrone
//     je Blatt und macht den Code schlechter lesbar.
//   * Der QR ist 95 mm breit. Aus drei, vier Metern Abstand — so weit
//     steht man weg — reicht alles darunter nicht mehr.
//   * Drei Wörter statt drei Sätze. Wer davorsteht, weiß schon, worum
//     es geht; er sucht nur, wo er draufdrücken muss.
//
// Gedruckt wird über `window.print()` und die `.print-sheet`-Regeln in
// index.css — dasselbe Gerüst wie beim Wertungsbogen. Am Bildschirm wird
// das Blatt nur verkleinert gezeigt, im Druck trifft es A4 genau.

import QrCode from './QrCode.jsx';

/**
 * @param url     Was im Code steckt (der Rückmelde-Link).
 * @param titel   Name der Gruppe — steht groß über dem Code.
 * @param t       Übersetzer.
 */
export default function Aushang({ url, titel, t }) {
  return (
    <div className="ah-page">
      <div className="ah-marke">
        <span className="ah-logo" aria-hidden="true">
          {/* Pokal wie im App-Symbol, als Pfad: eine Schriftart kann im
              Druckdialog fehlen, ein Pfad nie. */}
          <svg viewBox="0 0 24 24" width="100%" height="100%" fill="none"
               stroke="#fff" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z" />
            <path d="M17 5h2.5a2.5 2.5 0 0 1 0 5H17M7 5H4.5a2.5 2.5 0 0 0 0 5H7" />
          </svg>
        </span>
        <span className="ah-wort">ArtCyc</span>
      </div>

      <h1 className="ah-titel">{titel}</h1>
      <p className="ah-zweck">{t('fblink.posterTitle')}</p>

      <div className="ah-qr">
        <QrCode text={url} size={360} level="M" />
      </div>

      <p className="ah-schritte">{t('fblink.posterSteps')}</p>
      <p className="ah-ohne">{t('fblink.posterNoAccount')}</p>

      {/* Zum Abtippen, wenn die Kamera streikt. Klein: wer tippen muss,
          hält das Blatt ohnehin in der Hand. */}
      <p className="ah-url">{url.replace(/^https?:\/\//, '')}</p>
    </div>
  );
}
