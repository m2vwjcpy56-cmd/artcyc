// TestFlight einrichten über die App-Store-Connect-API:
//  1. wartet, bis Apple den neuesten Build verarbeitet hat,
//  2. legt die interne Testgruppe "Intern" an (alle Builds automatisch),
//  3. trägt den Kontoinhaber (ACCOUNT_HOLDER) als Tester ein – niemanden sonst.
// Das Repo ist öffentlich und damit auch die Actions-Logs: keine E-Mails ausgeben.
//
// Aufruf: node scripts/testflight-setup.mjs <bundle-id> <build-nummer>
// Umgebung: KEY_ID, ISSUER_ID, KEY_PATH (.p8)
import crypto from "node:crypto";
import fs from "node:fs";

const [bundleId, buildNr] = process.argv.slice(2);
const { KEY_ID, ISSUER_ID, KEY_PATH } = process.env;
const API = "https://api.appstoreconnect.apple.com/v1";
const GROUP = "Intern";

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

async function api(method, path, body) {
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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const apps = await api("GET", `/apps?filter[bundleId]=${encodeURIComponent(bundleId)}`);
const app = apps.data[0];
if (!app) throw new Error(`Keine App mit Bundle-ID ${bundleId} in App Store Connect`);
console.log(`▸ App gefunden: ${app.attributes.name} (App-Store-Nummer ${app.id})`);

// 1. Auf den Build warten (Apple braucht meist 5–30 Minuten).
let build;
for (let i = 0; i < 60; i++) {
  const b = await api("GET", `/builds?filter[app]=${app.id}&filter[version]=${buildNr}&limit=1`);
  build = b.data[0];
  const state = build ? build.attributes.processingState : "noch nicht sichtbar";
  console.log(`▸ Build ${buildNr}: ${state}`);
  if (build && state !== "PROCESSING") break;
  await sleep(30_000);
}
if (!build) throw new Error(`Build ${buildNr} ist nach 30 Minuten noch nicht bei Apple sichtbar`);
if (build.attributes.processingState !== "VALID") {
  throw new Error(`Build ${buildNr} ist ${build.attributes.processingState} – Apple hat ihn abgelehnt, Details per Mail an den Kontoinhaber`);
}

// 2. Interne Gruppe anlegen oder wiederverwenden.
const groups = await api("GET", `/apps/${app.id}/betaGroups?limit=200`);
let group = groups.data.find((g) => g.attributes.isInternalGroup && g.attributes.name === GROUP);
if (group) {
  console.log(`▸ Gruppe "${GROUP}" gibt es schon`);
} else {
  group = (await api("POST", "/betaGroups", {
    data: {
      type: "betaGroups",
      attributes: { name: GROUP, isInternalGroup: true, hasAccessToAllBuilds: true },
      relationships: { app: { data: { type: "apps", id: app.id } } },
    },
  })).data;
  console.log(`▸ Gruppe "${GROUP}" angelegt (bekommt jeden Build automatisch)`);
}
if (!group.attributes.hasAccessToAllBuilds) {
  await api("POST", `/betaGroups/${group.id}/relationships/builds`, { data: [{ type: "builds", id: build.id }] });
  console.log(`▸ Build ${buildNr} der Gruppe zugeordnet`);
}

// 3. Nur den Kontoinhaber eintragen. Andere Team-Mitglieder bekämen sonst
//    ungefragt eine Einladungs-Mail.
const users = (await api("GET", "/users?limit=200")).data
  .filter((u) => (u.attributes.roles || []).includes("ACCOUNT_HOLDER"));
if (!users.length) throw new Error("Kein Kontoinhaber im Team gefunden");
let added = 0, already = 0;
for (const u of users) {
  const email = u.attributes.username;
  try {
    await api("POST", "/betaTesters", {
      data: {
        type: "betaTesters",
        attributes: { email, firstName: u.attributes.firstName, lastName: u.attributes.lastName },
        relationships: { betaGroups: { data: [{ type: "betaGroups", id: group.id }] } },
      },
    });
    added++;
  } catch (e) {
    if (e.status !== 409) throw e;
    // Tester gibt es schon: nur der Gruppe hinzufügen.
    const t = await api("GET", `/betaTesters?filter[email]=${encodeURIComponent(email)}&limit=1`);
    if (t.data[0]) {
      try {
        await api("POST", `/betaGroups/${group.id}/relationships/betaTesters`, { data: [{ type: "betaTesters", id: t.data[0].id }] });
      } catch (e2) {
        // 409 = steht schon in der Gruppe (ab dem zweiten Build der Normalfall).
        if (e2.status !== 409) throw e2;
      }
    }
    already++;
  }
}
console.log(`▸ Tester: ${added} neu eingeladen, ${already} waren schon da (Kontoinhaber)`);
console.log("::notice::TestFlight bereit: Einladungs-Mail kommt an deine Apple-ID-Adresse. Auf dem iPhone die App TestFlight öffnen.");
