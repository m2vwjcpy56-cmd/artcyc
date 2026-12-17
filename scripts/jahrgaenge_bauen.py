#!/usr/bin/env python3
"""Reglement-Jahrgänge für uci_exercises erzeugen.

Grundsatz: NICHT „was der Parser in Fassung X fand" importieren — der
Parser verwirft im PDF zerhackte Zeilen (belegt: 1123f, 1124f, 1175b in
der 2021er Fassung stehen drin, werden aber wegen unpaariger Klammer
übersprungen). Eine Lücke heißt also „nicht gelesen", nicht „gab es nicht".

Darum für jeden Jahrgang J und jede Übung C:

  1. Belegt die Fassung J den Wert?        → nimm ihn.            (belegt)
  2. Sonst: die zeitlich NÄCHSTE Fassung,
     die C belegt — bei gleichem Abstand
     die ältere, denn ein Wert gilt bis
     zur nächsten Änderung fort.           → nimm sie.            (nachbar)
  3. Sonst: der gepflegte 2026er Katalog.                         (2026)

Nichts wird geraten: jede Zahl steht so in einem Reglement-PDF, und die
Herkunft je Jahrgang wird gezählt und in uci_rules_versions.notes notiert.

Ein Selbsttest am Ende prüft, dass die neun zwischen 2022 und 2025
geänderten Punktwerte in den Jahrgängen auch wirklich unterschiedlich
ankommen — sonst wäre die ganze Übung sinnlos.
"""
import json, os

BASIS = 'reglement_alt'

def lade(name):
    with open(os.path.join(BASIS, name), encoding='utf-8') as f:
        return json.load(f)

katalog26 = lade('db_2026.json')          # 2069 Codes, gepflegt — die Wahrheit für 2026
neu2027   = lade('de_2027_neu.json')      # 5 neue Übungen ab 01.01.2027

# Fassung je Jahrgang: (Jahr, Datei, Sprache). Die Sprache entscheidet, ob
# der Name als name_de taugt — eine englische Fassung liefert nur Zahlen.
FASSUNGEN = [
    (2017, 'de_2017.json', 'deutsch'),
    (2018, 'de_2018.json', 'deutsch'),
    (2020, 'de_2020.json', 'deutsch'),
    (2021, 'de_2021.json', 'deutsch'),
    (2022, 'de_2022.json', 'deutsch'),
    (2023, 'en_2023.json', 'englisch'),   # keine deutsche Fassung im Archiv
    (2025, 'de_2025.json', 'deutsch'),
    (2026, None,           'deutsch'),    # = katalog26
]

daten = {}
for jahr, datei, sprache in FASSUNGEN:
    daten[jahr] = katalog26 if datei is None else lade(datei)

# Alle je gesehenen Codes, mit Disziplin + deutschem Namen aus der
# jüngsten deutschen Fassung, die ihn kennt.
alle = {}
for jahr, datei, sprache in FASSUNGEN:
    for code, e in daten[jahr].items():
        if code not in alle:
            alle[code] = {'discipline': e['discipline'], 'name': e['name']}
        elif sprache == 'deutsch':
            alle[code]['name'] = e['name']      # jüngerer deutscher Name gewinnt

JAHRE = [j for j, _, _ in FASSUNGEN]

def wert_fuer(code, ziel):
    """Punktwert von `code` im Jahrgang `ziel` + woher er stammt."""
    if code in daten[ziel]:
        return float(daten[ziel][code]['points']), 'belegt'
    # nächstgelegene Fassung, die den Code kennt; bei Gleichstand die ältere
    kandidaten = sorted((abs(j - ziel), j > ziel, j) for j in JAHRE if code in daten[j])
    if kandidaten:
        j = kandidaten[0][2]
        return float(daten[j][code]['points']), 'nachbar'
    return float(katalog26[code]['points']), '2026'

raus, stat = {}, []
for jahr in JAHRE + [2027]:
    # 2026 ist Rubens gepflegter Katalog — der wird NICHT angefasst.
    # 2027 baut darauf auf und erbt keine Übungen, die längst gestrichen sind.
    if jahr == 2026:
        continue
    quelle = 2026 if jahr == 2027 else jahr
    codes = katalog26.keys() if jahr == 2027 else alle.keys()
    zeilen, herkunft = [], {'belegt': 0, 'nachbar': 0, '2026': 0}
    for code in codes:
        meta = alle[code]
        p, woher = wert_fuer(code, quelle)
        herkunft[woher] += 1
        zeilen.append((code, meta['discipline'], p, meta['name']))
    if jahr == 2027:                       # fünf neue Übungen, keine Wertänderung
        for code, e in neu2027.items():
            zeilen.append((code, e['discipline'], float(e['points']), e['name']))
            herkunft['belegt'] += 1
    raus[str(jahr)] = zeilen
    stat.append((jahr, len(zeilen), herkunft['belegt'], herkunft['nachbar'], herkunft['2026']))

print(f'{"Jahrgang":>9} {"Zeilen":>7} {"belegt":>7} {"Nachbar":>8} {"aus 2026":>9}')
for j, n, b, nb, s in stat:
    print(f'{j:>9} {n:7} {b:7} {nb:8} {s:9}')

# --- Selbsttest: die neun belegten Änderungen müssen ankommen -----------
PROBE = [('1301g', 2022, 6.6, 2025, 9.1), ('1301h', 2022, 7.7, 2025, 10.2),
         ('1301n', 2022, 8.6, 2025, 11.1), ('4024c', 2022, 13.6, 2023, 12.6),
         ('4048c', 2022, 11.7, 2023, 10.5), ('4259d', 2022, 8.0, 2023, 7.0),
         ('4259e', 2022, 8.5, 2023, 7.5),  ('4268e', 2022, 8.8, 2023, 7.8),
         ('6042c', 2022, 11.7, 2025, 10.5)]
idx = {v: {z[0]: z[2] for z in zl} for v, zl in raus.items()}
fehler = 0
for code, ja, pa, jb, pb in PROBE:
    ist_a, ist_b = idx[str(ja)].get(code), idx[str(jb)].get(code)
    ok = ist_a == pa and ist_b == pb
    if not ok:
        fehler += 1
        print(f'  ✗ {code}: {ja} erwartet {pa} ist {ist_a} | {jb} erwartet {pb} ist {ist_b}')
print(f'\nSelbsttest: {len(PROBE)-fehler}/{len(PROBE)} Punktänderungen korrekt abgebildet')

with open('jahrgaenge.json', 'w', encoding='utf-8') as f:
    json.dump(raus, f, ensure_ascii=False)
print(f'→ jahrgaenge.json: {sum(len(v) for v in raus.values())} Zeilen über {len(raus)} Jahrgänge')
