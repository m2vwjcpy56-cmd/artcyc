// =============================================================
// ArtCyc Coach — Feedback-Submission-Edge-Function
// =============================================================
//
// Speichert ein Feedback-Eintrag in der `public.feedback`-Tabelle und
// schickt optional eine Mail an die in der FEEDBACK_EMAIL-Env-Var
// gesetzte Adresse (via Resend, falls RESEND_API_KEY gesetzt ist).
//
// Aufruf vom Client:
//   POST /functions/v1/submit-feedback
//   Headers: Authorization: Bearer <user-jwt> — oder der öffentliche
//            App-Schlüssel, dann ohne Anmeldung (seit 23.12.2026)
//   Body: { text, category, source, app_version?, user_agent?, url?,
//           id?, contact_email?, attachments? }
//     id            — UUID vom Client. Kommt dieselbe Meldung zweimal an
//                     (Antwort ging verloren), zählt sie nur einmal.
//     contact_email — nur ohne Anmeldung, freiwillig, ungeprüft.
//     attachments   — nur mit Anmeldung.
//
// Antwort:
//   { ok: true, id: "uuid", mail_sent: boolean, duplicate?: true }
//     mail_sent: false — die Meldung ist gespeichert, die Mail ging (noch)
//     nicht raus. Anhänge stehen nur in der Mail: der Client behält sie dann
//     und schickt dieselbe id später noch einmal, das holt die Mail nach.
//   429 { error: "rate_limited" } — erst weit über jeder echten Nutzung
//
// Mengenbremse: Am Resend-Kontingent (100 Mails/Tag) hängen auch die
// Bestätigungsmails der Registrierung. Über der weichen Grenze wird eine
// Meldung deshalb weiter GESPEICHERT, es geht nur keine Mail mehr raus.
//
// Env-Vars (Supabase Dashboard → Edge Functions → Secrets):
//   FEEDBACK_EMAIL  — Empfänger-Adresse (Default: hardgecodet unten)
//   RESEND_API_KEY  — falls gesetzt, wird Auto-Mail verschickt;
//                     sonst nur DB-Eintrag.
// =============================================================

// @ts-ignore Deno
import { createClient } from "jsr:@supabase/supabase-js@2";

// @ts-ignore Deno-Runtime
const SUPABASE_URL              = Deno.env.get("SUPABASE_URL") ?? "";
// @ts-ignore Deno-Runtime
const SUPABASE_ANON_KEY         = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
// @ts-ignore Deno-Runtime
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
// @ts-ignore Deno-Runtime
const RESEND_API_KEY            = Deno.env.get("RESEND_API_KEY") ?? "";
// @ts-ignore Deno-Runtime
const FEEDBACK_EMAIL            = Deno.env.get("FEEDBACK_EMAIL") ?? "";
// Resend liefert Mails unter dem onboarding@resend.dev-Sender ohne
// Domain-Verification — perfekt für den schnellen Start.
// @ts-ignore Deno-Runtime
const RESEND_FROM               = Deno.env.get("RESEND_FROM") ?? "ArtCyc Coach <onboarding@resend.dev>";

// @ts-ignore Deno-Runtime resolution
import { corsHeaders, jsonHeaders } from "../_shared/cors.ts";
// @ts-ignore Deno-Runtime resolution
import { mailNotieren } from "../_shared/mailzaehler.ts";

const MAX_TEXT = 10000;
// Je Stunde: ab „mail" nur noch speichern, ab „hart" ablehnen. Ohne Anmeldung
// zählen alle zusammen — eine niedrige harte Grenze ließe einen Einzelnen alle
// anderen aussperren.
const GRENZE_KONTO = { mail: 10, hart: 100 };
const GRENZE_ANON  = { mail: 15, hart: 300 };
// Je Tag, getrennt gezählt: sonst nähme eine Flut ohne Anmeldung den
// Angemeldeten die Mails weg.
const MAILS_KONTO_TAG  = 40;
const MAILS_ANON_TAG   = 15;
// Alle Mails zusammen; der Rest bleibt für die Registrierung. Der Rundbrief
// zählt hier NICHT mit, solange send-newsletter `mailNotieren` nicht aufruft.
const MAILS_GESAMT_TAG = 80;

const UUID  = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Bewusst eng: Eine Adresse, die Resend nicht annimmt, kostet die ganze Mail.
// Was hier durchfällt, landet als „Kontakt" im Text.
const EMAIL = /^[\w%+-]+(\.[\w%+-]+)*@([A-Za-z0-9-]+\.)+[A-Za-z]{2,}$/;

/** Rolle aus dem Token, ungeprüft. Dient nur dazu, den öffentlichen
 *  App-Schlüssel zu erkennen — „anon" gibt niemandem mehr Rechte. */
function jwtRolle(t: string): string | null {
  try {
    const p = t.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(p + "=".repeat((4 - p.length % 4) % 4))).role ?? null;
  } catch { return null; }
}

/** Text auf Länge. Ohne NUL und ohne halbes Emoji am Ende — beides nimmt
 *  Postgres nicht an, die ganze Meldung ginge verloren. */
function kurz(v: unknown, n: number): string {
  return String(v ?? "").replace(/\u0000/g, "").slice(0, n).replace(/[\uD800-\uDBFF]$/, "");
}

const CATEGORY_LABELS: Record<string, string> = {
  bug: "🐛 Bug",
  idea: "💡 Idee",
  question: "❓ Frage",
  other: "📝 Sonstiges",
};

type ResendAttachment = { filename: string; content: string; content_type?: string };

async function sendMail({ from, to, subject, html, text, attachments, replyTo, schluessel }: {
  from: string; to: string; subject: string; html: string; text: string;
  attachments?: ResendAttachment[]; replyTo?: string | null; schluessel: string;
}) {
  const body: Record<string, unknown> = { from, to, subject, html, text };
  if (replyTo) body.reply_to = replyTo;
  if (attachments && attachments.length) body.attachments = attachments;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": "Bearer " + RESEND_API_KEY,
      // Derselbe Schlüssel innerhalb von 24 Stunden: Resend schickt nicht noch einmal.
      "Idempotency-Key": schluessel,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Resend ${res.status}: ${errText}`);
  }
  return await res.json();
}

// Validiert/Normalisiert Anhänge aus dem Request. Filter raus was zu groß
// ist (Resend-Limit liegt bei ~40 MB inkl. HTML — wir gehen auf 25 MB
// summe und 10 MB pro File, damit der Insert nicht failt). Akzeptiert
// pro Eintrag { name, type, content_base64 }.
//
// Hardening:
//   • Extension-Whitelist (kein .exe, .html, .js, .svg, ...)
//   • Filename auf [A-Za-z0-9._-] reduziert (verhindert Pfad-Traversal
//     und exotische Unicode-Tricks in Mail-Clients)
//   • content_type wird aus fester Map basierend auf Extension gesetzt —
//     User-eingegebener MIME-Type wird verworfen (verhindert dass
//     `image.png` als text/html geliefert wird)
const MAX_PER_FILE_MB  = 10;
const MAX_TOTAL_MB     = 25;
const EXT_MIME: Record<string, string> = {
  png:  "image/png",
  jpg:  "image/jpeg",
  jpeg: "image/jpeg",
  gif:  "image/gif",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
  pdf:  "application/pdf",
  txt:  "text/plain",
  log:  "text/plain",
  csv:  "text/csv",
  json: "application/json",
};
function sanitizeFilename(raw: string): { name: string; ext: string } {
  const base = raw.replace(/^.*[\\\/]/, "").slice(0, 200); // letztes Segment
  // Nur ASCII-Whitelist erlauben; alles andere zu '_'
  const cleaned = base.replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^\.+/, "_") || "attachment";
  const m = cleaned.match(/\.([A-Za-z0-9]+)$/);
  const ext = m ? m[1].toLowerCase() : "";
  return { name: cleaned, ext };
}
function normalizeAttachments(raw: unknown): { atts: ResendAttachment[]; warning: string | null } {
  if (!Array.isArray(raw) || raw.length === 0) return { atts: [], warning: null };
  const out: ResendAttachment[] = [];
  let totalBytes = 0;
  let skipped = 0;
  const reasons: string[] = [];
  for (const a of raw) {
    if (!a || typeof a !== "object") { skipped++; continue; }
    const rawName = String((a as any).name || "attachment");
    const content = String((a as any).content_base64 || "");
    if (!content) { skipped++; reasons.push("empty"); continue; }

    const { name: filename, ext } = sanitizeFilename(rawName);
    const mime = EXT_MIME[ext];
    if (!mime) { skipped++; reasons.push(`disallowed type: .${ext || "(none)"}`); continue; }

    // Base64-Plausibilität: nur A-Z, a-z, 0-9, +, /, = erlaubt
    if (!/^[A-Za-z0-9+/=\r\n]+$/.test(content)) { skipped++; reasons.push("invalid base64"); continue; }
    const approxBytes = Math.floor(content.replace(/[\r\n=]/g, "").length * 0.75);
    if (approxBytes > MAX_PER_FILE_MB * 1024 * 1024) { skipped++; reasons.push("file too large"); continue; }
    if (totalBytes + approxBytes > MAX_TOTAL_MB * 1024 * 1024) { skipped++; reasons.push("total size exceeded"); continue; }

    totalBytes += approxBytes;
    out.push({ filename, content, content_type: mime });
  }
  const warning = skipped > 0
    ? `${skipped} Anhang/Anhänge übersprungen (${[...new Set(reasons)].join(", ")})`
    : null;
  return { atts: out, warning };
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// @ts-ignore Deno-Runtime
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(req) });
  }
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: corsHeaders(req) });
  }
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY) {
    return new Response(JSON.stringify({ error: "Supabase-Env-Vars fehlen" }), {
      status: 500, headers: jsonHeaders(req),
    });
  }

  // Auth — wir lesen den Bearer-Token aus, prüfen die User-Identität.
  const authHeader = req.headers.get("Authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    return new Response(JSON.stringify({ error: "Nicht angemeldet" }), {
      status: 401, headers: jsonHeaders(req),
    });
  }

  const antwort = (inhalt: unknown, status = 200) =>
    new Response(JSON.stringify(inhalt), { status, headers: jsonHeaders(req) });

  // Der öffentliche App-Schlüssel heißt: niemand angemeldet. Ein abgelaufenes
  // Nutzer-Token bleibt dagegen unten ein 401 und wird NICHT still anonym —
  // sonst ginge verloren, von wem die Meldung kam.
  const istAnon = token === SUPABASE_ANON_KEY || jwtRolle(token) === "anon";
  const maxBytes = istAnon ? 64 * 1024 : 36 * 1024 * 1024;
  if (Number(req.headers.get("content-length") ?? 0) > maxBytes) return antwort({ error: "too_large" }, 413);

  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  // Mit Anmeldung speichert der Nutzer selbst, damit RLS greift.
  let db = admin;
  let userId: string | null = null;
  let email: string | null = null;
  let name: string | null = null;
  if (!istAnon) {
    const supaUser = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: "Bearer " + token } },
    });
    const { data: userData, error: userErr } = await supaUser.auth.getUser();
    if (userErr || !userData?.user) return antwort({ error: "User nicht erkannt" }, 401);
    db = supaUser;
    userId = userData.user.id;
    email = userData.user.email ?? null;
    const { data: profile } = await supaUser
      .from("profiles")
      .select("display_name, last_name")
      .eq("id", userId)
      .maybeSingle();
    name = [profile?.display_name, profile?.last_name].filter(Boolean).join(" ") || null;
  }

  const roh = await req.text().catch(() => "");
  if (roh.length > maxBytes) return antwort({ error: "too_large" }, 413);
  let body: any = {};
  try { body = JSON.parse(roh) ?? {}; } catch { /* leeres body */ }

  // Honigtopf: das Feld ist im Formular unsichtbar, nur Automaten füllen es.
  if (body.website) return antwort({ ok: true, id: null, mail_sent: false });

  let text = String(body.text || "").trim();
  if (!text) return antwort({ error: "Text fehlt" }, 400);
  // Kürzen statt ablehnen, damit nichts verloren geht.
  text = kurz(text, MAX_TEXT) + (text.length > MAX_TEXT ? "\n[gekürzt]" : "");

  if (istAnon) {
    const kontakt = kurz(body.contact_email, 200).trim();
    if (EMAIL.test(kontakt)) email = kontakt;
    else if (kontakt) text += `\n\n[Kontakt: ${kontakt}]`;   // vertippt, aber vielleicht noch lesbar
  }
  const category = ["bug", "idea", "question", "other"].includes(body.category)
    ? body.category : "other";
  const source = ["user", "ai"].includes(body.source) ? body.source : "user";
  const appVersion = kurz(body.app_version, 50);
  const userAgent  = kurz(body.user_agent, 300);
  const url        = kurz(body.url, 300);

  // Anhänge — werden NICHT in der DB persistiert (zu groß für JSONB-Spalten),
  // aber an die Resend-Mail angehängt. Falls die Mail wegen Größe failt,
  // bleibt das Feedback selbst trotzdem in der DB. Ohne Anmeldung keine:
  // fremde Dateien im Postfach wären der einfachste Missbrauch.
  const { atts: attachments, warning: attWarning } = istAnon
    ? { atts: [], warning: Array.isArray(body.attachments) && body.attachments.length ? "Anhänge nur mit Anmeldung" : null }
    : normalizeAttachments(body.attachments);

  // Schon da? VOR der Mengenbremse, sonst scheitert ausgerechnet die
  // Wiederholung einer längst gespeicherten Meldung.
  let id: string = UUID.test(String(body.id)) ? String(body.id).toLowerCase() : crypto.randomUUID();
  const { data: vorhanden } = await admin.from("feedback").select("user_id").eq("id", id).maybeSingle();
  const schonDa = !!vorhanden && vorhanden.user_id === userId;
  if (vorhanden && !schonDa) id = crypto.randomUUID();
  if (schonDa) {
    // Ist auch die Mail raus? Wenn nicht (Grenze, Mail-Fehler, Abbruch
    // dazwischen), geht es unten weiter und sie wird nachgeholt.
    const { count: raus } = await admin.from("mail_log").select("id", { count: "exact", head: true })
      .eq("erfolg", true).eq("fehler", id);
    if (raus) return antwort({ ok: true, id, duplicate: true, mail_sent: true });
  }

  const seit = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const inStunde = async (): Promise<number> => {
    const letzte = admin.from("feedback").select("id", { count: "exact", head: true }).gte("created_at", seit);
    const { count } = await (userId ? letzte.eq("user_id", userId) : letzte.is("user_id", null));
    return count ?? 0;
  };
  const grenze = istAnon ? GRENZE_ANON : GRENZE_KONTO;

  if (!schonDa) {
    if (await inStunde() >= grenze.hart) return antwort({ error: "rate_limited" }, 429);
    const { error: insertErr } = await db.from("feedback").insert({
      id,
      user_id: userId,
      user_email: email,
      display_name: name,
      text,
      category,
      source,
      app_version: appVersion,
      user_agent: userAgent,
      url,
    });
    // Zweimal gleichzeitig: um die Mail kümmert sich die andere Anfrage. Ob sie
    // rausging, weiß hier niemand — also nicht behaupten.
    if (insertErr?.code === "23505") return antwort({ ok: true, id, duplicate: true, mail_sent: false });
    if (insertErr) return antwort({ error: "DB-Insert fehlgeschlagen: " + insertErr.message }, 500);
  }

  // Darf noch eine Mail raus? Gespeichert ist die Meldung in jedem Fall. Gezählt
  // wird NACH dem Speichern: viele Anfragen zugleich sehen sich so gegenseitig.
  const art = istAnon ? "feedback_anon" : "feedback";
  let bremse: string | null = await inStunde() > grenze.mail ? "stundenlimit" : null;
  if (!bremse) {
    const heute = new Date().toISOString().slice(0, 10);
    const mails = () => admin.from("mail_log").select("id", { count: "exact", head: true })
      .eq("erfolg", true).gte("gesendet_am", heute);
    const [{ count: alle }, { count: eigene }] = await Promise.all([mails(), mails().eq("art", art)]);
    if ((eigene ?? 0) >= (istAnon ? MAILS_ANON_TAG : MAILS_KONTO_TAG) || (alle ?? 0) >= MAILS_GESAMT_TAG) bremse = "tageslimit";
  }

  // Mail verschicken (nur wenn Resend-Key + Empfänger gesetzt sind)
  let mailSent = false;
  let mailError: string | null = null;
  const absender = istAnon
    ? `${email || "ohne Adresse"} (ohne Anmeldung, Adresse nicht geprüft)`
    : `${name || ""} <${email || ""}>`;
  if (bremse) {
    mailError = bremse;
  } else if (!FEEDBACK_EMAIL) {
    mailError = "FEEDBACK_EMAIL env-var not set";
  } else if (RESEND_API_KEY) {
    const subject = `ArtCyc Coach Feedback — ${CATEGORY_LABELS[category] || category} (${userAgent.startsWith("ArtCyc-iOS") ? "iPhone" : "Web"})`;
    const safeText = escapeHtml(text);
    const attachList = attachments.length
      ? `<p style="margin:0 0 6px"><strong>Anhänge:</strong> ${attachments.length} · ${escapeHtml(attachments.map(a => a.filename).join(", "))}</p>`
      : "";
    const html = `
      <div style="font-family:-apple-system,BlinkMacSystemFont,'SF Pro Display',system-ui,sans-serif;font-size:15px;line-height:1.5;color:#0f172a">
        <h2 style="margin:0 0 12px;font-size:18px">Neues Feedback in ArtCyc Coach</h2>
        <p style="margin:0 0 6px"><strong>Kategorie:</strong> ${CATEGORY_LABELS[category] || category}</p>
        <p style="margin:0 0 6px"><strong>Quelle:</strong> ${source === "ai" ? "KI-Coach" : "User"}</p>
        <p style="margin:0 0 6px"><strong>User:</strong> ${escapeHtml(absender)}</p>
        ${attachList}
        <hr style="border:0;border-top:1px solid #e2e8f0;margin:14px 0" />
        <div style="white-space:pre-wrap">${safeText}</div>
        <hr style="border:0;border-top:1px solid #e2e8f0;margin:14px 0" />
        <p style="color:#64748b;font-size:12px;margin:0">
          App: ${escapeHtml(appVersion || "?")} · UA: ${escapeHtml(userAgent || "?")}<br/>
          Feedback-ID: ${id}<br/>
          ${url ? `URL: ${escapeHtml(url)}` : ""}
        </p>
      </div>
    `;
    const plain = [
      `Neues Feedback in ArtCyc Coach`,
      `Kategorie: ${CATEGORY_LABELS[category] || category}`,
      `Quelle: ${source === "ai" ? "KI-Coach" : "User"}`,
      `User: ${absender}`,
      ``,
      text,
      ``,
      `--`,
      `App: ${appVersion || "?"}`,
      `Feedback-ID: ${id}`,
    ].join("\n");
    const mail = {
      from: RESEND_FROM, to: FEEDBACK_EMAIL, subject, html, text: plain, attachments,
      schluessel: `feedback/${id}`,
    };
    try {
      await sendMail({ ...mail, replyTo: email }).catch((e: Error) => {
        // Vielleicht gefällt Resend nur die Antwort-Adresse nicht. Dann ohne sie,
        // sie steht auch im Text.
        if (!email || !/^Resend 4(00|22):/.test(e.message)) throw e;
        return sendMail({ ...mail, schluessel: mail.schluessel + "/ohne-antwort" });
      });
      mailSent = true;
    } catch (e) {
      mailError = (e as Error).message;
    }
    // Bei Erfolg steht im Feld `fehler` die Kennung der Meldung: daran erkennt
    // eine Wiederholung oben, dass die Mail schon raus ist.
    await mailNotieren(art, mailSent, mailSent ? id : mailError);
  }

  return antwort({
    ok: true,
    id,
    mail_sent: mailSent,
    mail_error: mailError,
    attachment_warning: attWarning,
    attachment_count: mailSent ? attachments.length : 0,
  });
});
