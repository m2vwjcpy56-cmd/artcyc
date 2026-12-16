// Lädt eine Trainerin oder einen Trainer per E-Mail zu EINEM Sportler ein.
//
// Der Unterschied zur Gruppen-Einladung ist nicht die Technik, sondern was
// dabei herauskommt:
//
//   Gruppe    → sieht die RÜCKMELDUNGEN der Mitglieder, sonst nichts
//   Trainer   → sieht ALLES zu diesem Sportler: Trainings, Quoten, Ziele,
//               Wettkämpfe, Programme — und darf schreiben
//
// Deshalb geht sie an eine Adresse und gilt für einen Sportler. Ruben am
// 16.12.2026: „dass ich jetzt Dieter auch als Trainer hinzufügen kann. Das
// soll in Zukunft auch per E-Mail-Einladung gehen." Bisher musste der
// Eingeladene sechs Zeichen abtippen.
//
// Den EINLÖSE-Weg gibt es schon: `redeem_athlete_code` kennt coach_invites
// und trägt den Einlösenden in `athlete_coaches` ein. Diese Function baut nur
// die Brücke dorthin.
//
// Warum eine Edge-Function: der Resend-Schlüssel darf nicht im Browser
// liegen. Die Einladung legt `create_coach_invite` an — MIT dem Token des
// Aufrufers, damit `can_manage_athlete()` in der Datenbank greift. Mit dem
// Service-Key wäre `auth.uid()` leer und jeder dürfte jeden verschenken.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { mailNotieren } from "../_shared/mailzaehler.ts";

// Farben wie in der App — und zwar die GANZE Fläche, nicht nur der Grundton.
// Werte 1:1 aus src/index.css (Dunkelzweig). Wer sie dort ändert, zieht hier
// nach. Siehe send-group-invite, dort steht die lange Fassung der Begründung.
const ACCENT = "#FF9500";
const GRUND  = "#0B0F17";
const KARTE  = "#161C27";
const KANTE  = "rgba(255,255,255,0.07)";
const TEXT   = "#E8EAED";
const MATT   = "#8E949E";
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

function html(sportler: string, einlader: string, link: string) {
  const grund = `background-color:${GRUND};background-image:${LICHT}`;
  return `<!DOCTYPE html>
<html lang="de">
<body style="margin:0;padding:0;${grund};font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text',Helvetica,Arial,sans-serif">
  <table cellspacing="0" cellpadding="0" border="0" width="100%" style="${grund};padding:44px 12px">
    <tr><td align="center">
      <table cellspacing="0" cellpadding="0" border="0" width="480" style="max-width:480px;width:100%;background:${KARTE};border-radius:20px;border:1px solid ${KANTE}">
        <tr><td style="padding:26px 28px 24px">
          <div style="color:${MATT};font-size:11px;letter-spacing:1.4px;text-transform:uppercase;font-weight:700">ArtCyc</div>
          <h1 style="margin:16px 0 10px;font-size:21px;line-height:1.3;color:${TEXT};font-weight:700;letter-spacing:-0.2px">Trainer-Zugang für ${esc(sportler)}</h1>
          <p style="color:${TEXT};font-size:15px;line-height:1.6;margin:0;opacity:0.82">
            ${einlader
              ? esc(einlader) + " gibt dir Trainer-Zugang zu " + esc(sportler) + "."
              : "Du bekommst Trainer-Zugang zu " + esc(sportler) + "."}
          </p>
          <p style="color:${TEXT};font-size:15px;line-height:1.6;margin:12px 0 0;opacity:0.82">
            Damit siehst du Trainings, Erfolgsquoten, Ziele und Wettkämpfe —
            und kannst Rückmeldungen schreiben.
          </p>
          <table cellspacing="0" cellpadding="0" border="0" style="margin:24px 0 0">
            <tr><td style="border-radius:12px;background:${ACCENT}">
              <a href="${esc(link)}" target="_blank" style="display:inline-block;padding:13px 26px;color:#fff;text-decoration:none;font-weight:600;font-size:15px;border-radius:12px">
                Zugang annehmen
              </a>
            </td></tr>
          </table>
          <p style="color:${MATT};font-size:13px;line-height:1.55;margin:22px 0 0">
            Der Link gilt 14 Tage. Dein Konto darf auch auf einer anderen
            Adresse laufen.
          </p>
          <p style="color:${MATT};font-size:12px;line-height:1.5;margin:18px 0 0;padding-top:16px;border-top:1px solid ${KANTE}">
            Du kennst ${esc(sportler)} nicht? Dann ignorier die Mail.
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

function plain(sportler: string, einlader: string, link: string) {
  return [
    `Trainer-Zugang für ${sportler}`,
    "",
    einlader
      ? `${einlader} gibt dir Trainer-Zugang zu ${sportler}.`
      : `Du bekommst Trainer-Zugang zu ${sportler}.`,
    "",
    "Damit siehst du Trainings, Erfolgsquoten, Ziele und Wettkämpfe — und kannst Rückmeldungen schreiben.",
    "",
    link,
    "",
    "Der Link gilt 14 Tage. Dein Konto darf auch auf einer anderen Adresse laufen.",
    "",
    `Du kennst ${sportler} nicht? Dann ignorier die Mail.`,
  ].join("\n");
}

/// Nimmt diese Domain überhaupt Mail an? Gleiche Begründung wie in
/// send-group-invite: Resend nimmt jede syntaktisch gültige Adresse an und
/// merkt den Tippfehler erst beim Zustellen — die App erfuhr davon nie.
///
/// ⚠️ Im Zweifel wird DURCHGELASSEN. Nur ein klares „diese Domain gibt es
/// nicht" stoppt; jeder andere Fehler gilt als „weiß ich nicht, schick los".
async function domainNimmtMail(email: string): Promise<boolean> {
  const domain = email.split("@")[1]?.trim().toLowerCase();
  if (!domain) return false;
  if (typeof Deno.resolveDns !== "function") return true;

  let mxFehlt = false;
  try {
    const mx = await Deno.resolveDns(domain, "MX");
    if (mx.length > 0) return true;
    mxFehlt = true;
  } catch (e) {
    if (!(e instanceof Deno.errors.NotFound)) return true;
    mxFehlt = true;
  }
  if (!mxFehlt) return true;

  try {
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

  let body: { athleteId?: string; email?: string; label?: string; dry?: boolean };
  try { body = await req.json(); }
  catch { return Response.json({ error: "Kein JSON" }, { status: 400, headers: cors }); }

  const athleteId = (body.athleteId ?? "").trim();
  const adresse = (body.email ?? "").trim().toLowerCase();
  if (!athleteId || !adresse) {
    return Response.json({ error: "Sportler oder Adresse fehlt" }, { status: 400, headers: cors });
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

  // Den Namen holen, BEVOR die Einladung entsteht: steht er nicht zur
  // Verfügung, darf der Aufrufer den Sportler ohnehin nicht verwalten.
  const { data: sportlerRow } = await db.from("athletes")
    .select("name, last_name").eq("id", athleteId).maybeSingle();
  const sportler = [sportlerRow?.name, sportlerRow?.last_name].filter(Boolean).join(" ").trim();
  if (!sportler) {
    return Response.json({ error: "Sportler nicht gefunden" }, { status: 404, headers: cors });
  }

  const { data: inv, error } = await db.rpc("create_coach_invite", {
    target_athlete_id: athleteId, ziel_email: adresse, label_text: body.label ?? null,
  });
  if (error) return Response.json({ error: error.message }, { status: 403, headers: cors });

  const code = (inv as { claim_code?: string })?.claim_code;
  if (!code) return Response.json({ error: "Kein Code erzeugt" }, { status: 500, headers: cors });

  const link = `${SITE}/web?trainer=${encodeURIComponent(code)}`;

  // Trockenlauf zum Prüfen, ohne jemandem eine Mail zu schicken.
  if (body.dry) {
    return Response.json({ dry: true, would: adresse, link }, { headers: cors });
  }

  if (!(await domainNimmtMail(adresse))) {
    // Die Einladung bleibt stehen — der Code lässt sich von Hand weitergeben.
    return Response.json({ sent: 0, failed: [{ email: adresse, reason: "unbekannte-domain" }], code },
                         { headers: cors });
  }

  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return Response.json({ error: "RESEND_API_KEY fehlt" }, { status: 500, headers: cors });

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Authorization": `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: FROM,
        to: [adresse],
        subject: `Trainer-Zugang für ${sportler} bei ArtCyc`,
        html: html(sportler, einlader, link),
        text: plain(sportler, einlader, link),
      }),
    });
    if (res.ok) {
      await mailNotieren("coach_invite", true);
      return Response.json({ sent: 1, email: adresse }, { headers: cors });
    }
    const grund = (await res.text()).slice(0, 200);
    await mailNotieren("coach_invite", false, grund);
    return Response.json({ sent: 0, failed: [{ email: adresse, reason: grund }], code },
                         { headers: cors });
  } catch (e) {
    await mailNotieren("coach_invite", false, String(e));
    return Response.json({ sent: 0, failed: [{ email: adresse, reason: String(e).slice(0, 200) }], code },
                         { headers: cors });
  }
});
