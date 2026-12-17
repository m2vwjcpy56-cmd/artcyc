# Reglement-Jahrgänge

Stand 17.12.2026. **Umgesetzt und geprüft.** Diese Notiz löst
`uci-2027-vorarbeit.md` ab (gelöscht) und hält fest, wie die Jahrgänge
gebaut sind — damit der nächste Jahreswechsel kein Projekt mehr ist.

## Warum es das braucht

Die Punktwerte der Übungen ändern sich von Fassung zu Fassung. Nachgemessen
über das ganze Archiv:

| Übergang | geänderte Punktwerte |
|---|---|
| 2017 → 2018 | 0 |
| 2018 → 2020 | **896** |
| 2020 → 2021 | 0 |
| 2021 → 2022 | 18 |
| 2022 → 2023 | 5 |
| 2023 → 2025 | 4 |
| 2025 → 2026 | 0 (aber 10 neue Übungen) |
| 2026 → 2027 | 0 (aber 5 neue Übungen) |

Ein Wettkampf von 2023 muss nach dem 2023er Stand gewertet bleiben. Vorher
stand `'2026'` in beiden Apps fest im Code — am 1. Januar hätten sie
weitergerechnet wie bisher.

## Wie es gebaut ist

**`uci_exercises`** trägt wie bisher `(code, version)` als Schlüssel, jetzt
mit neun Jahrgängen: 2017, 2018, 2020, 2021, 2022, 2023, 2025, 2026, 2027.

**`uci_versions`** (neu) sagt, welcher Jahrgang wann gilt — mit `valid_from`,
`valid_to`, Quelle und Notiz. Lesbar für `authenticated` **und** `anon`
(die Rückmelde-Links rechnen ohne Anmeldung).

**`uci_version_fuer(datum)`** gibt den Jahrgang zu einem Datum. Liegt das
Datum vor dem ältesten bekannten, kommt der älteste zurück — besser der
nächstgelegene belegte Stand als gar keiner.

**`competitions.rules_version`** (neu) merkt sich den Jahrgang am Wettkampf.
Ein Trigger füllt die Spalte bei **jedem** Schreiben, wenn sie leer ist. Das
ist kein Luxus: eine App, die die Spalte nicht kennt, schickt beim Speichern
`null` mit und würde den Jahrgang sonst still löschen.

Beide Apps laden den Kalender und leiten daraus ab, welcher Katalog gilt —
kein Stichtag mehr im Code. Für einen Wettkampf mit abweichendem Jahrgang
laden sie dessen Katalog dazu, damit die taktischen Aufwertungsstufen zum
Bogen passen. Im Editor steht der Jahrgang; weicht er vom heutigen ab, wird
er hervorgehoben und erklärt.

## Woher die Zahlen stammen

Quelle ist dasselbe Archiv, aus dem der 2026er Katalog kommt:
`kunstradreglement.com/index.php/uci-reglemente`. Von dort die deutschen
Fassungen 2017, 2018, 2020, 2021, 2022, 2025 und die 2027er Neuerungen; für
2023 gibt es nur die englische (`PART_8_E_-_As_of_01.08.2023.pdf`).

**Wichtig — nicht „was der Parser fand" importieren.** Der Parser verwirft im
PDF zerhackte Zeilen (belegt an `1123f`, `1124f`, `1175b` in der 2021er
Fassung: sie stehen drin, die Klammer bricht um, der Schutz gegen unpaarige
Klammern greift). Eine Lücke heißt „nicht gelesen", nicht „gab es nicht".

Darum stammt jeder Wert aus der zeitlich **nächstgelegenen** Fassung, die ihn
belegt — bei gleichem Abstand aus der älteren, denn ein Wert gilt bis zur
nächsten Änderung fort. Nichts ist geraten.

Die Werkzeuge dafür liegen in `scripts/`: `parse_lokal.mjs` (PDF → JSON),
`vergleich.py` (zwei Jahrgänge gegeneinander), `jahrgaenge_bauen.py` (baut
die Kataloge) und `jahrgaenge_einspielen.py` (schreibt sie in die Datenbank).
Die beiden letzten erwarten die ausgelesenen JSON-Dateien in einem
Unterordner `reglement_alt/` des Arbeitsverzeichnisses.

**Taktische Skalen** werden je Jahrgang aus dem Namen gelesen, nicht aus 2026
geerbt — sie haben sich mehrfach geändert. 35 Skalen aus alten Fassungen
wurden verworfen, weil die Basis über der ersten Stufe lag; das ist der
CHECK-Riegel `uci_taktische_basis_unter_skala`, und er hat recht: laut
Art. 8.2.010 gibt es nur Auf-, keine Abwertung. Solche Zeilen sind zerhackt
gelesen, und dann lieber taktisch ohne Skala als eine falsche Zahl.

## Die fünf neuen Übungen ab 2027

Aus `Uebersetzung_GER_neue_20270101.pdf` (deutsch, mit Punktwerten):

| Nummer | Punkte | Bezeichnung |
|---|---|---|
| 1283c | 3,2 | Übergang Dornstandsteiger Lenkersitzsteiger |
| 2378a | 3,5 | Sattellage / Kopfstand HR. |
| 4044h | 2,6 | 2 neben. Ggquer-Wschl. durch. |
| 4164f | 9,0 | 4er Querzug 1 Lschl.um Dreh., 1 Rschl.um Dreh. Stg. rw. frh. |
| 4284c | 10,2 | Mühle mit Gegentorfahrt glz. Stg. rw. frh. (wechselnde Mühle) |

Das englische Amendment ändert **keinen** bestehenden Punktwert (geprüft
gegen den 2026er Katalog). 2027 ist also 2026 plus diese fünf.

## Was bei der nächsten Fassung zu tun ist

1. Neues PDF aus dem Archiv laden, mit `parse_lokal.mjs` auswerten.
2. Mit `vergleich.py` gegen den Vorjahrgang halten — was hat sich geändert?
3. `jahrgaenge_bauen.py` um die Fassung erweitern, einspielen.
4. **Eine Zeile in `uci_versions`**, und `valid_to` des Vorjahrs setzen.

Mehr nicht. Die Apps schalten von selbst um.

## Was offen bleibt

Der 2023er Jahrgang stützt sich auf die englische Fassung; sie liest sich
schlechter (1442 von 2130 Codes belegt). Die fünf Punktänderungen dieses
Jahres sind belegt, der Rest stammt aus den Nachbarjahrgängen 2022 und 2025.
Taucht eine deutsche 2023er Fassung auf, lohnt der Nachlauf.

Vor jedem Eingriff: `python3 -I scripts/sicherung.py --vor "…"`.
