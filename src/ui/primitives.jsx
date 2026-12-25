// =============================================================
// ArtCyc Design-System — wiederverwendbare Presentational Components (Phase 2)
// Props-basiert, keine App-Logik. Dark-Mode über bestehende CSS (card-surface,
// ios-seg-active, Token-Overrides). Verwendet von den V2-Screens.
// =============================================================
import { useState, useRef, useLayoutEffect } from 'react';
import { Check, ChevronDown, ChevronRight, X } from 'lucide-react';
import { useI18n } from '../lib/i18n.jsx';
import { STATUS, TONE, kennzahl } from './tokens';

// iOS Segmented Control — vereinheitlicht Zeitraum/Modus/Variante.
// options: [value, label, badge?][]. compact = kleine Pille (z. B. A/B im Hero).
export function SegmentedControl({ value, onChange, options, compact = false }) {
  if (compact) {
    return (
      <div className="flex gap-0.5 bg-[#E5E5EA] rounded-full p-0.5 text-[11px] font-medium">
        {options.map(([val, label]) => (
          <button key={val} onClick={() => onChange(val)}
            className={'px-2.5 py-1 rounded-full transition ' + (value === val ? 'ios-seg-active' : 'text-slate-500 active:opacity-60')}>{label}</button>
        ))}
      </div>
    );
  }
  return (
    <div className="bg-[#E5E5EA] rounded-[13px] p-1 flex gap-1 text-[13px] font-medium">
      {options.map(([val, label, badge]) => (
        <button key={val} onClick={() => onChange(val)}
          className={'flex-1 px-2 py-1.5 rounded-[10px] transition ' + (value === val ? 'ios-seg-active' : 'text-slate-500 active:opacity-60')}>
          {label}{badge != null && <span className="ml-1 opacity-50 tabular-nums">{badge}</span>}
        </button>
      ))}
    </div>
  );
}

/**
 * Schrift, die bei wenig Platz schrumpft, statt abgeschnitten zu werden: von `gross` höchstens bis
 * `klein`. Reicht auch das nicht, verschwindet `opfer` (der Pfeil neben dem Wort), nie das Wort.
 * Gemessen wird der Text selbst: scrollWidth rundet, und schon ein halber Punkt kostet Buchstaben.
 */
function usePasst(gross, klein, text) {
  const el = useRef(null), opfer = useRef(null);
  useLayoutEffect(() => {
    const e = el.current;
    if (!e) return undefined;
    const bereich = document.createRange();
    const zuBreit = () => { bereich.selectNodeContents(e); return bereich.getBoundingClientRect().width > e.getBoundingClientRect().width + 0.01; };
    const schrumpfe = () => {
      let px = gross;
      e.style.fontSize = '';
      while (px > klein && zuBreit()) { px = Math.max(klein, px - 0.5); e.style.fontSize = px + 'px'; }
      return !zuBreit();
    };
    const passe = () => {
      if (opfer.current) opfer.current.style.display = '';
      e.style.textOverflow = 'clip';
      if (!schrumpfe() && opfer.current) { opfer.current.style.display = 'none'; schrumpfe(); }
      e.style.textOverflow = '';
    };
    passe();
    if (typeof ResizeObserver === 'undefined') return undefined;
    let breite = e.parentElement.clientWidth;
    const waechter = new ResizeObserver(() => {
      if (e.parentElement?.clientWidth === breite) return;
      breite = e.parentElement?.clientWidth; passe();
    });
    waechter.observe(e.parentElement);
    return () => waechter.disconnect();
  }, [gross, klein, text]);
  return [el, opfer];
}

/** Pfeil „hier geht es weiter“, in Zeilen und neutralen Kacheln immer derselbe. */
const Pfeil = ({ size = 16 }) => <ChevronRight size={size} strokeWidth={2.6} aria-hidden="true" className="shrink-0 -mr-0.5 text-white/30" />;

/**
 * Raster für Kennzahl-Kacheln: zwei Spalten, ab 700 Breite der Fläche vier (`spalten={3}` in den
 * Statistiken, `spalten={2}` für das Paar Blöcke und Feedback). Kein Blatt hineinlegen, siehe index.css.
 */
export function Raster({ spalten = 4, children }) {
  return (
    <div className="kachel-huelle">
      <div className={'kachel-raster ' + (spalten === 3 ? 'kachel-raster-drei' : spalten === 2 ? 'kachel-raster-zwei' : '')}>{children}</div>
    </div>
  );
}
/** Große Kacheln: untereinander, ab 700 Breite der Fläche in zwei Spalten. */
export function Spalten({ children }) {
  return <div className="kachel-huelle"><div className="kachel-spalten">{children}</div></div>;
}

/** Was eine Kachel als Knopf vorliest: „Bestleistung, 124,32, Süddeutscher Kunstradpokal“. */
const vorlesen = (...teile) => teile.filter(x => typeof x === 'string' && x).join(', ');

/**
 * Die gemeinsame Kennzahl-Kachel (Bauvorlage 1.4). `art` ist die Kennzahl aus `ui/tokens.js`, sie
 * bringt Farbe und Symbol mit.
 *
 * Mit `onClick` ist sie ein Knopf und trägt einen Pfeil, ohne führt sie nirgends hin. Fehlt der Wert,
 * steht „–“ da und die Unterzeile ist leer. `zusatz` steht klein hinter der Zahl („9 von 12“), `ecke`
 * rechts unten (Video, Abweichung zur Sollzeit). Eine Zahl in einer farbigen Kachel ist immer weiß.
 *
 * Ohne `art`: die alte ruhige Kachel in der Übungsansicht.
 */
export function MetricCard({ art, label, value, zusatz, sub, subLines = 1, ecke = null, vorlesetext, onClick }) {
  const wert = value ?? '–';
  const [name, pfeil] = usePasst(13, 10.4, label);
  const [zahl] = usePasst(28, 16.8, wert + (zusatz || ''));
  const subCls = subLines === 2 ? 'line-clamp-2' : 'truncate';
  if (!art) {
    return (
      <div className="card-surface rounded-[20px] p-3 text-center">
        <div className="text-[11px] text-slate-500 font-medium leading-tight">{label}</div>
        <div className="text-[21px] font-bold text-slate-900 tabular-nums mt-1 leading-none">{value}</div>
        {sub != null && <div className={`text-[11px] text-slate-400 mt-1 leading-tight ${subCls}`}>{sub}</div>}
      </div>
    );
  }
  const { kachel, hell, Symbol } = kennzahl(art);
  const Huelle = onClick ? 'button' : 'div';
  return (
    <Huelle {...(onClick ? { type: 'button', onClick, 'aria-label': vorlesetext || vorlesen(label, String(wert) + (zusatz ? ' ' + zusatz : ''), value != null && sub) } : {})}
      className={`${kachel} w-full min-w-0 min-h-[104px] rounded-[20px] pt-[13px] pb-3 pl-3.5 pr-[13px] flex flex-col text-left ${onClick ? 'transition-opacity active:opacity-70' : ''}`}>
      <span className={`flex items-center gap-1.5 w-full ${hell}`}>
        <Symbol size={15} strokeWidth={2.5} aria-hidden="true" className="shrink-0" />
        <span ref={name} className="flex-1 min-w-0 text-[13px] leading-[18px] font-semibold truncate">{label}</span>
        {onClick && <span ref={pfeil} className="shrink-0"><ChevronRight size={14} strokeWidth={3} aria-hidden="true" className="-mr-1 opacity-75" /></span>}
      </span>
      <span className="mt-[5px] flex items-end gap-2 w-full">
        <span className="flex-1 min-w-0">
          <span ref={zahl} className="block text-[28px] leading-[34px] font-bold text-white tabular-nums whitespace-nowrap overflow-hidden">
            {wert}{zusatz && <span className="ml-1.5 text-[0.607em] leading-none font-semibold">{zusatz}</span>}
          </span>
          <span className={`kennkachel-neben block mt-0.5 min-h-[16px] text-[12px] leading-4 tabular-nums ${subCls}`}>{value != null && sub}</span>
        </span>
        {ecke}
      </span>
    </Huelle>
  );
}

/**
 * Breite Kennzahl-Kachel mit der großen Zahl (Endergebnis, Feedback, Zeit eines Blocks).
 * `nebenwerte`: bis zu vier `[Beschriftung, Wert, Farbklasse?]`, gleich breit unter der Trennlinie.
 */
export function BreiteKachel({ art, label, value, sub, rechts = null, nebenwerte = [], onClick }) {
  const wert = value ?? '–';
  const [zahl] = usePasst(54, 32, wert);
  const { kachel, hell, Symbol } = kennzahl(art);
  const Huelle = onClick ? 'button' : 'section';
  return (
    <Huelle {...(onClick ? { type: 'button', onClick } : {})}
      className={`${kachel} block w-full rounded-[20px] pt-[15px] pb-3.5 px-4 text-left ${onClick ? 'transition-opacity active:opacity-70' : ''}`}>
      <span className={`flex items-center gap-1.5 text-[13px] leading-[18px] font-semibold ${hell}`}>
        <Symbol size={15} strokeWidth={2.5} aria-hidden="true" className="shrink-0" />
        <span className="flex-1 min-w-0 truncate">{label}</span>
        {rechts}
        {onClick && <ChevronRight size={14} strokeWidth={3} aria-hidden="true" className="shrink-0 -mr-1 opacity-75" />}
      </span>
      <span ref={zahl} className="block text-[54px] leading-[60px] font-bold text-white tabular-nums whitespace-nowrap overflow-hidden">{wert}</span>
      {sub && <span className="kennkachel-neben block text-[12px] leading-4">{sub}</span>}
      {nebenwerte.length > 0 && (
        <span className="mt-[11px] pt-[11px] border-t border-white/[0.16] flex gap-3">
          {nebenwerte.map(([name, w, farbe]) => (
            <span key={name} className="flex-1 min-w-0">
              <span className={'block text-[19px] leading-6 font-bold tabular-nums truncate ' + (farbe || 'text-white')}>{w}</span>
              <span className="kennkachel-neben block text-[12px] leading-4 truncate">{name}</span>
            </span>
          ))}
        </span>
      )}
    </Huelle>
  );
}

/**
 * Große neutrale Kachel (Bauvorlage 1.5). `art` färbt nur das Symbol im Kopf; ein Kopf ohne Kennzahl
 * nimmt `symbol` und bleibt weiß. `rechts` ist die graue Nebenangabe oder ein `Menue`.
 * Mit `onClick` ist die ganze Kachel ein Knopf. `mitZeile`: Sie endet mit einer Zeile, unten bleibt wenig Luft.
 */
export function GrosseKachel({ art, symbol = null, titel, rechts = null, onClick, mitZeile = false, children }) {
  const { hell, Symbol } = art ? kennzahl(art) : { hell: 'text-white', Symbol: symbol };
  const [name] = usePasst(17, 13, titel);
  const Huelle = onClick ? 'button' : 'section';
  return (
    <Huelle {...(onClick ? { type: 'button', onClick } : {})}
      className={`card-surface block w-full min-w-0 rounded-[20px] pt-3.5 px-4 text-left ${mitZeile ? 'pb-1' : 'pb-3.5'} ${onClick ? 'transition-opacity active:opacity-70' : ''}`}>
      {titel && (
        <span className="flex items-center gap-2 min-h-[22px]">
          {Symbol && <Symbol size={18} strokeWidth={2.4} aria-hidden="true" className={'shrink-0 ' + hell} />}
          <span ref={name} role={onClick ? undefined : 'heading'} aria-level={onClick ? undefined : 2}
            className="flex-1 min-w-0 text-[17px] leading-[22px] font-semibold text-white truncate">{titel}</span>
          {typeof rechts === 'string' ? <span className="shrink-0 text-[13px] text-[#8E8E93] tabular-nums">{rechts}</span> : rechts}
          {onClick && <Pfeil />}
        </span>
      )}
      {children}
    </Huelle>
  );
}

/** Kleine Werte nebeneinander: `[[Zahl, Beschriftung], …]`. */
export function KleineWerte({ werte }) {
  return (
    <span className="flex flex-wrap gap-x-[34px] gap-y-2">
      {werte.map(([zahl, name]) => (
        <span key={name}>
          <span className="block text-[24px] leading-[30px] font-bold text-white tabular-nums">{zahl}</span>
          <span className="block text-[12px] leading-4 text-[#8E8E93]">{name}</span>
        </span>
      ))}
    </span>
  );
}

/**
 * Eine Zeile in einer Kachel oder Liste: 44 hoch, mit zweiter Zeile 58. `wert` rechts halbfett in 17,
 * `zaehler` rechts grau in 15. `umbruch`: Die zweite Zeile bricht um, statt abgeschnitten zu werden. Zeilen gehören in ein Element mit `kachel-zeilen`, das zieht die Linien.
 */
export function Zeile({ vorn = null, name, zweite, wert, wertCls = 'text-[17px] font-semibold text-white', zaehler, onClick, pfeil = !!onClick,
                        rot = false, halbfett = false, umbruch = false, vorlesetext }) {
  const Huelle = onClick ? 'button' : 'div';
  return (
    <Huelle {...(onClick ? { type: 'button', onClick, 'aria-label': vorlesetext } : {})}
      className={`w-full flex items-center gap-3 text-left ${zweite != null ? 'min-h-[58px] py-2' : 'min-h-[44px] py-[11px]'} ${onClick ? 'transition-opacity active:opacity-60' : ''}`}>
      {vorn}
      <span className="flex-1 min-w-0">
        <span className={`block text-[17px] leading-[22px] truncate ${halbfett ? 'font-semibold ' : ''}${rot ? 'text-[#FF3B30]' : 'text-white'}`}>{name}</span>
        {zweite != null && <span className={'block text-[13px] leading-[18px] text-[#8E8E93] tabular-nums ' + (umbruch ? '' : 'truncate')}>{zweite}</span>}
      </span>
      {wert != null && <span className={'shrink-0 tabular-nums ' + wertCls}>{wert}</span>}
      {zaehler != null && <span className="shrink-0 text-[15px] text-[#8E8E93] tabular-nums">{zaehler}</span>}
      {pfeil && <Pfeil />}
    </Huelle>
  );
}

/** Ein Abschnitt einer reinen Listenseite: Überschrift grau, rechts die Anzahl, darunter die Karte mit Zeilen. */
export function ListenAbschnitt({ titel, rechts, children }) {
  return (
    <section>
      {titel && (
        <div className="flex items-baseline justify-between gap-3 px-0.5 pb-2">
          <h2 className="min-w-0 truncate text-[17px] leading-[22px] font-semibold text-[#8E8E93]">{titel}</h2>
          {rechts && <span className="shrink-0 text-[13px] text-[#8E8E93] tabular-nums">{rechts}</span>}
        </div>
      )}
      <div className="card-surface rounded-[20px] px-4 overflow-hidden"><div className="kachel-zeilen">{children}</div></div>
    </section>
  );
}

/**
 * Ein Menü statt einer Reihe Schalter. Darüber liegt ein unsichtbares <select>: am iPhone das gewohnte
 * Rad, am Schreibtisch das Aufklappmenü. `pille` für die Leiste unter dem Kopf (gezeichnet 34 hoch, die
 * Tippfläche 44), sonst schlicht für den Kopf einer Kachel. `gesetzt` färbt einen wirksamen Filter.
 * `optionen`: `[Wert, Text][]`. `nurSymbol`: ohne Text, der Name steht dann in `label`.
 */
export function Menue({ label, wert, onWahl, optionen, symbol: Symbol = null, pille = false, gesetzt = false, nurSymbol = false }) {
  const text = (optionen.find(([w]) => w === wert) || optionen[0] || [])[1];
  return (
    <span className={'relative inline-flex items-center gap-1.5 whitespace-nowrap min-w-0 ' + (pille
      ? `h-[34px] rounded-full text-[15px] font-medium ${nurSymbol ? 'w-10 justify-center' : 'pl-3 pr-2.5'} ${gesetzt ? 'bg-[#F58C21]/[0.22] text-[#FFB067]' : 'bg-white/[0.12] text-white'}`
      : 'text-[15px] text-white')}>
      {Symbol && <Symbol size={nurSymbol ? 16 : 15} strokeWidth={2.3} aria-hidden="true" className="shrink-0" />}
      {!nurSymbol && <span className="min-w-0 truncate">{text}</span>}
      {!nurSymbol && <ChevronDown size={13} strokeWidth={2.6} aria-hidden="true" className="shrink-0 opacity-60" />}
      <select value={wert} onChange={e => onWahl(e.target.value)} aria-label={label}
        className="absolute inset-x-0 -inset-y-[5px] w-full h-[44px] opacity-0 cursor-pointer appearance-none text-[16px]">
        {optionen.map(([w, name]) => <option key={w} value={w}>{name}</option>)}
      </select>
    </span>
  );
}

/**
 * Eine Zeile, die sich nach links wischen lässt und dann „Löschen“ zeigt. Langer Druck und Rechtsklick
 * fragen gleich. Ohne `onLoeschen` ist sie eine gewöhnliche
 * Zeile: So bleibt das Schreibrecht an der Aufrufstelle eine einzige Bedingung.
 */
export function Wischzeile({ onLoeschen, label, children }) {
  const BREIT = 92;
  const [dx, setDx] = useState(0);
  const griff = useRef(null);      // { x, y, von, quer }
  const gewischt = useRef(false);
  if (!onLoeschen) return children;
  const start = (e) => {
    gewischt.current = false;
    griff.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, von: dx, quer: null } : null;
  };
  const zieh = (e) => {
    const g = griff.current;
    if (!g || e.touches.length !== 1) return;
    const x = e.touches[0].clientX - g.x, y = e.touches[0].clientY - g.y;
    if (g.quer == null && Math.max(Math.abs(x), Math.abs(y)) > 10) g.quer = Math.abs(x) > Math.abs(y);
    if (!g.quer) return;
    gewischt.current = true;
    setDx(Math.max(-BREIT, Math.min(0, g.von + x)));
  };
  const los = () => { if (griff.current?.quer) setDx(v => (v < -BREIT / 2 ? -BREIT : 0)); griff.current = null; };
  return (
    <div className="wischzeile relative -mx-4 overflow-hidden" data-no-swipe="true" style={{ touchAction: 'pan-y' }}
      onContextMenu={e => { e.preventDefault(); griff.current = null; setDx(0); onLoeschen(); }}
      onTouchStart={start} onTouchMove={zieh} onTouchEnd={los} onTouchCancel={los}
      // Wer gewischt hat, will nicht öffnen. Und ist „Löschen“ offen, schließt ein Tipp daneben es nur.
      onClickCapture={e => { if ((gewischt.current || dx) && !e.target.closest('[data-loeschen]')) { e.stopPropagation(); e.preventDefault(); if (!gewischt.current) setDx(0); gewischt.current = false; } }}>
      <div className="px-4 transition-transform" style={{ transform: dx ? `translateX(${dx}px)` : undefined, transitionDuration: griff.current ? '0ms' : '180ms' }}>{children}</div>
      {dx < 0 && (
        <button type="button" data-loeschen="" onClick={() => { setDx(0); onLoeschen(); }}
          className="absolute right-0 inset-y-0 bg-[#FF3B30] text-white text-[15px] font-semibold overflow-hidden whitespace-nowrap" style={{ width: -dx }}>{label}</button>
      )}
    </div>
  );
}

/** Haken oder Kreuz im Kreis; ohne Urteil ein leerer Ring. Die Farbe steht nie allein, das Zeichen sagt es auch. */
export function HakenKreuz({ ok, size = 21 }) {
  const Zeichen = ok ? Check : X;
  if (typeof ok !== 'boolean') return <span aria-hidden="true" className="shrink-0 rounded-full border-2 border-white/25" style={{ width: size, height: size }} />;
  return (
    <span aria-hidden="true" className={'shrink-0 rounded-full flex items-center justify-center text-[#0B0F17] ' + (ok ? 'bg-[#30D158]' : 'bg-[#FF453A]')}
      style={{ width: size, height: size }}><Zeichen size={Math.round(size * 0.62)} strokeWidth={3.6} /></span>
  );
}

// Status-Breakdown: items = [{label, value, count, tone}], tone ∈ TONE.
export function StatusBreakdown({ items }) {
  return (
    <div className={'grid gap-3 ' + (items.length === 3 ? 'grid-cols-3' : 'grid-cols-2')}>
      {items.map((it, i) => {
        const tone = TONE[it.tone] || TONE.neutral;
        return (
          <div key={i} className={'rounded-[20px] p-3.5 text-center ' + tone.card}>
            <div className={'text-[12px] font-medium ' + tone.label}>{it.label}</div>
            <div className={'text-[27px] font-bold tabular-nums leading-none mt-1 ' + tone.value}>{it.value}</div>
            {it.count != null && <div className={'text-[11px] tabular-nums mt-0.5 ' + tone.sub}>{it.count}</div>}
          </div>
        );
      })}
    </div>
  );
}

// Leerzustand — identische Logik je Filter.
export function EmptyState({ title, hint }) {
  return (
    <div className="card-surface rounded-[22px] p-8 text-center">
      <div className="text-[15px] text-slate-400">{title}</div>
      {hint && <div className="text-[13px] text-slate-400 mt-1">{hint}</div>}
    </div>
  );
}

// Progressive Disclosure — Toggle-Button für sekundäre Inhalte.
export function DisclosureToggle({ open, onToggle, labelOpen, labelClosed }) {
  return (
    <button onClick={onToggle}
      className="w-full text-[13px] font-medium text-[#007AFF] active:opacity-60 pt-1 flex items-center justify-center gap-1">
      {open ? labelOpen : labelClosed}
      <ChevronRight size={15} strokeWidth={2.4} className={'transition-transform ' + (open ? 'rotate-90' : '')} />
    </button>
  );
}

// Status-Legende = Toggle (Chart-Linien zu-/abschalten). fixed = immer an.
export function StatusLegendToggle({ active, onClick, color, label, fixed = false }) {
  return (
    <button onClick={fixed ? undefined : onClick} disabled={fixed}
      className={'inline-flex items-center gap-1.5 text-[12px] font-medium px-2.5 py-1 rounded-full transition ' +
        (active ? 'bg-slate-100 text-slate-700' : 'bg-slate-100/50 text-slate-400 active:opacity-60')}>
      <span className="w-2.5 h-2.5 rounded-full" style={{ background: color, opacity: active ? 1 : 0.35 }} />
      {label}
    </button>
  );
}

// Trend-Chart — Geklappt grün (primär), Getroffen amber, Gefährlich rot
// (sekundär, zuschaltbar). comp = [{label, success, third, fail, total}].
// Trend-Kurve mit Scrubbing: Finger/Maus über den Chart ziehen rastet auf den
// nächstliegenden Messpunkt ein, zeigt Quote + Datum und gibt eine kurze Vibration —
// dasselbe Verhalten wie der Wettkampf-Verlauf auf dem Dashboard (und nativ).
export function TrendChart({ comp, is3 = false, showHit = false, showDanger = false, labelFor }) {
  const { t } = useI18n();
  const [sel, setSel] = useState(null);
  const lastSel = useRef(null);
  if (!comp || comp.length < 2) {
    return <div className="text-[13px] text-slate-400 py-6 text-center">{t('stats.tooLittleData')}</div>;
  }
  const W = 320, H = 110, P = 8;
  const xs = (i) => P + (i * (W - 2 * P)) / (comp.length - 1);
  const r = (b, key) => b.total > 0 ? (b[key] / b.total) * 100 : 0;
  // Sichtbarer Wertebereich. Fest 0–100 % ließ selbst 16 Punkte Unterschied wie eine
  // gerade Linie aussehen. Jetzt auf die Daten gezoomt — mit Bremsen: mindestens
  // MIN_SPAN Punkte Fensterbreite, damit fast gleiche Werte kein Zickzack werden,
  // und auf Zehner gerundet für lesbare Achsenwerte. Alle SICHTBAREN Kurven zählen
  // mit, sonst läuft eine zugeschaltete Linie aus dem Bild.
  const MIN_SPAN = 30;
  const shown = comp.flatMap(b => [
    r(b, 'success'),
    ...(showHit && is3 ? [r(b, 'third')] : []),
    ...(showDanger ? [r(b, 'fail')] : []),
  ]);
  let lo = Math.min(...shown) - 5, hi = Math.max(...shown) + 5;
  if (hi - lo < MIN_SPAN) { const mid = (Math.min(...shown) + Math.max(...shown)) / 2; lo = mid - MIN_SPAN / 2; hi = mid + MIN_SPAN / 2; }
  lo = Math.max(0, Math.floor(lo / 10) * 10);
  hi = Math.min(100, Math.ceil(hi / 10) * 10);
  if (hi - lo < MIN_SPAN) { if (lo <= 0) hi = Math.min(100, MIN_SPAN); else lo = Math.max(0, hi - MIN_SPAN); }
  const ys = (v) => H - P - ((v - lo) / (hi - lo)) * (H - 2 * P);
  // Fläche nur, wenn die Achse bei 0 beginnt — sonst spiegelte sie eine Größe vor,
  // die sie nicht abbildet.
  const filled = lo === 0;
  const line = (key) => comp.map((b, i) => `${i ? 'L' : 'M'}${xs(i).toFixed(1)},${ys(r(b, key)).toFixed(1)}`).join(' ');
  const area = `${line('success')} L${xs(comp.length - 1).toFixed(1)},${H - P} L${xs(0).toFixed(1)},${H - P} Z`;
  // Fingerposition → nächstliegender Index. Vibration nur beim WECHSEL des Punktes,
  // nicht bei jeder Bewegung — sonst brummt es durchgehend.
  const pick = (ev) => {
    const box = ev.currentTarget.getBoundingClientRect();
    if (!box.width) return;
    const rel = ((ev.clientX - box.left) / box.width) * W;
    let best = 0, bestD = Infinity;
    for (let i = 0; i < comp.length; i++) {
      const d = Math.abs(xs(i) - rel);
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best !== lastSel.current) {
      lastSel.current = best;
      try { navigator.vibrate && navigator.vibrate(8); } catch { /* egal */ }
    }
    setSel(best);
  };
  const clear = () => { setSel(null); lastSel.current = null; };
  const selRate = sel != null ? r(comp[sel], 'success') : null;

  return (
    <div className="relative">
      {/* Achsenwerte als HTML: im gestreckten SVG (preserveAspectRatio="none") würde
          Text horizontal verzerrt. Bei gezoomter Skala sind sie Pflicht — sonst weiß
          niemand, welchen Ausschnitt die Kurve zeigt. */}
      <span className="absolute right-0 top-0 text-[10px] text-slate-400 tabular-nums pointer-events-none">{hi} %</span>
      <span className="absolute right-0 bottom-0 text-[10px] text-slate-400 tabular-nums pointer-events-none">{lo} %</span>
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full touch-none" preserveAspectRatio="none"
      onPointerDown={pick} onPointerMove={(e) => { if (e.buttons || e.pointerType === 'touch') pick(e); }}
      onPointerUp={clear} onPointerLeave={clear}>
      <defs><linearGradient id="ds-trend-grad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={STATUS.success} stopOpacity="0.20" /><stop offset="100%" stopColor={STATUS.success} stopOpacity="0" />
      </linearGradient></defs>
      {80 > lo && 80 < hi && (
        <line x1={P} y1={ys(80)} x2={W - P} y2={ys(80)} stroke="currentColor" strokeOpacity="0.14" strokeDasharray="3 4" className="text-slate-400" />
      )}
      {filled && <path d={area} fill="url(#ds-trend-grad)" />}
      {showHit && is3 && <path d={line('third')} fill="none" stroke={STATUS.hit} strokeWidth="1.8" strokeOpacity="0.9" strokeLinecap="round" strokeLinejoin="round" />}
      {showDanger && <path d={line('fail')} fill="none" stroke={STATUS.danger} strokeWidth="1.8" strokeOpacity="0.9" strokeDasharray="2 3" strokeLinecap="round" strokeLinejoin="round" />}
      <path d={line('success')} fill="none" stroke={STATUS.success} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      {comp.map((b, i) => <circle key={i} cx={xs(i)} cy={ys(r(b, 'success'))} r="2.4" fill={STATUS.success} />)}
      {sel != null && (
        <g>
          <line x1={xs(sel)} y1={P} x2={xs(sel)} y2={H - P} stroke="currentColor" strokeOpacity="0.28"
            strokeWidth="1" className="text-slate-400" />
          <circle cx={xs(sel)} cy={ys(selRate)} r="4.6" fill={STATUS.success} />
          <text x={Math.min(Math.max(xs(sel), 24), W - 24)} y={Math.max(ys(selRate) - 8, 12)}
            textAnchor="middle" fontSize="10" fontWeight="700" fill={STATUS.success}>
            {Math.round(selRate)} %{labelFor ? ' · ' + labelFor(comp[sel]) : ''}
          </text>
        </g>
      )}
    </svg>
    </div>
  );
}

// Hero-KPI — eine dominante Kennzahl. A/B: 'number' (Default) | 'ring'.
// Zahl bleibt in beiden Varianten primär lesbar; Ring tritt semantisch zurück.
export function HeroKPI({
  eyebrow, value, unit = '%', totalLine, delta, deltaUnit = '%', ringCls = 'text-[#34C759]',
  footerLeft, footerRight, variant = 'number', onVariantChange,
}) {
  const { t } = useI18n();
  const v = value || 0;
  const R = 56, C = 2 * Math.PI * R, ringOffset = C * (1 - v / 100);
  const deltaChip = delta == null ? null : (
    <span className={'inline-flex items-center gap-1 text-[12px] font-semibold px-2 py-1 rounded-full tabular-nums ' +
      (delta > 0 ? 'bg-emerald-50 text-emerald-700' : delta < 0 ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-500')}>
      {delta > 0 ? '↑' : delta < 0 ? '↓' : '·'} {delta > 0 ? '+' : delta < 0 ? '−' : ''}{Math.abs(delta)} {deltaUnit} · {t('exercise.vsPrevPeriod')}
    </span>
  );
  const footer = (footerLeft || footerRight) && (
    <div className="mt-3 pt-3 border-t border-slate-100 text-[13px] flex items-center justify-between gap-2">
      <span className="text-slate-500 truncate">{footerLeft}</span>
      <span className="font-medium text-slate-700 tabular-nums shrink-0">{footerRight}</span>
    </div>
  );
  return (
    <div className="card-surface rounded-[26px] p-6">
      <div className="flex items-center justify-between gap-2">
        <div className="text-[12px] font-semibold uppercase tracking-wider text-emerald-600">{eyebrow}</div>
        {onVariantChange && (
          <SegmentedControl compact value={variant} onChange={onVariantChange} options={[['number', t('exercise.showNumber')], ['ring', t('exercise.showRing')]]} />
        )}
      </div>
      {variant === 'ring' ? (
        <div className="flex items-center gap-6 mt-3">
          <div className="relative shrink-0" style={{ width: 128, height: 128 }}>
            <svg viewBox="0 0 128 128" className="w-full h-full -rotate-90">
              <circle cx="64" cy="64" r={R} fill="none" stroke="currentColor" strokeOpacity="0.10" strokeWidth="8" className="text-slate-400" />
              <circle cx="64" cy="64" r={R} fill="none" stroke="currentColor" className={ringCls} strokeOpacity="0.85" strokeWidth="8" strokeLinecap="round"
                strokeDasharray={C} strokeDashoffset={ringOffset} style={{ transition: 'stroke-dashoffset 0.6s ease' }} />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-[42px] leading-none font-bold tracking-tight text-slate-900 tabular-nums">{v}</span>
              <span className="text-[12px] font-semibold text-slate-400">{unit}</span>
            </div>
          </div>
          <div className="min-w-0 flex-1">
            {totalLine && <div className="text-[15px] text-slate-500 tabular-nums">{totalLine}</div>}
            {deltaChip && <div className="mt-2">{deltaChip}</div>}
            {footer}
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-end gap-1 mt-1">
            <span className="text-[72px] leading-[0.82] font-bold tracking-tight text-slate-900 tabular-nums">{v}</span>
            <span className="text-[30px] font-bold text-slate-400 mb-1.5">{unit}</span>
            {deltaChip && <span className="ml-auto mb-2">{deltaChip}</span>}
          </div>
          {totalLine && <div className="mt-1.5 text-[15px] text-slate-500 tabular-nums">{totalLine}</div>}
          {footer}
        </>
      )}
    </div>
  );
}
