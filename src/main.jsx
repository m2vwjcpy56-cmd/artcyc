import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './ArtCycCoach.jsx';
import Landing from './Landing.jsx';
import Ski from './Ski.jsx';
import { I18nProvider } from './lib/i18n.jsx';
import { initErrorReporter } from './lib/errorReporter.js';
import { ErrorBoundary } from './lib/ErrorBoundary.jsx';
import './index.css';
import { registerSW } from 'virtual:pwa-register';

// Frontend-Fehler im Hintergrund an den Entwickler mailen.
// Muss vor dem Render passieren, damit window.onerror/unhandledrejection
// auch frühe Crashes (z. B. beim Bootstrap) einfangen.
initErrorReporter();

// Notfall-Bypass: ?sw_reset=1 in der URL → Service Worker komplett
// deregistrieren + Caches löschen + Reload. Hilft wenn ein alter SW
// die Update-Detection blockiert.
if (typeof window !== 'undefined' && window.location.search.includes('sw_reset=1')) {
  (async () => {
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map(r => r.unregister()));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map(k => caches.delete(k)));
      }
    } catch { /* ignore */ }
    // Pfad BEHALTEN und nur den Schalter entfernen. Vorher ging es stur
    // zurück auf '/' — wer `/ski?unterkuenfte&sw_reset=1` aufrief, um genau
    // diese Seite vom alten Cache zu befreien, landete auf der Startseite
    // und sah nie, ob der Reset etwas gebracht hat.
    let ziel = '/';
    try {
      const u = new URL(window.location.href);
      // Den Schalter aus dem Querystring herausschneiden, statt die Parameter
      // über URLSearchParams neu zu bauen: die macht aus einem wertlosen
      // `?unterkuenfte` ein `?unterkuenfte=`.
      const rest = u.search.slice(1).split('&').filter(p => p && !/^sw_reset(=|$)/.test(p));
      ziel = u.pathname + (rest.length ? '?' + rest.join('&') : '') + (u.hash || '');
    } catch { /* ignore */ }
    window.location.replace(ziel);
  })();
}

// PWA-Update: neue Version SOFORT anwenden + neu laden (kein Banner, das man im
// iOS-In-App-Browser leicht übersieht). Der Editor-Zustand liegt in localStorage,
// geht beim Reload also nicht verloren. skipWaiting+clientsClaim (vite.config.js)
// aktivieren den neuen SW sofort; updateSW(true) erzwingt Aktivierung + Reload.
const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() { updateSW(true); },
  onOfflineReady() { /* optional */ }
});

// Update-Erkennung: zusätzlich zum vite-pwa-Default aktiv nach neuen Versionen
// suchen. Wichtig auf iOS: setInterval PAUSIERT im Hintergrund, darum auch beim
// Zurückkehren in den Vordergrund (visibilitychange) und bei bfcache-Restore
// (pageshow.persisted) prüfen — sonst hängt eine geöffnete App auf altem Stand.
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  const checkUpdate = async () => {
    try {
      const regs = await navigator.serviceWorker.getRegistrations();
      for (const r of regs) await r.update();
    } catch { /* ignore */ }
  };
  checkUpdate();
  setInterval(checkUpdate, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkUpdate(); });
  window.addEventListener('pageshow', (e) => { if (e.persisted) checkUpdate(); });
}

// ---------------------------------------------------------------------------
// Frische-Check, der den Service Worker UMGEHT.
// Hintergrund: auf dem iOS-Homescreen blieb die App wiederholt auf einem alten
// Stand stehen, obwohl der Server längst neu war — r.update() half nicht, weil
// die App aus dem Standby kommt statt neu zu laden. Darum fragen wir eine
// winzige version.json direkt aus dem Netz (no-store, Cache-Buster) und
// vergleichen sie mit dem eingebauten Build-Stempel. Bei Abweichung: Caches weg,
// SW deregistrieren, hart neu laden. Nur DANN — sonst bleibt Offline erhalten.
// ---------------------------------------------------------------------------
let healing = false;
let checkFresh = async () => {};
// Der allererste Frische-Check als Promise — der Render unten wartet darauf,
// statt eine zweite Abfrage loszuschicken.
let ersterCheck = Promise.resolve();
if (typeof window !== 'undefined') {
  const selfHeal = async (target) => {
    if (healing) return;
    // Schleifen-Sicherung: höchstens EIN Selbstheilungs-Reload pro neuer
    // Server-Version und Sitzung. Früher „einmal pro Sitzung" — wer den Tab
    // offen ließ, blieb nach dem zweiten Update am selben Tag auf altem Stand.
    // Liefert ein Zwischenspeicher dauerhaft dieselbe alte version.json,
    // wird trotzdem nur einmal neu geladen.
    try {
      if (sessionStorage.getItem('artcyc_healed') === target) return;
      sessionStorage.setItem('artcyc_healed', target);
    } catch { /* privater Modus: dann ohne Sicherung */ }
    healing = true;
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map(r => r.unregister()));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map(k => caches.delete(k)));
      }
    } catch { /* ignore */ }
    window.location.reload();
  };
  checkFresh = async () => {
    if (!navigator.onLine) return;   // offline ist kein veralteter Stand
    try {
      const res = await fetch('/version.json?t=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) return;
      const v = await res.json();
      if (v && v.build && typeof __BUILD_DATE__ !== 'undefined' && v.build !== __BUILD_DATE__) {
        await selfHeal(String(v.build));
      }
    } catch { /* Netzfehler: nichts tun */ }
  };
  ersterCheck = checkFresh();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkFresh(); });
  window.addEventListener('focus', checkFresh);
  window.addEventListener('pageshow', checkFresh);
}

// Routing: Web-App unter /web (und /app), sowie bei Auth-Rückleitungen
// (Passwort-Reset/Magic-Link landen mit ?type=recovery / ?code / #access_token —
// die MUSS die App rendern, nicht die Landingpage). Sonst: öffentliche Landingpage.
const _p = window.location.pathname;
const _s = window.location.search;
const _h = window.location.hash;
const _appPath = /^\/(web|app)(\/|$)/.test(_p);
const _authCb = /[?&](code|type)=/.test(_s) || /(access_token|type=recovery)/.test(_h);

// Installierte PWA (Homescreen-App) IMMER in die App leiten, nie auf die
// Landingpage. Bereits installierte PWAs haben start_url '/' gecacht — daher
// hier zur Laufzeit umleiten, sonst öffnet die App-Kachel die Landingpage.
const _standalone = (typeof window.matchMedia === 'function'
    && window.matchMedia('(display-mode: standalone)').matches)
  || window.navigator.standalone === true;
// Ausgenommen Impressum und Datenschutz: die verlinkt die App selbst.
const _recht = /^\/(impressum|datenschutz|privacy)\/?$/.test(_p);
if (_standalone && !_appPath && !_authCb && !_recht) {
  window.location.replace('/web');
}

// Ski-Planung: eigenständige, loginfreie Unterseite unter /ski (siehe src/Ski.jsx).
const _skiPath = /^\/ski(\.html)?(\/|$)/.test(_p);

const _isApp = _appPath || _authCb;
const Root = _isApp ? App : (_skiPath ? Ski : Landing);

// Die App hat seit 10.12.2026 nur noch eine Fläche — dunkel, unabhängig vom
// System. Das muss VOR dem ersten Render stehen: Setzt es erst ein Effekt in
// ArtCycCoach, blitzt auf einem Gerät im Hellmodus kurz der helle Grund auf,
// den index.css für `html:not([data-theme="dark"])` zeichnet. Hier ist der
// richtige Ort, weil `_isApp` schon entschieden ist — die Landingpage und die
// Ski-Seite behalten ihr eigenes Verhalten.
if (_isApp) {
  document.documentElement.setAttribute('data-theme', 'dark');
  // Die Browserleiste auf Android mitziehen. Ohne das steht eine helle Leiste
  // über dunklem Inhalt, weil index.html zwei `theme-color` nach
  // prefers-color-scheme ausliefert. Das Manifest trägt für die installierte
  // PWA bereits #0F172A.
  for (const m of document.querySelectorAll('meta[name="theme-color"]')) {
    m.removeAttribute('media');
    m.setAttribute('content', '#0B0F17');
  }
}

function zeichnen() {
  ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <ErrorBoundary>
        <I18nProvider>
          <Root />
        </I18nProvider>
      </ErrorBoundary>
    </React.StrictMode>,
  );
}

// Hat ein Service Worker diese Seite ausgeliefert, kann es eine alte Fassung
// sein. Genau das ist Ruben am 15.12.2026 passiert: erst sah er kurz das
// vorherige Design („Coach öffnen" noch als gelbe Pille"), dann lud die
// Selbstheilung neu. Darum in DIESEM Fall höchstens eine Sekunde auf die
// Frische-Antwort warten, bevor gezeichnet wird — findet sie eine neue
// Version, lädt die Seite ohnehin neu und das alte Bild erscheint nie.
//
// Beim ersten Besuch gibt es keinen Controller, und offline bringt die
// Prüfung nichts: dann wird sofort gezeichnet, ohne jede Verzögerung.
const _ausDemSpeicher = typeof navigator !== 'undefined'
  && 'serviceWorker' in navigator
  && !!navigator.serviceWorker.controller
  && navigator.onLine !== false;

if (_ausDemSpeicher) {
  Promise.race([
    ersterCheck,
    new Promise(r => setTimeout(r, 1000)),
  ]).then(() => { if (!healing) zeichnen(); })
    .catch(() => zeichnen());
} else {
  zeichnen();
}
