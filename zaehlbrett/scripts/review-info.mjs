// Legt die Version in App Store Connect an (falls nötig), trägt die Notizen fürs
// Apple-Prüfteam ein (fastlane/review-notes.txt, bei jeder Version anpassen) und
// übernimmt den Kontakt aus der vorigen Version.
//
// Vorher kamen die Kontaktdaten aus GitHub-Secrets. Fehlten sie, brach der Upload
// von Texten und Bildern ab.
// Das Repo ist öffentlich und damit auch die Actions-Logs: keine Kontaktdaten ausgeben.
//
// Aufruf: node scripts/review-info.mjs <bundle-id> <version>
import { readFileSync } from "node:fs";
import { api } from "./asc-api.mjs";

const [bundleId, versionString] = process.argv.slice(2);
if (!bundleId || !versionString) throw new Error("Aufruf: review-info.mjs <bundle-id> <version>");

const app = (await api("GET", `/apps?filter[bundleId]=${encodeURIComponent(bundleId)}`)).data[0];
if (!app) throw new Error(`Keine App mit Bundle-ID ${bundleId} in App Store Connect`);

const EDITABLE = ["PREPARE_FOR_SUBMISSION", "DEVELOPER_REJECTED", "REJECTED", "METADATA_REJECTED", "INVALID_BINARY"];
const versions = (await api("GET", `/apps/${app.id}/appStoreVersions?filter[platform]=IOS&limit=50`)).data
  .sort((a, b) => b.attributes.createdDate.localeCompare(a.attributes.createdDate));

let version = versions.find((v) => v.attributes.versionString === versionString);
if (version && !EDITABLE.includes(version.attributes.appStoreState)) {
  throw new Error(`Version ${versionString} ist bei Apple schon im Zustand ${version.attributes.appStoreState} und lässt sich nicht mehr ändern. In package.json eine neue Version eintragen.`);
}
if (!version) {
  // Eine angefangene, noch nicht eingereichte Version umbenennen: Apple erlaubt nur eine offene.
  const open = versions.find((v) => EDITABLE.includes(v.attributes.appStoreState));
  if (open) {
    version = (await api("PATCH", `/appStoreVersions/${open.id}`, {
      data: { type: "appStoreVersions", id: open.id, attributes: { versionString } },
    })).data;
    console.log(`▸ Offene Version ${open.attributes.versionString} in ${versionString} umbenannt`);
  } else {
    version = (await api("POST", "/appStoreVersions", {
      data: {
        type: "appStoreVersions",
        attributes: { platform: "IOS", versionString },
        relationships: { app: { data: { type: "apps", id: app.id } } },
      },
    })).data;
    console.log(`▸ Version ${versionString} angelegt`);
  }
}

const detail = async (v) => {
  try {
    return (await api("GET", `/appStoreVersions/${v.id}/appStoreReviewDetail`)).data || null;
  } catch (e) {
    if (e.status === 404) return null;
    throw e;
  }
};
const CONTACT = ["contactFirstName", "contactLastName", "contactPhone", "contactEmail"];

const mine = await detail(version);
const attributes = { notes: readFileSync(new URL("../fastlane/review-notes.txt", import.meta.url), "utf8").trim() };
const lacking = CONTACT.filter((f) => !mine || !mine.attributes[f]);
if (lacking.length) {
  let source = null;
  for (const v of versions) {
    if (v.id === version.id) continue;
    const d = await detail(v);
    if (d && d.attributes.contactPhone) { source = { v, d }; break; }
  }
  if (!source) {
    throw new Error("Kein Kontakt fürs Prüfteam gefunden. Einmal in App Store Connect bei der Version unter „App-Prüfung“ eintragen, danach übernimmt der Ablauf ihn selbst.");
  }
  lacking.forEach((f) => { if (source.d.attributes[f]) attributes[f] = source.d.attributes[f]; });
  console.log(`▸ Kontakt aus Version ${source.v.attributes.versionString} übernommen`);
}
if (mine) {
  await api("PATCH", `/appStoreReviewDetails/${mine.id}`, { data: { type: "appStoreReviewDetails", id: mine.id, attributes } });
} else {
  await api("POST", "/appStoreReviewDetails", {
    data: {
      type: "appStoreReviewDetails",
      attributes: { ...attributes, demoAccountRequired: false },
      relationships: { appStoreVersion: { data: { type: "appStoreVersions", id: version.id } } },
    },
  });
}
console.log("▸ Notizen fürs Prüfteam eingetragen");
