// =============================================================
// Welche Modelle die App benutzt — an EINER Stelle.
// =============================================================
//
// Am 11.12.2026 kündigte OpenRouter `google/gemini-2.5-flash` ab. Das Modell
// stand als Vorgabe in vier Functions, also fielen Zusammenfassung, Chat,
// Vereinsnamen UND der Foto-Scan gleichzeitig aus — still, die App zeigte
// einfach nichts mehr an. Ruben: „das darf nicht wieder passieren, das muss
// automatisch erkannt werden."
//
// Zwei Ebenen, und sie sind verschieden:
//
// 1. WEITERLAUFEN. Jede Anfrage schickt nicht ein Modell, sondern eine KETTE
//    (`models`). OpenRouter nimmt das erste, das antwortet — fällt eines weg,
//    merkt der Nutzer nichts. Die Kette führt bewusst über ZWEI Anbieter:
//    wenn Google ein Modell einstellt, ist Anthropic davon nicht betroffen.
//
// 2. ERFAHREN, DASS ETWAS WEG IST. Das macht `model-check` täglich: Es fragt
//    den öffentlichen Modell-Katalog von OpenRouter ab und meldet per Mail,
//    sobald eines aus dieser Datei dort nicht mehr steht. Ebene 1 verdeckt den
//    Ausfall ja — ohne Ebene 2 fiele er erst auf, wenn auch das letzte Modell
//    der Kette weg ist.
//
// Neues Modell eintragen? Nur hier. `model-check` liest dieselbe Liste.

/// Das bevorzugte Modell. Über das Secret `OPENROUTER_MODEL` ohne Deploy
/// austauschbar — der Wert hier ist nur die Rückfallebene.
export const PRIMARY_MODEL =
  // @ts-ignore Deno-Runtime
  Deno.env.get("OPENROUTER_MODEL") ?? "google/gemini-3.5-flash";

/// Was danach drankommt. Anderer Anbieter zuerst: Ein abgekündigtes
/// Google-Modell sagt nichts über ein Anthropic-Modell aus, ein zweites
/// Gemini schon.
export const FALLBACK_MODELS = [
  "anthropic/claude-haiku-5.5",
  "google/gemini-3.1-flash-lite",
];

/// Die vollständige Kette, ohne Doppelte — so wie sie an OpenRouter geht.
export function modelChain(primary: string = PRIMARY_MODEL): string[] {
  const alle = [primary, ...FALLBACK_MODELS];
  return [...new Set(alle.filter(Boolean))];
}

/// Alle Modelle, die irgendwo in der App vorkommen — für `model-check`.
/// Die Vision-Modelle stehen getrennt, weil `scan-wertungsbogen` sie über
/// eigene Secrets überschreiben kann.
export function alleModelle(): string[] {
  // @ts-ignore Deno-Runtime
  const vision = Deno.env.get("OPENROUTER_VISION_MODEL") ?? "";
  // @ts-ignore Deno-Runtime
  const visionTabelle = Deno.env.get("OPENROUTER_VISION_TABLE_MODEL") ?? "";
  return [...new Set([...modelChain(), vision, visionTabelle].filter(Boolean))];
}
