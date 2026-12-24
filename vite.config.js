import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Build-Konstanten — werden zur Build-Zeit ins Bundle injiziert.
// Damit zeigt die App Version + Build-Datum in den Einstellungen an.
// (Lesen via fs statt JSON-Import-Attribute, damit's auf älteren
// Node-Versionen ohne `with { type: 'json' }`-Support funktioniert.)
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const APP_VERSION = pkg.version;
// Datum + Uhrzeit (UTC) als Frische-Fingerabdruck — so lässt sich auch bei
// mehreren Deploys am selben Tag in den Einstellungen erkennen, ob die neue
// Version wirklich geladen ist.
const BUILD_DATE = new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

// Schreibt eine winzige version.json neben das Bundle. Die App fragt sie mit
// `cache: 'no-store'` ab und vergleicht sie mit dem eingebauten Stempel — dadurch
// erkennt sie einen veralteten Stand UNABHÄNGIG vom Service Worker. Genau dafür
// darf sie NICHT in den Precache wandern (siehe globIgnores unten).
function versionStampPlugin() {
  return {
    name: 'artcyc-version-stamp',
    apply: 'build',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ version: APP_VERSION, build: BUILD_DATE }),
      });
    },
  };
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
    __BUILD_DATE__: JSON.stringify(BUILD_DATE),
  },
  plugins: [
    react(),
    versionStampPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'ArtCyc Coach',
        short_name: 'ArtCyc',
        description: 'Trainings- und Wettkampf-Tool für Kunstradsport',
        lang: 'de',
        start_url: '/web',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#F2F2F7',
        theme_color: '#0F172A',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        // Das Hauptpaket hat die Vorgabe von 2 MiB fast erreicht; darüber bricht der Bau ab.
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        // version.json MUSS immer frisch aus dem Netz kommen — sie ist der
        // Frische-Check, mit dem die App einen alten Cache überhaupt erkennt.
        // webseite/: Bilder und Schriften der öffentlichen Seite. Wer die App
        // nutzt, soll davon nichts herunterladen.
        globIgnores: ['version.json', 'webseite/**'],
        // /zaehlbrett/*: statische Seiten der Zählbrett-App (Support + Datenschutz)
        // /av: Bestätigungs-Links aus den Mails (vercel.json leitet sie an Supabase
        //   weiter). Ohne die Ausnahme zeigt der Service Worker stattdessen die
        //   zwischengespeicherte App und der Klick kommt nie an.
        navigateFallbackDenylist: [/^\/api/, /^\/zaehlbrett/, /^\/av(\?|$)/],
        // SW soll sich SOFORT aktivieren wenn neue Version da ist —
        // ohne dass der User die App schließen + wieder öffnen muss.
        skipWaiting: true,
        clientsClaim: true,
        // Cache-First nur für externe (CDN) Assets, eigene Assets sind
        // Network-First damit Updates sofort durchschlagen.
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/cdnjs\.cloudflare\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'cdn-pdfjs',
              expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 30 }
            }
          }
        ]
      }
    })
  ],
  // Zwei HTML-Einstiege: index.html (Landingpage + App) und ski.html (/ski,
  // eigene Link-Vorschau für WhatsApp). Beide laden dasselbe main.jsx.
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        ski: fileURLToPath(new URL('./ski.html', import.meta.url)),
      },
    },
  },
  server: {
    port: 5173,
    host: true
  }
});
