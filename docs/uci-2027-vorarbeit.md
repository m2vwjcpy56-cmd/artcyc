# UCI-Reglement 2027 — was zu tun ist

Stand 17.12.2026. Das Reglement tritt am **1.1.2027** in Kraft, also in zwei Wochen.
Diese Notiz hält fest, was ich beim Erheben gefunden habe, damit die Arbeit nicht bei
null anfängt. **Eingespielt ist noch nichts.**

## Lage

- `uci_exercises` enthält **2069 Übungen, alle mit `version = '2026'`** — keine einzige 2027er Zeile.
- Beide Apps filtern **hart** auf 2026:
  - `ArtCyc/AppData.swift` (native)
  - `src/lib/uciRules.js` (Web)
  - `docs/uci-exercises-de-seed.sql` muss mitgezogen werden
- Quelle für die Änderungen: `CloudDocs/ArtCyc/Reglement/`
  - `UCI-Memorandum-2027-01-01-de.pdf` — nennt die fünf neuen Übungen, **ohne Punktwerte**
  - `Part_8_Regulations_amendments_as_of_01012027.pdf` — die vollständige Liste **mit** Punkten

## Die fünf neuen Übungen

| Nummer | Punkte | Bezeichnung (Memorandum, deutsch) |
|---|---|---|
| 1283c | **3,2** | 1er — Übergang Dornstandsteiger ▸ Lenkersitzsteiger |
| 2378a | *noch nicht gelesen* | 2er — Sattellage / Kopfstand |
| 4044h | **2,6** | 4er — 2 nebeneinander Gegenquer-Wechselschleife durch |
| 4164f | *noch nicht gelesen* | 4er — Querzug, 1 Linksschleife um Drehungen, 1 Rechtsschleife um Drehungen |
| 4284c | *noch nicht gelesen* | 4er — Mühle mit Gegentorfahrt gleichzeitig (wechselnde Mühle) |

⚠️ Die drei fehlenden Punktwerte stehen im Amendment-PDF, aber nicht in derselben
Zeilenstruktur wie die anderen — mein Auslesen hat dort stattdessen Textfragmente
erwischt (`Headstand`, `bw. frh.`, `(alternate mill)`). Die müssen **von Hand am PDF
abgelesen** werden, nicht geraten. Genau an dieser Stelle ist der Taktik-Defekt schon
zweimal passiert (Basis stand hinter der Klammer) — siehe Memory `artcyc-reglement-katalog`.

## Offene Entscheidung (braucht Ruben)

Soll 2027 ein **zweiter Jahrgang neben 2026** werden (beide Versionen im Katalog, die
App wählt nach Datum), oder wird 2026 **ersetzt**? Das ändert Migration und Filter
grundlegend:

- **Nebeneinander:** 2069 Zeilen kopieren + 5 neue, `version = '2027'`. Alte Programme
  behalten ihre 2026er Bezüge, nichts bricht. Mehr Daten, aber ehrlich — ein Wettkampf
  im Dezember 2026 wird nach 2026 gewertet.
- **Ersetzen:** nur die 5 neuen anfügen und die Version umschreiben. Weniger Arbeit,
  aber rückwirkend: alte Wettkämpfe sähen dann nach 2027er Regeln aus.

Vor jedem Eingriff: `python3 -I scripts/sicherung.py --vor "UCI 2027"`.
