// Sprache der Oberfläche: Deutsch oder Englisch.
//
// Der deutsche Text ist der Schlüssel: t("Neu zählen") gibt auf Deutsch sich
// selbst zurück und auf Englisch den Eintrag aus en.js. So bleibt der Code
// lesbar, und ein vergessener Eintrag fällt nur auf Englisch auf (der Test
// „Englisch: kein Text fehlt“ meldet ihn vor dem Build).
import { EN } from "./en.js";

export let lang = "de";
export const locale = () => (lang === "de" ? "de-DE" : "en-GB");
/// Dezimalzeichen der Sprache, für Anzeige und Eingabe.
export const decimalSign = () => (lang === "de" ? "," : ".");

export function setLang(next) {
  lang = next === "en" ? "en" : "de";
}

/// `choice` ist die Einstellung (auto, de, en), `device` die Sprache der App laut
/// iOS. Deutschsprachige bekommen Deutsch, alle anderen Englisch.
export function pickLang(choice, device) {
  if (choice === "de" || choice === "en") return choice;
  return /^de/i.test(device || "") ? "de" : "en";
}

/// Text in der gewählten Sprache. `{name}` wird aus `values` ersetzt.
export function t(text, values) {
  const out = lang === "de" ? text : EN[text] ?? text;
  return values ? out.replace(/\{(\w+)\}/g, (all, k) => (k in values ? values[k] : all)) : out;
}

/// Übersetzt die festen Texte aus index.html: alles mit `data-t`. Der deutsche
/// Text wird beim ersten Mal gemerkt, damit man zurückwechseln kann.
const ATTRS = ["aria-label", "placeholder"];
export function translatePage(root = document) {
  document.documentElement.lang = lang;
  root.querySelectorAll("[data-t]").forEach((el) => {
    // Nur der eigene Text, nicht der von Kindern wie <small>.
    if (!el.i18n) {
      const node = [...el.childNodes].find((n) => n.nodeType === 3 && n.nodeValue.trim());
      el.i18n = { node, text: node && node.nodeValue.trim(), attrs: ATTRS.filter((a) => el.hasAttribute(a)).map((a) => [a, el.getAttribute(a)]) };
    }
    if (el.i18n.node) el.i18n.node.nodeValue = t(el.i18n.text);
    el.i18n.attrs.forEach(([a, v]) => el.setAttribute(a, t(v)));
  });
}
