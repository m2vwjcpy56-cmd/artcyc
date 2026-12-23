import { registerPlugin, Capacitor } from "@capacitor/core";

const CloudStore = registerPlugin("CloudStore");

export const CLOUD_KEY = "zaehlbrett.history.v1";
// Lange genug, dass auch ein selten benutztes iPad noch von der Löschung erfährt.
const TOMBSTONE_DAYS = 730;
// iCloud erlaubt der App 1 MB. Vorher aufhören: ist die Grenze erreicht, lehnt
// iOS den ganzen Stand ab, also auch neue Zählungen.
const MAX_CHARS = 900000;
const isNative = Capacitor.isNativePlatform();

let available = false;
let signedIn = false;
let wanted = true;
let enabled = false;

/// Ob überhaupt abgeglichen wird. Im Browser nie, auf dem iPhone immer, außer
/// man schaltet es in den Einstellungen aus.
export function cloudEnabled() {
  return enabled;
}

/// Ob Apples Speicher dafür bereitsteht.
export function cloudAvailable() {
  return available;
}

/// Ob iCloud sicher angemeldet ist. `false` heißt „unklar“, nicht „nein“ (siehe
/// CloudStorePlugin.swift).
export function cloudSignedIn() {
  return signedIn;
}

export function setCloudWanted(on) {
  wanted = !!on;
  enabled = available && wanted;
  return enabled;
}

export async function initCloud() {
  if (!isNative) return false;
  try {
    const res = await CloudStore.available();
    available = !!(res && res.available);
    signedIn = !!(res && res.signedIn);
  } catch {
    available = false;
  }
  enabled = available && wanted;
  return enabled;
}

/// Der Stand in iCloud. `null` heißt: nicht lesbar. Dann darf man auch nichts
/// schreiben, sonst ginge verloren, was dort steht.
export async function cloudRead() {
  if (!enabled) return null;
  let res;
  try {
    res = await CloudStore.get({ key: CLOUD_KEY });
  } catch {
    return null;
  }
  try {
    return normalize(JSON.parse(res.value));
  } catch {
    // Leer oder kaputt: beides darf überschrieben werden.
    return normalize(null);
  }
}

export async function cloudWrite(state) {
  if (!enabled) return;
  try {
    await CloudStore.set({ key: CLOUD_KEY, value: JSON.stringify(normalize(state)) });
  } catch {
    // Abgleich ist Zugabe. Lokal steht der Verlauf längst.
  }
}

export function onCloudChange(handler) {
  if (!isNative) return;
  CloudStore.addListener("change", (event) => {
    const keys = (event && event.keys) || [];
    if (!keys.length || keys.includes(CLOUD_KEY)) handler(!!(event && event.quota));
  }).catch(() => {});
}

export function normalize(state) {
  if (!state || typeof state !== "object") return { items: [], tombstones: {} };
  return {
    items: Array.isArray(state.items) ? state.items.filter((x) => x && x.id) : [],
    tombstones:
      state.tombstones && typeof state.tombstones === "object" ? state.tombstones : {},
  };
}

/// Führt zwei Stände zusammen. Gelöschtes bleibt gelöscht – ohne Grabstein käme
/// ein auf dem iPhone gelöschter Eintrag beim nächsten Abgleich vom iPad zurück.
export function mergeStates(a, b) {
  a = normalize(a);
  b = normalize(b);

  const tombstones = { ...a.tombstones };
  for (const id of Object.keys(b.tombstones)) {
    tombstones[id] = Math.max(tombstones[id] || 0, b.tombstones[id]);
  }
  const cutoff = Date.now() - TOMBSTONE_DAYS * 86400000;
  for (const id of Object.keys(tombstones)) {
    if (tombstones[id] < cutoff) delete tombstones[id];
  }

  const byId = new Map();
  for (const item of a.items.concat(b.items)) {
    if (tombstones[item.id]) continue;
    if (!byId.has(item.id)) byId.set(item.id, item);
  }

  // Dieselbe Zählung auf zwei Geräten bearbeitet: Beide Fassungen haben denselben
  // Vorgänger (`old`). Die spätere gilt, sonst zählte die Kasse doppelt.
  const claimed = new Set();
  const edited = [...byId.values()].filter((x) => Array.isArray(x.old))
    .sort((x, y) => (y.edited || 0) - (x.edited || 0) || (x.id < y.id ? 1 : -1));
  for (const item of edited) {
    if (item.old.some((id) => claimed.has(id))) {
      byId.delete(item.id);
      tombstones[item.id] = Math.max(item.edited || 0, item.at);
    } else item.old.forEach((id) => claimed.add(id));
  }

  return {
    items: Array.from(byId.values()).sort((x, y) => y.at - x.at),
    tombstones,
  };
}

/// Ob zwei Stände dasselbe enthalten, egal in welcher Reihenfolge.
export function sameState(a, b) {
  const key = (s) => {
    const { items, tombstones } = normalize(s);
    return JSON.stringify([items.map((x) => x.id).sort(), Object.entries(tombstones).sort()]);
  };
  return key(a) === key(b);
}

/// Ob `state` nach iCloud geschrieben werden muss: nur, wenn dort eine Zählung
/// oder eine Löschung fehlt. Jedes Schreiben weckt die anderen Geräte, und zwei
/// Geräte schrieben sonst endlos gegeneinander an.
///
/// Alte Löschungen allein sind kein Grund: Version 1.1 vergisst sie nach 90 Tagen
/// und schriebe jedes Mal zurück. Auf dem Gerät bleiben sie bekannt, gelöschte
/// Zählungen kommen also trotzdem nicht wieder.
export function needsWrite(state, cloud) {
  const recent = Date.now() - 80 * 86400000;
  const ids = new Set(cloud.items.map((x) => x.id));
  return state.items.some((x) => !ids.has(x.id)) ||
    Object.entries(state.tombstones).some(([id, t]) => t > recent && (ids.has(id) || !(id in cloud.tombstones)));
}

/// Was davon in iCloud passt: im Zweifel fallen die ältesten Zählungen weg. Auf
/// dem Gerät bleiben sie natürlich. Passt eine bearbeitete Zählung nicht hinein,
/// bleibt auch die Löschung ihrer alten Fassung weg: Die anderen Geräte behielten
/// sonst gar keine.
export function fitCloud(state) {
  let room = MAX_CHARS - JSON.stringify(state.tombstones).length;
  const tombstones = { ...state.tombstones };
  const items = state.items.filter((x) => {
    const fits = (room -= JSON.stringify(x).length + 1) > 0;
    if (!fits) (x.old || []).forEach((id) => { delete tombstones[id]; });
    return fits;
  });
  return { items, tombstones };
}
