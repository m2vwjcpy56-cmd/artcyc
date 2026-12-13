// QR-Code als SVG. Winzig gehalten, weil er nur an zwei Stellen vorkommt:
// beim Rückmelde-Link und (später) überall dort, wo man etwas herzeigen statt
// abtippen will.
//
// `qrcode-generator` statt `qrcode`: letzteres zieht yargs und pngjs mit, also
// ein ganzes CLI, in ein Bundle, das im Browser läuft.
//
// Die native App nimmt dafür CIFilter.qrCodeGenerator — eingebaut, kein Paket.

import { useMemo } from 'react';
import qrcode from 'qrcode-generator';

/**
 * @param text    Inhalt des Codes.
 * @param size    Kantenlänge in Pixeln.
 * @param level   Fehlerkorrektur. 'M' reicht am Hallenrand; 'H' nur, wenn ein
 *                Logo in der Mitte sitzt (tut es hier nicht).
 */
export default function QrCode({ text, size = 240, level = 'M', className = '' }) {
  const svg = useMemo(() => {
    if (!text) return null;
    try {
      const q = qrcode(0, level);        // 0 = Typ automatisch nach Länge
      q.addData(String(text));
      q.make();
      const n = q.getModuleCount();
      const rand = 2;                    // Ruhezone, sonst lesen manche Scanner nicht
      const gesamt = n + rand * 2;
      let pfad = '';
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (q.isDark(r, c)) pfad += `M${c + rand} ${r + rand}h1v1h-1z`;
        }
      }
      return { gesamt, pfad };
    } catch {
      return null;
    }
  }, [text, level]);

  if (!svg) return null;

  return (
    <svg
      width={size} height={size}
      viewBox={`0 0 ${svg.gesamt} ${svg.gesamt}`}
      shapeRendering="crispEdges"
      className={className}
      role="img"
      aria-label={String(text)}
    >
      {/* Der weiße Grund gehört zum Code: auf dunklem Untergrund wird er sonst
          unlesbar, und genau dort steht die App (nur dunkle Fläche). */}
      <rect width={svg.gesamt} height={svg.gesamt} fill="#fff" />
      <path d={svg.pfad} fill="#000" />
    </svg>
  );
}
