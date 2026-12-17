#!/usr/bin/env python3
"""jahrgaenge.json → uci_exercises (blockweise, idempotent).

Die taktische Aufwertungsskala steht im Namen in Klammern:
    „Drehsprung 2-fach T (7,5 - 8,2 - 8,9 - 9,6 - 10,3)"  → [7.5, 8.2, ...]
Sie wird je Jahrgang aus DESSEN Namen gelesen, nicht aus 2026 geerbt —
die Stufen haben sich zwischen den Fassungen mehrfach geändert.

name_en/name_fr werden anschließend aus version='2026' nachgezogen
(ein Code heißt in jeder Fassung gleich, nur die Zahl ändert sich).
"""
import json, os, re, sys, urllib.request, urllib.error

TOK = open(os.path.expanduser('~/.supabase/access-token')).read().strip()
URL = 'https://api.supabase.com/v1/projects/cpxsfctijcsezkspjlxy/database/query'

def sql(q):
    r = urllib.request.Request(URL, data=json.dumps({'query': q}).encode(),
                               headers={'Authorization': 'Bearer ' + TOK,
                                        'Content-Type': 'application/json'})
    try:
        return json.loads(urllib.request.urlopen(r, timeout=180).read())
    except urllib.error.HTTPError as e:
        print('HTTP %s\n%s' % (e.code, e.read().decode('utf-8', 'replace')[:800]))
        sys.exit(1)

KLAMMER = re.compile(r'\bT\s*\(([^)]*)\)')
verworfen = []

def takt(code, version, name, basis):
    """(taktisch?, Stufen) aus dem Übungsnamen.

    Die DB hat einen Riegel: points < takt_scale[1] — eine taktische
    Aufwertung liegt IMMER über dem Grundwert (Reglement 8.2.010: es gibt
    nur Auf-, keine Abwertung). Kommt aus einem alten PDF eine Skala, die
    das verletzt, ist die Zeile zerhackt gelesen worden. Dann lieber
    taktisch ohne Skala als eine falsche Zahl — die App fällt in dem Fall
    auf die Stufen im Namen zurück.
    """
    m = KLAMMER.search(name or '')
    if m:
        stufen = [float(x.replace(',', '.')) for x in re.findall(r'\d{1,2}[.,]\d', m.group(1))]
        if stufen and basis >= stufen[0]:
            verworfen.append((version, code, basis, stufen))
            return True, []
        return True, stufen
    return (name or '').strip().endswith(' T'), []

esc = lambda s: s.replace("'", "''")
jg = json.load(open('jahrgaenge.json', encoding='utf-8'))

gesamt = 0
for version, zeilen in sorted(jg.items()):
    BLOCK = 700
    for i in range(0, len(zeilen), BLOCK):
        teil = zeilen[i:i + BLOCK]
        werte = []
        for code, disc, punkte, name in teil:
            t, stufen = takt(code, version, name, punkte)
            skala = 'null' if not stufen else "'{" + ','.join(str(s) for s in stufen) + "}'::numeric[]"
            werte.append(f"('{esc(code)}','{esc(disc)}',{punkte},'{esc(name)}','{version}',{str(t).lower()},{skala})")
        q = ("insert into public.uci_exercises "
             "(code, discipline, points, name_de, version, taktisch, takt_scale) values\n"
             + ',\n'.join(werte) +
             "\non conflict (code, version) do update set "
             "discipline=excluded.discipline, points=excluded.points, name_de=excluded.name_de, "
             "taktisch=excluded.taktisch, takt_scale=excluded.takt_scale, updated_at=now();")
        sql(q)
        gesamt += len(teil)
        print(f'  {version}: {i + len(teil):5}/{len(zeilen)}', end='\r', flush=True)
    print(f'  {version}: {len(zeilen):5} Zeilen eingespielt      ')

print(f'\n{gesamt} Zeilen gesamt.')
if verworfen:
    print(f'{len(verworfen)} taktische Skalen verworfen (Basis ≥ erste Stufe = zerhackt gelesen):')
    for v, c, b, s in verworfen[:12]:
        print(f'  {v} {c}: Basis {b}, Skala {s}')
    if len(verworfen) > 12:
        print(f'  … und {len(verworfen)-12} weitere')
print('Ziehe Namen aus 2026 nach …')
sql("""
update public.uci_exercises z set name_en = q.name_en, name_fr = q.name_fr
from public.uci_exercises q
where q.version = '2026' and q.code = z.code and z.version <> '2026'
  and (z.name_en is distinct from q.name_en or z.name_fr is distinct from q.name_fr);
""")
print(json.dumps(sql("select version, count(*) as zeilen from public.uci_exercises group by 1 order by 1;"),
                 indent=1, ensure_ascii=False))
