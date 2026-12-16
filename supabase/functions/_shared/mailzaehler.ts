// Zählt jede verschickte Mail mit — damit wir merken, wenn das Kontingent eng wird.
//
// Ruben am 16.12.2026: „Falls wir doch irgendwann mal dahin kommen, wäre es sehr
// ärgerlich, wenn man das nicht merkt und einfach keine Mails mehr rausgehen."
//
// Resend Free: 100 Mails/Tag, 3.000/Monat. Unser Versand-Schlüssel darf NUR
// senden, nicht lesen — Resend kann uns den Stand also nicht verraten. Deshalb
// führen wir in `public.mail_log` selbst Buch; `mail_warnung_pruefen()` schlägt
// ab 80 % Alarm, über die Ablauf-Erinnerung an info@artcyc.app.
//
// Der Zähler darf NIEMALS den Versand verhindern: Scheitert das Protokollieren,
// ist die Mail trotzdem raus. Darum verschluckt `mailNotieren` jeden Fehler.

export async function mailNotieren(
  art: string,
  erfolg: boolean,
  fehler?: string | null,
): Promise<void> {
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key) return;

    await fetch(`${url}/rest/v1/mail_log`, {
      method: "POST",
      headers: {
        "apikey": key,
        "Authorization": `Bearer ${key}`,
        "Content-Type": "application/json",
        "Prefer": "return=minimal",
      },
      body: JSON.stringify({
        art,
        erfolg,
        fehler: fehler ? String(fehler).slice(0, 500) : null,
      }),
    });
  } catch {
    // Absichtlich still: Ein kaputter Zähler darf keine Einladung verhindern.
  }
}

/// Fragt den Stand ab und schiebt bei Bedarf die Warnung an. Aufrufen, wo es
/// sich anbietet (z. B. im stündlichen expiry-reminder) — nicht bei jeder Mail,
/// das wären unnötige Anfragen.
export async function mailWarnungPruefen(): Promise<string | null> {
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key) return null;

    const res = await fetch(`${url}/rest/v1/rpc/mail_warnung_pruefen`, {
      method: "POST",
      headers: {
        "apikey": key,
        "Authorization": `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: "{}",
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}
