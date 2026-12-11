# Offene Punkte — Stand 11.12.2026, abends

Mitgeschrieben, damit nichts untergeht. Erledigtes bleibt eine Weile stehen,
damit du siehst, was schon live ist.

## Erledigt und live im Web

- **Pokal links in der Wettkampf-Liste** — gleiches oranges Feld wie nativ.
- **Menüpunkte links in der Desktop-Ansicht** — Rückmeldungen, Gruppen,
  Meine Profile. Die Mobil-Leiste bleibt bei den vier Tabs der nativen App.
- **„Coach öffnen" leiser** — ein Menüpunkt, nur das Funkeln trägt Orange.
- **Scrollen im Coach-Sheet** — am Listenende scrollt die Seite dahinter
  nicht mehr mit.
- **Der Coach sah nur das jüngste Tausend** — `fetchSessions` las ohne zu
  blättern; PostgREST gibt höchstens 1000 Zeilen heraus. Aus 448 eigenen
  Trainings seit Januar 2024 wurden 102, älteste angeblich Juli 2026. Jetzt
  vollständig. (In der nativen App im Code, braucht noch einen Build.)
- **Trainings-Wertungen zugeklappt** — eine Zeile mit Anzahl statt einem
  Block, der den halben Tab einnahm.

## Erledigt, noch nicht live

- **Gruppen-Detailseite umgebaut** — Knopf zur Übersicht und zum ganzen
  Verlauf nach oben, sechs Zahlen (Mitglieder, Sportler, Rückmeldungen,
  Übungen, ohne Rückmeldung, zuletzt), dann erst die Namen. Der fünf
  Einträge lange Rückmeldungs-Strom steht nicht mehr vor der Mitgliederliste.
- **Pfeil am Übungs-Wähler im Erfolgsquoten-Diagramm** — stand weit rechts,
  weil ein `<select>` so breit wird wie seine längste Option. Jetzt direkt
  neben dem Namen.

## Offen

1. **Übersichtsseite erreichbar machen** — bisher nur aus einer Gruppe
   heraus. Soll in den Trainings-Tab, in beiden Apps.
2. **Native App nachziehen** — zugeklappte Trainings-Wertungen, der Umbau der
   Gruppen-Seite, die Übersicht im Trainings-Tab. Danach ein Build.
3. **Schritt-für-Schritt beim Anlegen einer Trainingswertung** — heute ist es
   ein langes Formular. Der Editor ist derselbe wie beim Wettkampf; bevor ich
   den umbaue, will ich wissen, ob der Wettkampf denselben Weg gehen soll.

## Von dir zu prüfen

- **Einladungs-Link am echten iPhone** (Universal Links routet der Simulator
  nicht): `https://artcyc.app/web?einladung=04c15944cad74bd3b076c3139121c1726a87a4d188af42cf86e652d3a7824f35`
- **Foto-Scan eines echten Wertungsbogens** — lief ins selbe tote Modell,
  repariert, aber ich habe keinen echten Bogen zum Gegenprüfen.
- Wenn eine Änderung „nicht ankommt": alter Cache. `?sw_reset=1` an die
  Adresse hängen.
