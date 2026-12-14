#!/usr/bin/env python3
"""Was reißt ein Löschen mit? Vorher fragen, nicht nachher merken.

Postgres löscht bei `on delete cascade` still weiter, Tabelle für Tabelle.
Das hat uns zweimal getroffen:

  11.12.2026  Zwei Sportler zusammenführen verlor Gruppen, Ziele, Programme.
              Niemand hatte die neun Fremdschlüssel auf `athletes` gezählt.
  13.12.2026  Der Papierkorb-Purge löschte alte Wettkämpfe — und nahm per
              CASCADE lebende Trainings mit.

Beide Male war das Löschen technisch richtig. Nur wollte es keiner.

Dieses Skript zeigt vorher, was dranhängt — und zwar über alle Ebenen,
nicht nur die erste. Die zweite Ebene ist die, die man übersieht.

Aufruf
------
    python3 scripts/was-reisst-das-mit.py athletes
    python3 scripts/was-reisst-das-mit.py competitions --wo "id = '...'"
"""
import argparse
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from sicherung import frage, token  # noqa: E402


def kinder(tabelle, tok):
    """Alle Tabellen, die per Fremdschlüssel auf diese zeigen."""
    return frage(
        f"""
        select kind.relname as tabelle, con.conname as schluessel,
               case con.confdeltype
                 when 'c' then 'CASCADE — wird mitgelöscht'
                 when 'n' then 'SET NULL — Verweis wird geleert'
                 when 'd' then 'SET DEFAULT'
                 when 'r' then 'RESTRICT — Löschen wird verweigert'
                 else 'NO ACTION — Löschen wird verweigert'
               end as folge,
               con.confdeltype as art
        from pg_constraint con
        join pg_class kind on kind.oid = con.conrelid
        join pg_class eltern on eltern.oid = con.confrelid
        join pg_namespace n on n.oid = eltern.relnamespace
        where con.contype = 'f' and n.nspname = 'public'
          and eltern.relname = '{tabelle}'
        order by con.confdeltype desc, kind.relname;
        """,
        tok,
    )


def baum(tabelle, tok, tiefe=0, gesehen=None, zeilen=None):
    gesehen = gesehen if gesehen is not None else set()
    zeilen = zeilen if zeilen is not None else []
    if tabelle in gesehen or tiefe > 4:
        return zeilen
    gesehen.add(tabelle)
    for k in kinder(tabelle, tok):
        n = frage(f'select count(*) as n from public."{k["tabelle"]}";', tok)[0]["n"]
        zeilen.append((tiefe, k["tabelle"], k["folge"], k["art"], n))
        if k["art"] == "c":  # nur CASCADE reißt weiter
            baum(k["tabelle"], tok, tiefe + 1, gesehen, zeilen)
    return zeilen


def main():
    p = argparse.ArgumentParser()
    p.add_argument("tabelle")
    p.add_argument("--wo", help="Bedingung, z.B. \"id = '...'\" — zählt genau")
    a = p.parse_args()
    tok = token()

    if a.wo:
        n = frage(
            f'select count(*) as n from public."{a.tabelle}" where {a.wo};', tok
        )[0]["n"]
        print(f"\nLöschen in public.{a.tabelle} where {a.wo}  →  {n} Zeilen\n")
    else:
        n = frage(f'select count(*) as n from public."{a.tabelle}";', tok)[0]["n"]
        print(f"\nLöschen in public.{a.tabelle}  (Tabelle hat {n} Zeilen)\n")

    zeilen = baum(a.tabelle, tok)
    if not zeilen:
        print("  Nichts hängt dran. Löschen betrifft nur diese Tabelle.\n")
        return 0

    schlimm = set()
    schon = set()
    for tiefe, t, folge, art, anzahl in zeilen:
        if (tiefe, t, art) in schon:  # zwei Fremdschlüssel auf dieselbe Tabelle
            continue
        schon.add((tiefe, t, art))
        einzug = "  " * tiefe + "└─ "
        marke = "⚠️  " if art == "c" else "    "
        print(f"{marke}{einzug}{t:<28} {anzahl:>6} Zeilen   {folge}")
        if art == "c":
            schlimm.add(t)
    schlimm = len(schlimm)

    print()
    if schlimm:
        print(f"  ⚠️  {schlimm} Tabellen werden MITGELÖSCHT.")
        print("      Vorher sichern:")
        print(f'        python3 scripts/sicherung.py --vor "{a.tabelle}-aufraeumen"')
    else:
        print("  Nichts wird mitgelöscht.")
    print()
    return 0


if __name__ == "__main__":
    sys.exit(main())
