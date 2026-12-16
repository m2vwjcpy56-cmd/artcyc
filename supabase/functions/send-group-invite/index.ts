// Lädt Leute per E-Mail in eine Gruppe ein.
//
// Warum eine Edge-Function und nicht direkt aus der App: der Resend-Schlüssel
// darf nicht im Browser liegen. Die Function macht sonst nichts Eigenes — die
// Einladungen legt `create_group_invites` an, und zwar MIT dem Token des
// Aufrufers, damit `manages_group()` in der Datenbank greift. Würde sie hier
// mit dem Service-Key arbeiten, wäre `auth.uid()` leer und jeder dürfte in
// jede Gruppe einladen.
//
// Eine Mail je Adresse, nicht eine an alle: jeder braucht seinen eigenen Token,
// und niemand soll sehen, wer sonst noch eingeladen wurde.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { mailNotieren } from "../_shared/mailzaehler.ts";

// Farben wie in der App — und zwar die GANZE Fläche, nicht nur der Grundton.
//
// Die App ist seit dem 10.12.2026 eine einzige dunkle Fläche mit zwei sehr
// weiten Lichtern darauf: warm oben links, blau unten rechts. Genau die
// machen aus „fast schwarz" das Blaue, das Ruben meint. Eine Mail nur in
// #0B0F17 sieht daneben tot aus — Ruben am 15.12.2026: „das muss vom Design
// her angepasster sein, zum Beispiel so blau wie die App".
//
// Werte 1:1 aus src/index.css (--ac-page-d, --ac-card-d, --ac-warm/cool im
// Dunkelzweig). Wer sie dort ändert, muss sie hier nachziehen.
const ACCENT = "#FF9500";   // Orange heisst: hier ist etwas zu tun
const GRUND  = "#0B0F17";   // Seitengrund
const KARTE  = "#161C27";   // die Flaeche darauf
const KANTE  = "rgba(255,255,255,0.07)";
const TEXT   = "#E8EAED";
const MATT   = "#8E949E";
// Mail-Clients, die kein background-image koennen (Outlook), zeigen GRUND.
const LICHT  = "radial-gradient(760px 540px at 0% 0%, rgba(245,140,33,0.16), transparent 68%),"
             + "radial-gradient(900px 640px at 100% 100%, rgba(59,130,246,0.20), transparent 68%)";
const FROM = Deno.env.get("RESEND_FROM") ?? "ArtCyc Coach <no-reply@artcyc.app>";
const SITE = Deno.env.get("SITE_URL") ?? "https://artcyc.app";

const esc = (s: string) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// Wie die Rolle in der Mail benannt wird. „Leitung" statt „Leiter:in", weil
// die Rolle in der Gruppe eine Aufgabe ist und nicht an einer Person hängt —
// ein Lehrgang hat oft mehrere.
function rollenWort(rolle: string) {
  if (rolle === "leiter") return "als Leitung";
  if (rolle === "trainer") return "als Trainer:in";
  return "als Sportler:in";
}

function html(gruppe: string, einlader: string, rolle: string, link: string) {
  const alsWas = rollenWort(rolle);
  // Kein Logo-Block. Oben stand ein 56 Pixel grosser Kasten mit einem
  // Pokal-Emoji darin — Ruben am 15.12.2026: „vor allem das Logo mit dem
  // Pokal stoert mich voll" und „muss ja nichtmal unbedingt das Logo da so
  // fett hin". Jetzt traegt nur noch eine kleine Zeile den Namen.
  const grund = `background-color:${GRUND};background-image:${LICHT}`;
  return `<!DOCTYPE html>
<html lang="de">
<body style="margin:0;padding:0;${grund};font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text',Helvetica,Arial,sans-serif">
  <table cellspacing="0" cellpadding="0" border="0" width="100%" style="${grund};padding:44px 12px">
    <tr><td align="center">
      <table cellspacing="0" cellpadding="0" border="0" width="480" style="max-width:480px;width:100%;background:${KARTE};border-radius:20px;border:1px solid ${KANTE}">
        <tr><td style="padding:26px 28px 24px">
          <div style="color:${MATT};font-size:11px;letter-spacing:1.4px;text-transform:uppercase;font-weight:700">ArtCyc</div>
          <h1 style="margin:16px 0 10px;font-size:21px;line-height:1.3;color:${TEXT};font-weight:700;letter-spacing:-0.2px">Einladung zu „${esc(gruppe)}“</h1>
          <p style="color:${TEXT};font-size:15px;line-height:1.6;margin:0;opacity:0.82">
            ${einlader
              ? esc(einlader) + " lädt dich " + alsWas + " in diese Gruppe ein."
              : "Du wurdest " + alsWas + " in diese Gruppe eingeladen."}
          </p>
          <table cellspacing="0" cellpadding="0" border="0" style="margin:24px 0 0">
            <tr><td style="border-radius:12px;background:${ACCENT}">
              <a href="${esc(link)}" target="_blank" style="display:inline-block;padding:13px 26px;color:#fff;text-decoration:none;font-weight:600;font-size:15px;border-radius:12px">
                Einladung ansehen
              </a>
            </td></tr>
          </table>
          <p style="color:${MATT};font-size:13px;line-height:1.55;margin:22px 0 0">
            Der Link gilt 14 Tage. Dein Konto darf auch auf einer anderen
            Adresse laufen.
          </p>
          <p style="color:${MATT};font-size:12px;line-height:1.5;margin:18px 0 0;padding-top:16px;border-top:1px solid ${KANTE}">
            Du kennst die Gruppe nicht? Dann ignorier die Mail.
          </p>
          <p style="color:${MATT};font-size:11px;line-height:1.5;margin:12px 0 0;word-break:break-all;opacity:0.6">
            ${esc(link)}
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

function plain(gruppe: string, einlader: string, rolle: string, link: string) {
  const alsWas = rollenWort(rolle);
  return [
    `Einladung zu "${gruppe}"`,
    "",
    einlader
      ? `${einlader} lädt dich ${alsWas} in die Gruppe "${gruppe}" ein.`
      : `Du wurdest ${alsWas} in die Gruppe "${gruppe}" eingeladen.`,
    "",
    link,
    "",
    "Der Link gilt 14 Tage. Dein Konto darf auch auf einer anderen Adresse laufen.",
    "",
    "Du kennst die Gruppe nicht? Dann ignorier die Mail.",
  ].join("\n");
}

/// Nimmt diese Domain überhaupt Mail an?
///
/// Ruben hat sich am 15.12.2026 zweimal an `info@artcyc.de` eingeladen und
/// gesucht, wo die Mail bleibt — die Domain gibt es gar nicht. Resend nimmt
/// jede syntaktisch gültige Adresse an und merkt das erst beim Zustellen;
/// die App erfuhr davon nie und meldete „verschickt".
///
/// Geprüft wird nur, ob ein MX- oder wenigstens ein A-Eintrag existiert. Ob
/// das POSTFACH existiert, sagt kein DNS der Welt — dafür braucht es die
/// Rückläufer von Resend. Aber der Tippfehler in der Domain, der häufigste
/// Fall, fällt damit sofort auf.
///
/// ⚠️ Im Zweifel wird DURCHGELASSEN. Kann die Laufzeit gar kein DNS — das
/// ist von Supabase nicht zugesichert —, dürfen nicht plötzlich alle
/// Einladungen scheitern. Nur ein klares „diese Domain gibt es nicht"
/// stoppt; jeder andere Fehler gilt als „weiß ich nicht, schick los".
async function domainNimmtMail(email: string): Promise<boolean> {
  const domain = email.split("@")[1]?.trim().toLowerCase();
  if (!domain) return false;
  if (typeof Deno.resolveDns !== "function") return true;   // kein DNS: durchlassen

  let mxFehlt = false;
  try {
    const mx = await Deno.resolveDns(domain, "MX");
    if (mx.length > 0) return true;
    mxFehlt = true;
  } catch (e) {
    // NotFound heißt: Die Domain hat keinen MX. Alles andere (kein Netz,
    // keine Berechtigung, Zeitüberschreitung) ist KEINE Aussage über sie.
    if (!(e instanceof Deno.errors.NotFound)) return true;
    mxFehlt = true;
  }
  if (!mxFehlt) return true;

  try {
    // Ohne MX gilt der A-Eintrag als Zustellziel (RFC 5321).
    const a = await Deno.resolveDns(domain, "A");
    return a.length > 0;
  } catch (e) {
    return !(e instanceof Deno.errors.NotFound);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) {
    return Response.json({ error: "Nicht angemeldet" }, { status: 401, headers: cors });
  }

  let body: { groupId?: string; emails?: string[]; role?: string; dry?: boolean };
  try { body = await req.json(); }
  catch { return Response.json({ error: "Kein JSON" }, { status: 400, headers: cors }); }

  const groupId = (body.groupId ?? "").trim();
  // „leiter" seit 14.12.2026. Die eigentliche Rechteprüfung steckt in
  // create_group_invites (nur wer die Gruppe leitet, darf überhaupt einladen);
  // hier wird nur auf die drei bekannten Werte eingedampft.
  const rolle = body.role === "leiter" ? "leiter"
    : body.role === "trainer" ? "trainer"
    : "sportler";
  const adressen = (body.emails ?? []).map((e) => String(e).trim()).filter(Boolean);
  if (!groupId || adressen.length === 0) {
    return Response.json({ error: "Gruppe oder Adressen fehlen" }, { status: 400, headers: cors });
  }
  if (adressen.length > 50) {
    return Response.json({ error: "Höchstens 50 Adressen auf einmal" }, { status: 400, headers: cors });
  }

  // MIT dem Token des Aufrufers: die Rechteprüfung steckt in der Datenbank.
  const db = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: auth } } },
  );

  const { data: { user } } = await db.auth.getUser();
  if (!user) return Response.json({ error: "Nicht angemeldet" }, { status: 401, headers: cors });

  const { data: profil } = await db.from("profiles")
    .select("display_name, last_name").eq("id", user.id).maybeSingle();
  const einlader = [profil?.display_name, profil?.last_name].filter(Boolean).join(" ").trim();

  const { data: rows, error } = await db.rpc("create_group_invites", {
    gid: groupId, emails: adressen, invite_role: rolle,
  });
  if (error) return Response.json({ error: error.message }, { status: 403, headers: cors });

  const liste = (rows ?? []) as { out_email: string; out_token: string; out_group: string }[];
  if (liste.length === 0) {
    return Response.json({ sent: 0, skipped: adressen.length, note: "Keine gültige Adresse dabei" }, { headers: cors });
  }

  // Trockenlauf zum Prüfen, ohne jemandem eine Mail zu schicken.
  if (body.dry) {
    return Response.json({ dry: true, would: liste.map((r) => r.out_email) }, { headers: cors });
  }

  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return Response.json({ error: "RESEND_API_KEY fehlt" }, { status: 500, headers: cors });

  const ok: string[] = [];
  const failed: { email: string; reason: string }[] = [];
  // Die Domains EINMAL prüfen, nicht je Adresse neu: Bei einem Lehrgang
  // stehen zwanzig Leute im selben Verein.
  const domainOk = new Map<string, boolean>();
  for (const r of liste) {
    const d = r.out_email.split("@")[1]?.toLowerCase() ?? "";
    if (!domainOk.has(d)) domainOk.set(d, await domainNimmtMail(r.out_email));
  }

  for (const r of liste) {
    const link = `${SITE}/web?einladung=${encodeURIComponent(r.out_token)}`;
    if (!domainOk.get(r.out_email.split("@")[1]?.toLowerCase() ?? "")) {
      failed.push({ email: r.out_email, reason: "unbekannte-domain" });
      continue;
    }
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { "Authorization": `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: FROM,
          to: [r.out_email],
          subject: `Einladung zu „${r.out_group}“ bei ArtCyc`,
          html: html(r.out_group, einlader, rolle, link),
          text: plain(r.out_group, einlader, rolle, link),
        }),
      });
      if (res.ok) {
        ok.push(r.out_email);
        await mailNotieren("group_invite", true);
      } else {
        const grund = (await res.text()).slice(0, 200);
        failed.push({ email: r.out_email, reason: grund });
        await mailNotieren("group_invite", false, grund);
      }
    } catch (e) {
      failed.push({ email: r.out_email, reason: String(e).slice(0, 200) });
      await mailNotieren("group_invite", false, String(e));
    }
  }

  // Die Einladungen stehen auch dann in der Datenbank, wenn die Mail hängen
  // blieb — die Leitung sieht sie in der Liste und kann sie erneut schicken.
  return Response.json({ sent: ok.length, ok, failed }, { headers: cors });
});
