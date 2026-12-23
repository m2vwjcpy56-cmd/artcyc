// Zugriff auf die App-Store-Connect-API für die Skripte hier.
// Umgebung: KEY_ID, ISSUER_ID, KEY_PATH (.p8)
import crypto from "node:crypto";
import fs from "node:fs";

const { KEY_ID, ISSUER_ID, KEY_PATH } = process.env;
const API = "https://api.appstoreconnect.apple.com/v1";

function token() {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: "ES256", kid: KEY_ID, typ: "JWT" });
  const body = b64({ iss: ISSUER_ID, iat: now, exp: now + 15 * 60, aud: "appstoreconnect-v1" });
  const sig = crypto.sign("sha256", Buffer.from(`${head}.${body}`), {
    key: fs.readFileSync(KEY_PATH, "utf8"),
    dsaEncoding: "ieee-p1363",
  });
  return `${head}.${body}.${sig.toString("base64url")}`;
}

export async function api(method, path, body) {
  const res = await fetch(path.startsWith("http") ? path : API + path, {
    method,
    headers: { Authorization: `Bearer ${token()}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : {};
  if (!res.ok) {
    const e = new Error(`${method} ${path} → ${res.status}: ${(json.errors || []).map((x) => x.detail || x.title).join("; ")}`);
    e.status = res.status;
    throw e;
  }
  return json;
}
