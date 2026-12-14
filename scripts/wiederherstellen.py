#!/usr/bin/env python3
"""Daten aus einer Sicherung zurückspielen.

Eine Sicherung, die man nicht zurückspielen kann, ist keine Sicherung.
Deshalb kann dieses Skript zwei Dinge:

  --probe     spielt zurück und macht es sofort wieder rückgängig
              (Transaktion + rollback). Ändert NICHTS, beweist aber,
              dass die Sicherung passt. So prüft man eine Sicherung,
              ohne sie zu benutzen.

  --echt      spielt wirklich zurück. Fragt vorher nach.

Wie es einfügt
--------------
Nicht über selbstgebaute INSERT-Zeilen — da verrutscht ein Hochkomma und
der halbe Datensatz ist kaputt. Stattdessen bekommt Postgres das JSON roh
und wandelt selbst um (`jsonb_populate_recordset`). Postgres kennt seine
eigenen Typen besser als jedes Skript.

Aufrufe
-------
    python3 scripts/wiederherstellen.py --probe                 # alle Tabellen prüfen
    python3 scripts/wiederherstellen.py --probe --tabelle goals # eine prüfen
    python3 scripts/wiederherstellen.py --echt --tabelle goals  # eine zurückspielen
    python3 scripts/wiederherstellen.py --liste                 # Sicherungen zeigen
"""
import argparse
import gzip
import json
import pathlib
import sys
import urllib.error
import urllib.request

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from sicherung import STANDARD_ZIEL, frage, token  # noqa: E402

# Tabellen, die man nicht blind überschreiben darf: Konten und
# Fremdschlüssel-Wurzeln. Die gehen nur einzeln und mit Ansage.
HEIKEL = {"auth.users", "profiles"}


def sicherungen(ordner=None):
    ziel = pathlib.Path(ordner) if ordner else STANDARD_ZIEL
    if not ziel.exists():
        return []
    return sorted(
        d for d in ziel.iterdir() if d.is_dir() and (d / "daten.json.gz").exists()
    )


def lade(ordner: pathlib.Path):
    with gzip.open(ordner / "daten.json.gz", "rt", encoding="utf-8") as f:
        return json.load(f)


def lade_plan(ordner: pathlib.Path):
    """Der Spaltenplan der Sicherung: welche Spalte welchen Typ hat und
    welche Postgres selbst berechnet."""
    aufbau = json.loads((ordner / "aufbau.json").read_text(encoding="utf-8"))
    return aufbau.get("spaltenplan", {})


def einfuegen_sql(tabelle: str, zeilen: list, plan: dict) -> str:
    """Baut das SQL.

    Der Weg ist bewusst der exakte Umkehrweg zur Sicherung: dort hat
    Postgres jede Spalte als Text ausgegeben, hier liest Postgres denselben
    Text in denselben Typ zurück. Beide Richtungen sind Postgres' eigene
    Funktionen, deshalb ist der Weg zeichengenau — anders als ein Umweg
    über JSON-Zahlen, der am 14.12.2026 `{7.0,7.5}` zu `[7, 7.5]` machte.

    Berechnete Spalten bleiben außen vor: Postgres füllt sie selbst und
    weist jeden Einfügeversuch ab.

    Das JSON geht als Dollar-Text in die Abfrage, damit kein Hochkomma im
    Namen eines Sportlers etwas zerreißt.
    """
    spalten = [s for s in plan.get(tabelle, []) if not s["berechnet"]]
    if not spalten:
        raise RuntimeError(f"Kein Spaltenplan für {tabelle} in dieser Sicherung")

    roh = json.dumps(zeilen, ensure_ascii=False, default=str)
    marke = "$artcyc$"
    i = 0
    while marke in roh:  # praktisch nie, aber geprüft ist geprüft
        i += 1
        marke = f"$artcyc{i}$"

    schema, name = ("auth", "users") if tabelle == "auth.users" else ("public", tabelle)
    liste = ", ".join(f'"{s["spalte"]}"' for s in spalten)
    werte = ", ".join(
        f"(j->>'{s['spalte']}')::{s['typ']} as \"{s['spalte']}\"" for s in spalten
    )
    return (
        f'delete from {schema}."{name}";\n'
        f'insert into {schema}."{name}" ({liste})\n'
        f"select {werte}\n"
        f"from jsonb_array_elements({marke}{roh}{marke}::jsonb) j;"
    )


def probe(tabelle, zeilen, tok, plan):
    """Zurückspielen in einer Transaktion, die immer zurückgedreht wird.
    Vergleicht hinterher die Zeilenzahl UND eine Prüfsumme über den
    gesamten Inhalt — nicht nur zählen, sondern wirklich vergleichen."""
    schema, name = ("auth", "users") if tabelle == "auth.users" else ("public", tabelle)
    sql = f"""
    begin;
      create temp table _vorher on commit drop as
        select md5(string_agg(t::text, '|' order by t::text)) as summe,
               count(*) as n
        from {schema}."{name}" t;
      {einfuegen_sql(tabelle, zeilen, plan)}
      select v.n as vorher_n, v.summe as vorher_summe,
             n.n as nachher_n, n.summe as nachher_summe,
             (v.summe is not distinct from n.summe) as gleich
      from _vorher v,
           (select md5(string_agg(t::text, '|' order by t::text)) as summe,
                   count(*) as n from {schema}."{name}" t) n;
    rollback;
    """
    return frage(sql, tok)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--probe", action="store_true", help="prüfen, nichts ändern")
    p.add_argument("--echt", action="store_true", help="wirklich zurückspielen")
    p.add_argument("--liste", action="store_true", help="Sicherungen zeigen")
    p.add_argument("--tabelle", help="nur diese Tabelle")
    p.add_argument("--aus", help="Ordner einer bestimmten Sicherung")
    a = p.parse_args()

    vorhanden = sicherungen()
    if a.liste or not (a.probe or a.echt):
        if not vorhanden:
            print("Keine Sicherung gefunden in", STANDARD_ZIEL)
            return 1
        print(f"{len(vorhanden)} Sicherungen in {STANDARD_ZIEL}:\n")
        for s in vorhanden:
            b = json.loads((s / "bericht.json").read_text())
            ok = "✓" if b["vollstaendig"] else "✗"
            print(f"  {ok} {s.name}   {b['zeilen_gesamt']:>6} Zeilen, "
                  f"{b['tabellen']} Tabellen, {b['groesse_daten_bytes']/1024:.0f} kB")
        return 0

    ordner = pathlib.Path(a.aus) if a.aus else (vorhanden[-1] if vorhanden else None)
    if not ordner:
        print("Keine Sicherung gefunden.")
        return 1
    print(f"Sicherung: {ordner.name}\n")

    daten = lade(ordner)
    plan = lade_plan(ordner)
    tok = token()
    namen = [a.tabelle] if a.tabelle else list(daten)

    if a.echt:
        if not a.tabelle:
            print("--echt geht nur mit --tabelle. Alles auf einmal ist zu gefährlich.")
            return 1
        if a.tabelle in HEIKEL:
            print(f"'{a.tabelle}' ist heikel (Konten / Fremdschlüssel-Wurzel).")
            print("Das macht man von Hand im SQL-Editor, mit Blick auf die Folgen.")
            return 1
        n = len(daten.get(a.tabelle, []))
        jetzt = frage(f'select count(*) as n from public."{a.tabelle}";', tok)[0]["n"]
        print(f"ECHT zurückspielen: public.{a.tabelle}")
        print(f"  jetzt in der Datenbank: {jetzt} Zeilen")
        print(f"  aus der Sicherung:      {n} Zeilen")
        print(f"\n  Die {jetzt} Zeilen werden GELÖSCHT und durch die {n} ersetzt.")
        if input("  Wirklich? Tippe JA: ").strip() != "JA":
            print("  Abgebrochen.")
            return 1
        frage("begin;\n" + einfuegen_sql(a.tabelle, daten[a.tabelle], plan)
              + "\ncommit;", tok)
        neu = frage(f'select count(*) as n from public."{a.tabelle}";', tok)[0]["n"]
        print(f"  ✓ {neu} Zeilen stehen jetzt in der Tabelle.")
        return 0

    # --probe
    fehler = []
    for t in namen:
        zeilen = daten.get(t)
        if zeilen is None:
            print(f"  {t:<34} nicht in dieser Sicherung")
            continue
        try:
            r = probe(t, zeilen, tok, plan)[0]
        except RuntimeError as e:
            print(f"  {t:<34} ✗ FEHLER: {str(e)[:150]}")
            fehler.append(t)
            continue
        if r["gleich"]:
            print(f"  {t:<34} ✓ {r['nachher_n']:>6} Zeilen, Inhalt stimmt überein")
        else:
            print(f"  {t:<34} ✗ WEICHT AB: {r['vorher_n']} in der Datenbank, "
                  f"{r['nachher_n']} aus der Sicherung")
            fehler.append(t)

    print()
    if fehler:
        print(f"✗ {len(fehler)} Tabellen stimmen nicht: {', '.join(fehler)}")
        print("  Hinweis: Abweichung ist normal, wenn sich die Daten seit der")
        print("  Sicherung geändert haben. Ein FEHLER dagegen heißt: die")
        print("  Sicherung lässt sich nicht einspielen — das muss man ansehen.")
        return 1
    print(f"✓ Alle {len(namen)} Tabellen lassen sich zurückspielen, Inhalt identisch.")
    print("  (Alles lief in einer Transaktion mit rollback — nichts wurde geändert.)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
