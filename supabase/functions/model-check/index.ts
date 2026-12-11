// =============================================================
// ArtCyc Coach — täglich prüfen, ob die KI-Modelle noch existieren
// =============================================================
//
// Am 11.12.2026 kündigte OpenRouter `google/gemini-2.5-flash` ab. Vier
// Functions nutzten es als Vorgabe — Zusammenfassung, Chat, Vereinsnamen und
// der Foto-Scan fielen gleichzeitig aus, und zwar **still**: Die App zeigte
// einfach nichts mehr an, niemand bekam einen Fehler zu sehen.
//
// Seitdem schickt jede Anfrage eine Modell-KETTE (siehe `_shared/llm.ts`), der
// Ausfall eines einzelnen Modells fällt dem Nutzer also gar nicht mehr auf.
// Genau deshalb braucht es diese Prüfung: Ohne sie würde der Wegfall erst
// bemerkt, wenn auch das letzte Modell der Kette verschwunden ist — und dann
// steht wieder alles.
//
// Der Katalog ist öffentlich, die Prüfung kostet keinen Modellaufruf.
// Gemeldet wird per Mail an dieselbe Adresse wie die Ablauf-Erinnerung, und
// höchstens alle `REPEAT_DAYS` Tage, damit es keine tägliche Flut gibt.
//
// Aufruf: pg_cron, täglich. Autorisierung über CRON_SECRET wie uci-rules-check.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
// @ts-ignore Deno-Runtime resolution
import { corsHeaders, jsonHeaders } from "../_shared/cors.ts";
// @ts-ignore Deno-Runtime resolution
import { alleModelle, PRIMARY_MODEL } from "../_shared/llm.ts";

// @ts-ignore Deno-Runtime
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
// @ts-ignore Deno-Runtime
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
// @ts-ignore Deno-Runtime
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
// Eigenes Geheimnis, damit der Zeitplan eingerichtet werden kann, ohne das
// gemeinsame CRON_SECRET zu kennen — Supabase gibt gesetzte Secrets nicht mehr
// im Klartext heraus. Faellt auf CRON_SECRET zurueck.
// @ts-ignore Deno-Runtime
const CRON_SECRET = Deno.env.get("MODEL_CHECK_SECRET") ?? Deno.env.get("CRON_SECRET") ?? "";

const ACCENT = "#F58C21";
const FROM = "ArtCyc Coach <no-reply@artcyc.app>";
// @ts-ignore Deno-Runtime
const TO = Deno.env.get("FEEDBACK_EMAIL") ?? "info@artcyc.app";
const REPEAT_DAYS = 3;
const NOTIZ_KEY = "llm-modelle";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// @ts-ignore Deno-Runtime
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });

  // Wie uci-rules-check: der Auslöser muss das Geheimnis kennen. Ein offener
  // Endpunkt, der Mails verschickt, ist eine Einladung.
  const secret = req.headers.get("x-cron-secret") ?? new URL(req.url).searchParams.get("secret") ?? "";
  if (!CRON_SECRET || secret !== CRON_SECRET) {
    return new Response(JSON.stringify({ error: "forbidden" }), { status: 403, headers: jsonHeaders(req) });
  }

  const erwartet = alleModelle();

  // Der Katalog ist öffentlich — kein Schlüssel, keine Kosten.
  let vorhanden: Set<string>;
  try {
    const res = await fetch("https://openrouter.ai/api/v1/models");
    if (!res.ok) {
      return new Response(JSON.stringify({ error: "katalog " + res.status }), { status: 502, headers: jsonHeaders(req) });
    }
    const j = await res.json();
    vorhanden = new Set((j?.data ?? []).map((m: any) => String(m?.id ?? "")));
  } catch {
    // Keine Antwort heißt NICHT „Modell weg". Lieber nichts melden als
    // Fehlalarm bei einer Netzstörung.
    return new Response(JSON.stringify({ error: "katalog nicht erreichbar" }), { status: 502, headers: jsonHeaders(req) });
  }

  const fehlend = erwartet.filter(m => !vorhanden.has(m));
  const ergebnis = {
    geprueft: erwartet.length,
    fehlend,
    primaer: PRIMARY_MODEL,
    primaerFehlt: !vorhanden.has(PRIMARY_MODEL),
  };

  const db0 = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
  if (fehlend.length === 0) {
    // Auch den guten Fall festhalten: sonst sieht man nirgends, ob die Wacht
    // ueberhaupt noch laeuft.
    await db0.from("llm_model_state").upsert(
      { key: NOTIZ_KEY, fehlend: "", gemeldet_am: null, geprueft_am: new Date().toISOString() },
      { onConflict: "key" });
    return new Response(JSON.stringify({ ...ergebnis, gemeldet: false }), { headers: jsonHeaders(req) });
  }

  // Gemeldet wird höchstens alle REPEAT_DAYS Tage — der Zustand ändert sich
  // nicht dadurch, dass man täglich daran erinnert wird.
  const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
  const heute = new Date().toISOString().slice(0, 10);
  const { data: notiz } = await db
    .from("llm_model_state").select("fehlend, gemeldet_am").eq("key", NOTIZ_KEY).maybeSingle();

  const zuletzt = notiz?.gemeldet_am ? String(notiz.gemeldet_am).slice(0, 10) : null;
  const tageSeither = zuletzt
    ? Math.round((Date.parse(heute) - Date.parse(zuletzt)) / 86400000)
    : 999;
  const gleicheLage = notiz?.fehlend === fehlend.join(",");
  if (gleicheLage && tageSeither < REPEAT_DAYS) {
    return new Response(JSON.stringify({ ...ergebnis, gemeldet: false, grund: "schon gemeldet" }),
                        { headers: jsonHeaders(req) });
  }

  const liste = fehlend.map(m => `<li><code>${esc(m)}</code></li>`).join("");
  const html = `<!doctype html><html lang="de"><body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#0F172A">
    <h2 style="color:${ACCENT};margin:0 0 8px">KI-Modell nicht mehr verfügbar</h2>
    <p style="margin:0 0 12px">OpenRouter führt ${fehlend.length === 1 ? "ein Modell" : `${fehlend.length} Modelle`} nicht mehr, ${fehlend.length === 1 ? "das" : "die"} ArtCyc benutzt:</p>
    <ul style="margin:0 0 12px">${liste}</ul>
    <p style="margin:0 0 12px">${ergebnis.primaerFehlt
      ? "<b>Das ist das bevorzugte Modell.</b> Die Anfragen laufen gerade über die Rückfallebene — die App funktioniert, arbeitet aber nicht mit dem, was eingestellt ist."
      : "Es ist eine Rückfallebene, nicht das bevorzugte Modell. Die App läuft normal; die Kette ist nur kürzer geworden."}</p>
    <p style="margin:0 0 12px">Zu tun: In <code>supabase/functions/_shared/llm.ts</code> ersetzen${ergebnis.primaerFehlt ? " und das Secret <code>OPENROUTER_MODEL</code> nachziehen" : ""}. Was es gerade gibt: <a href="https://openrouter.ai/models" style="color:${ACCENT}">openrouter.ai/models</a>.</p>
    <p style="margin:0;color:#64748B;font-size:13px">Geprüft: ${erwartet.map(esc).join(", ")}</p>
  </body></html>`;

  if (RESEND_API_KEY) {
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Authorization": "Bearer " + RESEND_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: FROM, to: [TO],
        subject: `ArtCyc: KI-Modell nicht mehr verfügbar (${fehlend.length})`,
        html,
      }),
    });
  }

  await db.from("llm_model_state").upsert(
    { key: NOTIZ_KEY, fehlend: fehlend.join(","), gemeldet_am: heute,
      geprueft_am: new Date().toISOString() },
    { onConflict: "key" });

  return new Response(JSON.stringify({ ...ergebnis, gemeldet: true }), { headers: jsonHeaders(req) });
});
