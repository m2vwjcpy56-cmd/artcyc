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

const ACCENT = "#F58C21"; // App-Orange, wie in auth-email-hook
const INK = "#0F172A";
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
  return `<!DOCTYPE html>
<html lang="de">
<body style="margin:0;padding:0;background:#F2F2F7;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text',Helvetica,Arial,sans-serif">
  <table cellspacing="0" cellpadding="0" border="0" width="100%" style="background:#F2F2F7;padding:32px 12px">
    <tr><td align="center">
      <table cellspacing="0" cellpadding="0" border="0" width="520" style="max-width:520px;width:100%;background:#fff;border-radius:24px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.06)">
        <tr><td style="background:linear-gradient(135deg,${INK},#334155);padding:28px 32px;text-align:center">
          <div style="display:inline-block;width:56px;height:56px;border-radius:14px;background:rgba(255,255,255,0.08);line-height:56px;text-align:center;font-size:30px">🏆</div>
          <div style="color:#fff;font-size:22px;font-weight:700;margin-top:10px;letter-spacing:-0.3px">ArtCyc Coach</div>
        </td></tr>
        <tr><td style="padding:28px 32px">
          <h1 style="margin:0 0 12px;font-size:21px;line-height:1.3;color:${INK}">Einladung zu „${esc(gruppe)}“</h1>
          <p style="color:#334155;font-size:15px;line-height:1.6;margin:0">
            ${einlader ? esc(einlader) + " lädt dich" : "Du wurdest"} ${alsWas} in die Gruppe
            <strong>${esc(gruppe)}</strong> eingeladen.
          </p>
          <table cellspacing="0" cellpadding="0" border="0" align="center" style="margin:24px auto 8px">
            <tr><td style="border-radius:14px;background:${ACCENT}" align="center">
              <a href="${esc(link)}" target="_blank" style="display:inline-block;padding:14px 28px;color:#fff;text-decoration:none;font-weight:600;font-size:16px;border-radius:14px">
                Einladung ansehen
              </a>
            </td></tr>
          </table>
          <p style="color:#64748B;font-size:13px;line-height:1.55;margin:16px 0 0">
            Du brauchst kein Konto unter dieser Adresse: wenn du dich schon mit einer
            anderen E-Mail bei ArtCyc angemeldet hast, kannst du die Einladung
            genauso annehmen. Der Link gilt 14 Tage.
          </p>
          <p style="color:#94A3B8;font-size:12px;line-height:1.5;margin:14px 0 0;word-break:break-all">
            Falls der Knopf nicht geht: ${esc(link)}
          </p>
        </td></tr>
        <tr><td style="padding:0 32px 26px">
          <p style="color:#94A3B8;font-size:12px;line-height:1.5;margin:0;border-top:1px solid #E2E8F0;padding-top:14px">
            Du kennst die Gruppe nicht? Dann ignoriere diese Mail — ohne den Link
            passiert nichts.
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
    `${einlader ? einlader + " lädt dich" : "Du wurdest"} ${alsWas} in die Gruppe "${gruppe}" eingeladen.`,
    "",
    link,
    "",
    "Du brauchst kein Konto unter dieser Adresse: wenn du dich schon mit einer",
    "anderen E-Mail bei ArtCyc angemeldet hast, kannst du die Einladung genauso",
    "annehmen. Der Link gilt 14 Tage.",
    "",
    "Du kennst die Gruppe nicht? Dann ignoriere diese Mail.",
  ].join("\n");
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
  for (const r of liste) {
    const link = `${SITE}/web?einladung=${encodeURIComponent(r.out_token)}`;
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
      if (res.ok) ok.push(r.out_email);
      else failed.push({ email: r.out_email, reason: (await res.text()).slice(0, 200) });
    } catch (e) {
      failed.push({ email: r.out_email, reason: String(e).slice(0, 200) });
    }
  }

  // Die Einladungen stehen auch dann in der Datenbank, wenn die Mail hängen
  // blieb — die Leitung sieht sie in der Liste und kann sie erneut schicken.
  return Response.json({ sent: ok.length, ok, failed }, { headers: cors });
});
