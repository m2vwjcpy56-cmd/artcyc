import { registerPlugin, Capacitor } from "@capacitor/core";

const CloudStore = registerPlugin("CloudStore");

export const CLOUD_KEY = "zaehlbrett.history.v1";
const TOMBSTONE_DAYS = 90;
const isNative = Capacitor.isNativePlatform();

let enabled = false;

/// Ob überhaupt abgeglichen wird. Im Browser nie, auf dem iPhone nur mit
/// angemeldeter iCloud – ohne sie läuft die App einfach rein lokal weiter.
export function cloudEnabled() {
  return enabled;
}

export async function initCloud() {
  if (!isNative) return false;
  try {
    const res = await CloudStore.available();
    enabled = !!(res && res.available);
  } catch {
    enabled = false;
  }
  return enabled;
}

export async function cloudRead() {
  if (!enabled) return null;
  try {
    const res = await CloudStore.get({ key: CLOUD_KEY });
    if (!res || !res.value) return null;
    return normalize(JSON.parse(res.value));
  } catch {
    return null;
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
    if (!keys.length || keys.includes(CLOUD_KEY)) handler();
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

  return {
    items: Array.from(byId.values()).sort((x, y) => y.at - x.at),
    tombstones,
  };
}

export function sameItems(a, b) {
  const ida = normalize(a).items.map((x) => x.id).join(",");
  const idb = normalize(b).items.map((x) => x.id).join(",");
  return ida === idb;
}
