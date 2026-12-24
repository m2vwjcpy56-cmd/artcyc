// =============================================================
// Rückmeldung abgeben — ohne Konto
// =============================================================
//
// Diese Seite ist die einzige der App, die jemand sieht, der nichts von der
// App weiß: ein Lehrgangsleiter, der den QR-Code am Hallenrand scannt, oder
// ein Heimtrainer, der einen Link per Nachricht bekommen hat. Deshalb:
//
//   * keine Anmeldung, kein Konto, keine Installation
//   * sie zeigt NICHTS von dem, was schon da ist — nicht die alten
//     Rückmeldungen, nicht die Trainings. Nur abgeben.
//   * sie erklärt sich selbst, weil niemand sie vorher erklärt hat
//
// Die Prüfung, ob der Code gilt und ob der Sportler dazugehört, steckt
// vollständig in der Datenbank (20261213_feedback_ohne_konto.sql). Hier
// nichts nachbauen — der Browser ist kein Ort für Berechtigungen.

import { useState, useEffect, useCallback, useRef } from 'react';
import { Trophy, Check, ChevronDown, Search, X, Loader2 } from 'lucide-react';
import { useI18n } from './lib/i18n.jsx';
import { RechtsLinks } from './ui/RechtsLinks.jsx';
import {
  feedbackLinkOpen, feedbackLinkExercises, feedbackLinkSubmit, searchUciExercises,
} from './lib/supabase';

const NAME_KEY = 'artcyc:rueckmelder';

// Die Disziplin steht am Sportler als „1er Kunstrad" / „2er" / „Einer-Kunstrad",
// im Reglement als „1er" / „2er". Ohne diese Übersetzung findet die Suche nichts.
function uciDisziplin(d) {
  const s = String(d || '').toLowerCase();
  if (s.includes('2er') || s.includes('zweier')) return '2er';
  if (s.includes('1er') || s.includes('einer')) return '1er';
  return null;
}

// Der ÖRTLICHE Tag, nicht der UTC-Tag. `toISOString()` rechnet nach UTC um:
// in Mitteleuropa liegt der zwischen 00:00 und 01:00 (Sommerzeit 02:00) noch
// im Vortag. Diese Seite wird am Hallenrand nach dem Training ausgefüllt,
// also genau zu der Zeit — sie hätte dann den gestrigen Tag vorgeschlagen.
// Aufgefallen am 15.12.2026 um 00:21: das Formular schlug den 14.12. vor.
function heuteOertlich() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function RueckmeldungAbgeben({ code, onClose = null }) {
  const { t } = useI18n();

  const [laden, setLaden] = useState(true);
  const [fehler, setFehler] = useState('');         // Textschlüssel
  const [versuch, setVersuch] = useState(0);
  const [info, setInfo] = useState(null);           // { art, titel, athleten }
  const [sportler, setSportler] = useState('');
  const [sportlerOffen, setSportlerOffen] = useState(false);
  const [sportlerSuche, setSportlerSuche] = useState('');
  const [vorschlaege, setVorschlaege] = useState([]);

  const [uebungName, setUebungName] = useState('');
  const [uebungCode, setUebungCode] = useState('');
  const [suche, setSuche] = useState('');
  const [treffer, setTreffer] = useState([]);
  const [wahlOffen, setWahlOffen] = useState(false);

  const [fehlerbild, setFehlerbild] = useState('');
  const [handlung, setHandlung] = useState('');
  const [autor, setAutor] = useState(() => {
    try { return localStorage.getItem(NAME_KEY) || ''; } catch { return ''; }
  });
  const [wo, setWo] = useState('');
  const [datum, setDatum] = useState(() => heuteOertlich());
  // Der Link zur Videoanalyse. In der App gibt es das Feld seit jeher — hier
  // fehlte es, obwohl das Video genau hier entsteht: am Hallenrand, direkt
  // nach der Übung. Ruben am 16.12.2026.
  const [video, setVideo] = useState('');

  const [senden, setSenden] = useState(false);
  const [fertig, setFertig] = useState(false);
  const [sendFehler, setSendFehler] = useState('');

  // --- Link öffnen -------------------------------------------------------
  useEffect(() => {
    let weg = false;
    setLaden(true); setFehler('');
    (async () => {
      const r = await feedbackLinkOpen(code);
      if (weg) return;
      if (r.error) { setFehler(r.error); setLaden(false); return; }
      setInfo(r);
      // Hängt der Link an genau einem Sportler, ist nichts zu wählen.
      if (r.athleten.length === 1) setSportler(r.athleten[0].id);
      setLaden(false);
    })();
    return () => { weg = true; };
  }, [code, versuch]);

  // --- Übungsvorschläge je Sportler --------------------------------------
  useEffect(() => {
    let weg = false;
    if (!sportler) { setVorschlaege([]); return; }
    feedbackLinkExercises(code, sportler).then(v => { if (!weg) setVorschlaege(v); });
    return () => { weg = true; };
  }, [code, sportler]);

  // --- Reglement-Suche (entprellt) ---------------------------------------
  const sucheRef = useRef(null);
  useEffect(() => {
    if (sucheRef.current) clearTimeout(sucheRef.current);
    const q = suche.trim();
    if (q.length < 2) { setTreffer([]); return; }
    // KEIN Rückfall auf '1er': `athletes.discipline` ist bei den meisten
    // Sportlern leer (am 14.12.2026 bei allen 17 mit Rückmeldungen). Mit dem
    // alten `|| '1er'` suchte die Seite also praktisch immer im 1er — wer eine
    // 2er-Übung wie „Lenkerstanddrehung" eingeben wollte, fand nichts und
    // tippte den Namen von Hand. Genau so entstehen die Schreibweisen, die
    // wir loswerden wollen. null heißt: über alle Disziplinen suchen.
    const disziplin = uciDisziplin(info?.athleten?.find(a => a.id === sportler)?.discipline) || null;
    sucheRef.current = setTimeout(async () => {
      setTreffer(await searchUciExercises(code, q, { discipline: disziplin }));
    }, 250);
    return () => { if (sucheRef.current) clearTimeout(sucheRef.current); };
  }, [suche, sportler, info, code]);

  const uebungWaehlen = useCallback((name, c = '') => {
    setUebungName(name); setUebungCode(c);
    setWahlOffen(false); setSuche(''); setTreffer([]);
  }, []);

  const kannSenden = sportler
    && (fehlerbild.trim() || handlung.trim())
    && autor.trim().length >= 2
    && !senden;

  const abschicken = async (e) => {
    e?.preventDefault?.();
    if (!kannSenden) return;
    setSenden(true); setSendFehler('');
    const r = await feedbackLinkSubmit({
      code, athleteId: sportler, author: autor.trim(),
      fehlerbild: fehlerbild.trim(), handlungsanweisung: handlung.trim(),
      uebungCode: uebungCode || null,
      uebungName: uebungCode ? null : (uebungName.trim() || null),
      wo: wo.trim() || null,
      datum,
      video: video.trim() || null,
    });
    setSenden(false);
    if (r.error) { setSendFehler(r.error); return; }
    try { localStorage.setItem(NAME_KEY, autor.trim()); } catch { /* egal */ }
    setFertig(true);
  };

  // Nach dem Absenden: Felder leeren, aber Sportler, Name und Ort stehen
  // lassen — wer auf einem Lehrgang zehn Rückmeldungen abgibt, tippt seinen
  // Namen nicht zehnmal.
  const nochEine = () => {
    setFehlerbild(''); setHandlung(''); setVideo('');
    setUebungName(''); setUebungCode('');
    setFertig(false); setSendFehler('');
  };

  // --- Zustände ----------------------------------------------------------

  if (laden) {
    return (
      <Rahmen>
        <div className="flex items-center justify-center py-16 text-[#8E8E93]">
          <Loader2 className="animate-spin" size={22} />
        </div>
      </Rahmen>
    );
  }

  if (fehler) {
    return (
      <Rahmen>
        <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200
                        dark:border-amber-900/40 text-amber-900 dark:text-amber-300 p-4 text-[14px]">
          <div className="font-semibold">{t(fehler)}</div>
          {fehler === 'fblink.invalidTitle' && <div className="opacity-90 mt-1">{t('fblink.invalidHint')}</div>}
        </div>
        {fehler !== 'fblink.invalidTitle' && (
          <button onClick={() => setVersuch(v => v + 1)}
            className="mt-5 w-full py-3 rounded-2xl bg-[#FF9500] text-white font-semibold text-[15px] active:opacity-80">
            {t('feedback.retry')}
          </button>
        )}
        {onClose && (
          <button onClick={onClose}
            className="mt-5 w-full py-3 rounded-2xl bg-[#E5E5EA] dark:bg-white/10 font-semibold text-[15px] active:opacity-70">
            {t('common.close')}
          </button>
        )}
      </Rahmen>
    );
  }

  if (fertig) {
    const name = info.athleten.find(a => a.id === sportler)?.name || '';
    return (
      <Rahmen>
        <div className="text-center py-6">
          <div className="w-16 h-16 rounded-full bg-[#34C759]/15 flex items-center justify-center mx-auto mb-4">
            <Check className="text-[#34C759]" size={32} strokeWidth={2.4} />
          </div>
          <h2 className="text-[22px] font-bold tracking-[-0.02em]">{t('fblink.thanks')}</h2>
          <p className="text-[#8E8E93] text-[14px] mt-2 leading-snug">
            {t('fblink.thanksHint').replace('{name}', name)}
          </p>
        </div>
        <button onClick={nochEine}
          className="w-full py-3.5 rounded-2xl bg-[#FF9500] text-white font-semibold text-[15px] active:opacity-80">
          {t('fblink.another')}
        </button>
        <p className="text-[12px] text-[#8E8E93] text-center mt-5 leading-snug">
          {t('fblink.accountHint')}
        </p>
      </Rahmen>
    );
  }

  const mehrereSportler = info.art === 'gruppe' && info.athleten.length > 1;
  const sportlerName = info.athleten.find(a => a.id === sportler)?.name || '';

  return (
    <Rahmen titel={info.titel} untertitel={t(info.art === 'gruppe' ? 'fblink.forGroup' : 'fblink.forAthlete')}>
      <form onSubmit={abschicken} className="space-y-4">

        {/* Für wen.
            Bis 16.12.2026 stand hier ein natives <select>. Bei einem Lehrgang
            mit zwölf Namen hat Ruben daraus den richtigen gesucht: „Hier muss
            eine Suchfunktion rein. Ich möchte nicht aus einer ewig langen
            Liste die Sportler aussuchen." Jetzt öffnet der Knopf dasselbe
            Blatt wie die Übungswahl — mit Suchfeld, sobald es sich lohnt. */}
        {mehrereSportler && (
          <Feld label={t('fblink.whom')}>
            <button type="button"
              onClick={() => { setSportlerOffen(true); setSportlerSuche(''); }}
              className="w-full flex items-center gap-2 py-3 text-left active:opacity-60">
              <span className={`flex-1 text-[16px] ${sportlerName ? '' : 'text-[#8E8E93]'}`}>
                {sportlerName || t('fblink.whomPlaceholder')}
              </span>
              <ChevronDown size={16} className="text-[#C7C7CC] shrink-0" />
            </button>
          </Feld>
        )}
        {info.athleten.length === 0 && (
          <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200
                          dark:border-amber-900/40 text-amber-900 dark:text-amber-300 p-3 text-[13px]">
            {t('fblink.noAthletes')}
          </div>
        )}

        {/* Übung */}
        {sportler && (
          <Feld label={t('fblink.exercise')} hinweis={t('fblink.exerciseOptional')}>
            {uebungName ? (
              <div className="flex items-center gap-2 py-2.5">
                <span className="flex-1 text-[16px] leading-snug">
                  {uebungCode && <span className="text-[#8E8E93] font-mono text-[13px] mr-2">{uebungCode}</span>}
                  {uebungName}
                </span>
                <button type="button" onClick={() => uebungWaehlen('')}
                  className="p-1.5 text-[#8E8E93] active:opacity-60" aria-label={t('common.remove')}>
                  <X size={16} />
                </button>
              </div>
            ) : (
              <button type="button" onClick={() => setWahlOffen(true)}
                className="w-full text-left py-3 text-[16px] text-[#8E8E93] active:opacity-60">
                {t('fblink.exercisePick')}
              </button>
            )}
          </Feld>
        )}

        {/* Was stimmt nicht */}
        <Feld label={t('fb.problem')} ton="rot">
          <textarea value={fehlerbild} onChange={e => setFehlerbild(e.target.value)}
            rows={3} placeholder={t('fb.problemPlaceholder')}
            className="w-full bg-transparent py-2 text-[16px] outline-none resize-none placeholder:text-[#C7C7CC]" />
        </Feld>

        {/* Worauf achten */}
        <Feld label={t('fb.advice')} ton="gruen" hinweis={t('fb.oneIsEnough')}>
          <textarea value={handlung} onChange={e => setHandlung(e.target.value)}
            rows={3} placeholder={t('fb.advicePlaceholder')}
            className="w-full bg-transparent py-2 text-[16px] outline-none resize-none placeholder:text-[#C7C7CC]" />
        </Feld>

        {/* Wer, wo, wann */}
        <Feld label={t('fblink.who')} hinweis={t('fblink.whoHint')}>
          <input value={autor} onChange={e => setAutor(e.target.value)}
            placeholder={t('fblink.whoPlaceholder')}
            className="w-full bg-transparent py-3 text-[16px] outline-none placeholder:text-[#C7C7CC]" />
        </Feld>

        <div className="grid grid-cols-2 gap-3">
          <Feld label={t('fb.where')}>
            <input value={wo} onChange={e => setWo(e.target.value)}
              placeholder={t('fblink.wherePlaceholder')}
              className="w-full bg-transparent py-3 text-[15px] outline-none placeholder:text-[#C7C7CC]" />
          </Feld>
          <Feld label={t('fb.when')}>
            <input type="date" value={datum} max={heuteOertlich()}
              onChange={e => setDatum(e.target.value)}
              className="w-full bg-transparent py-3 text-[15px] outline-none" />
          </Feld>
        </div>

        <Feld label={t('fblink.video')} hinweis={t('fblink.videoHint')}>
          <input value={video} onChange={e => setVideo(e.target.value)}
            inputMode="url" type="url" placeholder="https://…"
            className="w-full bg-transparent py-3 text-[16px] outline-none placeholder:text-[#C7C7CC]" />
        </Feld>

        {sendFehler && (
          <div className="rounded-2xl bg-red-50 dark:bg-red-950/30 border border-red-200
                          dark:border-red-900/40 text-red-700 dark:text-red-300 p-3 text-[13px]">
            {t(sendFehler)}
          </div>
        )}

        <button type="submit" disabled={!kannSenden}
          className="w-full py-3.5 rounded-2xl bg-[#FF9500] text-white font-semibold text-[16px]
                     active:opacity-80 disabled:opacity-40 disabled:active:opacity-40
                     flex items-center justify-center gap-2">
          {senden && <Loader2 className="animate-spin" size={18} />}
          {t('fblink.send')}
        </button>

        <p className="text-[12px] text-[#8E8E93] text-center leading-snug pt-1">
          {t('fblink.privacy')}
        </p>
      </form>

      {/* Sportlerwahl */}
      {sportlerOffen && (
        <Sportlerwahl
          t={t}
          athleten={info.athleten}
          gewaehlt={sportler}
          suche={sportlerSuche} setSuche={setSportlerSuche}
          onWahl={id => { setSportler(id); setSportlerOffen(false); setSportlerSuche(''); }}
          onZu={() => { setSportlerOffen(false); setSportlerSuche(''); }}
        />
      )}

      {/* Übungswahl */}
      {wahlOffen && (
        <Uebungswahl
          t={t}
          vorschlaege={vorschlaege}
          suche={suche} setSuche={setSuche}
          treffer={treffer}
          onWahl={uebungWaehlen}
          onZu={() => { setWahlOffen(false); setSuche(''); setTreffer([]); }}
        />
      )}
    </Rahmen>
  );
}

// --- Bausteine -----------------------------------------------------------

function Rahmen({ children, titel = null, untertitel = null }) {
  return (
    <div className="min-h-screen px-5 py-10 flex justify-center">
      <div className="w-full max-w-[460px]">
        <div className="text-center mb-7">
          <div className="w-14 h-14 rounded-[18px] flex items-center justify-center mx-auto mb-3
                          bg-gradient-to-br from-[#FFB340] to-[#FF8A00]
                          shadow-[0_10px_28px_rgba(255,149,0,0.35)]">
            <Trophy className="text-white" size={26} strokeWidth={2.1} />
          </div>
          {titel ? (
            <>
              <h1 className="text-[26px] font-bold tracking-[-0.02em] leading-tight">{titel}</h1>
              {untertitel && <p className="text-[#8E8E93] text-[14px] mt-1.5">{untertitel}</p>}
            </>
          ) : (
            <h1 className="text-[26px] font-bold tracking-[-0.02em]">ArtCyc Coach</h1>
          )}
        </div>
        {children}
        <RechtsLinks />
      </div>
    </div>
  );
}

function Feld({ label, children, hinweis = null, ton = null }) {
  const farbe = ton === 'rot' ? 'text-[#FF3B30]' : ton === 'gruen' ? 'text-[#34C759]' : 'text-[#8E8E93]';
  return (
    <div>
      <div className={`text-[12px] font-semibold uppercase tracking-wide mb-1.5 ${farbe}`}>{label}</div>
      <div className="card-surface rounded-2xl px-4">{children}</div>
      {hinweis && <div className="text-[12px] text-[#8E8E93] mt-1.5 px-1">{hinweis}</div>}
    </div>
  );
}

// Namen vergleichbar machen: ohne Groß/Klein, ohne Akzente. Wer „Ohler"
// tippt, soll „Öhler" finden — und „sandra öh" soll genauso treffen wie
// „öhler sandra". Darum: jedes getippte Wort muss irgendwo im Namen stehen.
function nameNorm(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

function Sportlerwahl({ t, athleten, gewaehlt, suche, setSuche, onWahl, onZu }) {
  const woerter = nameNorm(suche).split(/\s+/).filter(Boolean);
  const liste = woerter.length
    ? athleten.filter(a => { const n = nameNorm(a.name); return woerter.every(w => n.includes(w)); })
    : athleten;
  // Unter sieben Namen findet man schneller mit dem Auge als mit der Tastatur
  // — und auf dem Handy nimmt die eingeblendete Tastatur die halbe Liste weg.
  const mitSuche = athleten.length > 6;

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-5"
      onClick={onZu}>
      <div className="w-full max-w-[460px] max-h-[82vh] rounded-t-3xl sm:rounded-3xl overflow-hidden
                      bg-[#F2F2F7] dark:bg-[#1C1C1E] flex flex-col"
        onClick={e => e.stopPropagation()}>

        <div className="px-5 pt-4 pb-3 flex items-center gap-3">
          <h3 className="flex-1 text-[17px] font-semibold">{t('fblink.whomPick')}</h3>
          <button onClick={onZu} className="p-1.5 text-[#8E8E93] active:opacity-60" aria-label={t('common.close')}>
            <X size={20} />
          </button>
        </div>

        {mitSuche && (
          <div className="px-5 pb-3">
            <div className="card-surface rounded-2xl px-3.5 flex items-center gap-2">
              <Search size={16} className="text-[#C7C7CC] shrink-0" />
              <input value={suche} onChange={e => setSuche(e.target.value)} autoFocus
                placeholder={t('fblink.whomSearch')}
                className="flex-1 bg-transparent py-3 text-[16px] outline-none placeholder:text-[#C7C7CC]" />
              {suche && (
                <button type="button" onClick={() => setSuche('')}
                  className="p-1 text-[#8E8E93] active:opacity-60" aria-label={t('common.remove')}>
                  <X size={15} />
                </button>
              )}
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-5 pb-6">
          {liste.length ? (
            <Liste>
              {liste.map(a => (
                <button type="button" key={a.id} onClick={() => onWahl(a.id)}
                  className="w-full text-left px-4 py-3 active:bg-black/5 dark:active:bg-white/5
                             flex items-center gap-3">
                  <span className="flex-1 text-[16px] leading-snug">{a.name}</span>
                  {a.id === gewaehlt && <Check size={17} className="text-[#FF9500] shrink-0" />}
                </button>
              ))}
            </Liste>
          ) : (
            <div className="text-center text-[14px] text-[#8E8E93] py-8">{t('fblink.whomNoHits')}</div>
          )}
        </div>
      </div>
    </div>
  );
}

function Uebungswahl({ t, vorschlaege, suche, setSuche, treffer, onWahl, onZu }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-5"
      onClick={onZu}>
      <div className="w-full max-w-[460px] max-h-[82vh] rounded-t-3xl sm:rounded-3xl overflow-hidden
                      bg-[#F2F2F7] dark:bg-[#1C1C1E] flex flex-col"
        onClick={e => e.stopPropagation()}>

        <div className="px-5 pt-4 pb-3 flex items-center gap-3">
          <h3 className="flex-1 text-[17px] font-semibold">{t('fblink.exercisePick')}</h3>
          <button onClick={onZu} className="p-1.5 text-[#8E8E93] active:opacity-60" aria-label={t('common.close')}>
            <X size={20} />
          </button>
        </div>

        <div className="px-5 pb-3">
          <div className="card-surface rounded-2xl px-3.5 flex items-center gap-2">
            <Search size={16} className="text-[#C7C7CC] shrink-0" />
            <input value={suche} onChange={e => setSuche(e.target.value)} autoFocus
              placeholder={t('fblink.searchPlaceholder')}
              className="flex-1 bg-transparent py-3 text-[16px] outline-none placeholder:text-[#C7C7CC]" />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 pb-6">
          {/* Reglement-Treffer gehen vor: wer sucht, sucht etwas Bestimmtes. */}
          {suche.trim().length >= 2 ? (
            treffer.length ? (
              <Liste>
                {treffer.map(e => (
                  // Die Disziplin steht dabei, seit über alle gesucht wird:
                  // „Frontlenkerstanddrehung ½-fach" gibt es als 1er UND als
                  // 2er-Übung mit verschiedenen Nummern. Ohne den Zusatz
                  // stünden zwei gleich aussehende Zeilen untereinander.
                  <Zeile key={e.code} onClick={() => onWahl(e.name, e.code)}
                    code={e.code} name={e.name} zusatz={e.discipline || null} />
                ))}
              </Liste>
            ) : (
              <div className="text-center text-[14px] text-[#8E8E93] py-8">
                {t('fblink.noHits')}
                <button onClick={() => onWahl(suche.trim())}
                  className="block mx-auto mt-3 text-[#FF9500] font-semibold text-[15px] active:opacity-60">
                  {t('fblink.useAsTyped').replace('{text}', suche.trim())}
                </button>
              </div>
            )
          ) : vorschlaege.length ? (
            <>
              <div className="text-[12px] font-semibold uppercase tracking-wide text-[#8E8E93] mb-2 px-1">
                {t('fblink.recent')}
              </div>
              <Liste>
                {vorschlaege.map((v, i) => (
                  <Zeile key={`${v.code}-${v.name}-${i}`} onClick={() => onWahl(v.name, v.code || '')}
                    code={v.code} name={v.name} />
                ))}
              </Liste>
            </>
          ) : (
            <div className="text-center text-[14px] text-[#8E8E93] py-8">{t('fblink.searchHint')}</div>
          )}
        </div>
      </div>
    </div>
  );
}

function Liste({ children }) {
  return <div className="card-surface rounded-2xl overflow-hidden divide-y divide-black/5 dark:divide-white/5">{children}</div>;
}

function Zeile({ onClick, code, name, zusatz = null }) {
  return (
    <button type="button" onClick={onClick}
      className="w-full text-left px-4 py-3 active:bg-black/5 dark:active:bg-white/5 flex items-center gap-3">
      <span className="flex-1 text-[15px] leading-snug">
        {code ? <span className="text-[#8E8E93] font-mono text-[12px] mr-2">{code}</span> : null}
        {name}
      </span>
      {zusatz && <span className="text-[12px] text-[#C7C7CC] shrink-0">{zusatz}</span>}
    </button>
  );
}
