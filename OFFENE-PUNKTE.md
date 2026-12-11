# Offene Punkte — Stand 11.12.2026, abends

Mitgeschrieben, damit nichts untergeht.

## Live im Web

- **Pokal links in der Wettkampf-Liste** — gleiches oranges Feld wie nativ.
- **Menüpunkte links in der Desktop-Ansicht** — Feedback, Gruppen, Meine
  Profile. Die Mobil-Leiste bleibt bei den vier Tabs der nativen App.
- **„Coach öffnen" leiser** — ein Menüpunkt, nur das Funkeln trägt Orange.
- **Scrollen im Coach-Sheet** — am Listenende scrollt die Seite dahinter nicht
  mehr mit.
- **Der Coach sah nur das jüngste Tausend.** `fetchSessions` las ohne zu
  blättern; PostgREST gibt höchstens 1000 Zeilen heraus. Aus 448 eigenen
  Trainings seit Januar 2024 wurden 102, älteste angeblich Juli 2026.
- **Trainings-Wertungen zugeklappt** — eine Zeile mit Anzahl.
- **Übersichtsseite im Trainings-Tab** — vorher nur aus einer Gruppe heraus
  erreichbar, für den eigenen Sportler also gar nicht.
- **Gruppen-Seite umgebaut** — erst die Wege (Übersicht, ganzer Verlauf), dann
  sechs Zahlen, dann die Namen.
- **Zwei Platzhalter liefen ins Leere** — in der Gruppe stand wörtlich
  „{n} Rückmeldungen".
- **Pfeil am Übungs-Wähler im Diagramm** — stand weit rechts, weil ein
  `<select>` so breit wird wie seine längste Option.
- **„Feedback" statt „Rückmeldung"**, systemweit, nur im Deutschen. Der
  In-App-Kanal an den Entwickler heißt jetzt „Idee oder Problem melden" —
  sonst stünden zwei verschiedene Dinge unter demselben Wort.
- **KI-Zusammenfassung**: Fachbegriffe wörtlich (aus „Schultervorlage" wurde
  „die nötige Vorlage"), ein Satz zur Entwicklung, und sie weiß jetzt, wer
  liest — eine Leitung bekommt nicht mehr „du musst deine Schultern …" zu
  lesen, wenn jemand anderes gemeint ist.

## Native App

Build 273 ist unterwegs und trägt alles davon, was nativ Sinn ergibt.

## Offen — von dir zu entscheiden

1. **Video selbst hochladen.** Heute trägst du einen Link ein (Dartfish o. ä.).
   Hochladen in die App ist machbar: Supabase hat einen Speicher, Rechte
   lassen sich an dieselbe Gruppenlogik hängen. Der Haken ist nicht die
   Technik, sondern der Platz — 30 Sekunden Handyvideo sind 40–80 MB, und
   der Speicher kostet pro Gigabyte und pro ausgeliefertem Gigabyte. Bei
   dreizehn Lehrgangsteilnehmern mit je ein paar Videos je Wochenende ist
   man schnell im zweistelligen Gigabyte-Bereich. Mein Vorschlag: Upload
   einbauen, aber mit Kompression auf dem Gerät und einer Aufbewahrungsfrist
   (z. B. 12 Monate), sonst läuft es dir weg. Sag, ob ich das so anlegen
   soll.
2. **Schritt-für-Schritt beim Anlegen einer Trainingswertung.** Heute ist es
   ein langes Formular — und zwar dasselbe wie beim Wettkampf. Bevor ich das
   umbaue: soll der Wettkampf denselben Weg gehen, oder nur das Training?

## Von dir zu prüfen

- **Einladungs-Link am echten iPhone** (Universal Links routet der Simulator
  nicht): `https://artcyc.app/web?einladung=04c15944cad74bd3b076c3139121c1726a87a4d188af42cf86e652d3a7824f35`
- **Foto-Scan eines echten Wertungsbogens** — lief ins selbe tote Modell,
  repariert, aber ich habe keinen echten Bogen zum Gegenprüfen.
- Wenn eine Änderung „nicht ankommt": alter Cache. `?sw_reset=1` an die
  Adresse hängen.

## Schon da, falls gesucht

- **Video-Link nachträglich eintragen** geht bereits: Feedback-Eintrag
  öffnen, Stift, Feld „Video". In beiden Apps.
- **Daten einem anderen Sportler zuordnen** geht bereits: Meine Profile →
  „Daten verschieben" (Trainings und Wettkämpfe, einzeln wählbar).
