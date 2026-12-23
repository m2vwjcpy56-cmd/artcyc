// Verschickt einen Rundbrief — an genau die Adressen, die im Aufruf stehen.
//
// ⚠️ DIESE FUNCTION LIEST KEINE EMPFÄNGERLISTE AUS DER DATENBANK, und sie
// darf nie eine bekommen. Ruben am 14.12.2026: „Die E-Mails sollen nicht
// automatisch an die Sportler rausgehen, das ist wichtig." Wer sie aufruft,
// nennt jede Adresse einzeln — so kann kein Lauf versehentlich an alle gehen.
//
// Der Inhalt ist eine Seite unter artcyc.app/neu/…, dieselbe, die man im
// Browser sieht (siehe public/neu/bloecke.html). Eine Datei, zwei Wege hin —
// so hat Ruben es am 21.12.2026 bestellt.
//
// Geschützt wie expiry-reminder: ein geteiltes Geheimnis im Kopf. Das JWT in
// `Authorization` darf der öffentliche anon-Key sein; was zählt, ist
// `x-newsletter-secret`.

const FROM = "ArtCyc Coach <no-reply@artcyc.app>";
const REPLY_TO = "info@artcyc.app";

/** Mehr als das geht nicht in einem Aufruf — ein Tippfehler soll keine
 *  Massensendung auslösen. */
const MAX_EMPFAENGER = 50;

/** Nur Seiten von der eigenen Domain, und nur unterhalb von /neu/. */
const ERLAUBT = /^https:\/\/artcyc\.app\/neu\/[a-z0-9-]+$/;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, x-newsletter-secret",
};

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST erwartet" }, 405);

  const secret = Deno.env.get("NEWSLETTER_SECRET");
  if (!secret || req.headers.get("x-newsletter-secret") !== secret) {
    return json({ error: "nicht erlaubt" }, 401);
  }

  const resendKey = Deno.env.get("RESEND_API_KEY");
  if (!resendKey) return json({ error: "RESEND_API_KEY fehlt" }, 500);

  let body: { to?: unknown; seite?: unknown; betreff?: unknown; abmelden?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Body ist kein JSON" }, 400);
  }

  const to = Array.isArray(body.to) ? body.to.filter((x) => typeof x === "string") : [];
  if (to.length === 0) return json({ error: "Keine Empfänger" }, 400);
  if (to.length > MAX_EMPFAENGER) {
    return json({ error: `Höchstens ${MAX_EMPFAENGER} Empfänger je Aufruf` }, 400);
  }

  const seite = typeof body.seite === "string" ? body.seite : "";
  if (!ERLAUBT.test(seite)) return json({ error: "Seite nicht erlaubt" }, 400);

  const betreff = typeof body.betreff === "string" && body.betreff.trim()
    ? body.betreff.trim()
    : "Neu in ArtCyc";

  const antwort = await fetch(seite);
  if (!antwort.ok) return json({ error: `Seite nicht erreichbar (${antwort.status})` }, 502);
  let html = await antwort.text();

  // Der Abmelde-Platzhalter. Im Browser blendet ein Skript den ganzen Absatz
  // aus, in einer Mail läuft keins — hier muss also etwas Sinnvolles stehen.
  // ⚠️ Einen echten Abmelde-Weg gibt es noch nicht; bis dahin zeigt der Link
  // auf die Startseite, damit kein toter Link in der Mail landet.
  const abmelden = typeof body.abmelden === "string" && body.abmelden.startsWith("https://")
    ? body.abmelden
    : "https://artcyc.app/";
  html = html.replaceAll("{{abmelden}}", abmelden);

  // Einzeln senden: niemand soll die Adressen der anderen sehen.
  const ergebnis: { to: string; ok: boolean; info: string }[] = [];
  for (const adresse of to) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: FROM,
        to: [adresse],
        reply_to: REPLY_TO,
        subject: betreff,
        html,
      }),
    });
    const daten = await res.json().catch(() => ({}));
    ergebnis.push({
      to: adresse,
      ok: res.ok,
      info: res.ok ? (daten.id ?? "") : (daten.message ?? `HTTP ${res.status}`),
    });
  }

  const fehler = ergebnis.filter((e) => !e.ok).length;
  return json({ verschickt: ergebnis.length - fehler, fehler, ergebnis });
});
