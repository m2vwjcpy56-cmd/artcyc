import { useI18n } from '../lib/i18n.jsx';

/** Datenschutz und Impressum. Die Seiten selbst gibt es nur auf Deutsch. Eigener Tab: wer
 *  gerade etwas tippt, verliert es sonst. */
export const RECHTS_SEITEN = [['legal.privacy', '/datenschutz'], ['legal.imprint', '/impressum']];

export function RechtsLinks() {
  const { t } = useI18n();
  return (
    <nav className="flex items-center justify-center gap-x-5 mt-6 text-[12px]">
      {RECHTS_SEITEN.map(([key, href]) => (
        <a key={href} href={href} target="_blank" rel="noopener"
          className="py-2 text-[#8E8E93] underline underline-offset-2 active:opacity-60">{t(key)}</a>
      ))}
    </nav>
  );
}
