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
    """Alle Tabellen, die per Fremdschlüssel auf diese zeigen.

    Mit den Spaltennamen: ohne sie lässt sich nicht zählen, wie viele
    Zeilen ein BESTIMMTES Löschen mitnimmt — nur, wie groß die Tabelle ist.
    """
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
               con.confdeltype as art,
               (select attname from pg_attribute
                 where attrelid = con.conrelid and attnum = con.conkey[1]) as kind_spalte,
               (select attname from pg_attribute
                 where attrelid = con.confrelid and attnum = con.confkey[1]) as eltern_spalte
        from pg_constraint con
        join pg_class kind on kind.oid = con.conrelid
        join pg_class eltern on eltern.oid = con.confrelid
        join pg_namespace n on n.oid = eltern.relnamespace
        where con.contype = 'f' and n.nspname = 'public'
          and eltern.relname = '{tabelle}'
          and array_length(con.conkey, 1) = 1
        order by con.confdeltype desc, kind.relname;
        """,
        tok,
    )


def pk_spalte(tabelle, tok):
    """Einspaltiger Primärschlüssel — sonst None (dann endet die Kette hier)."""
    treffer = frage(
        f"""
        select a.attname as spalte
        from pg_constraint con
        join pg_class c on c.oid = con.conrelid
        join pg_namespace n on n.oid = c.relnamespace
        join pg_attribute a on a.attrelid = con.conrelid and a.attnum = con.conkey[1]
        where con.contype = 'p' and n.nspname = 'public' and c.relname = '{tabelle}'
          and array_length(con.conkey, 1) = 1;
        """,
        tok,
    )
    return treffer[0]["spalte"] if treffer else None


def baum(tabelle, tok, auswahl=None, tiefe=0, gesehen=None, zeilen=None):
    """`auswahl` = SQL, das die betroffenen Schlüsselwerte des ELTERNTEILS liefert.

    Ohne sie wird die ganze Tabelle gezählt — das sagt nur, wie groß sie ist.
    Mit ihr steht da, was DIESES Löschen wirklich mitnimmt. Der Unterschied
    ist nicht kosmetisch: beim Entfernen eines einzelnen Sportlers am
    17.12.2026 meldete das Skript 164 Wettkämpfe und 1850 Trainings — in
    Wahrheit hingen 2 und 1 daran. Wer das liest, bricht ab und räumt nie auf.
    """
    gesehen = gesehen if gesehen is not None else set()
    zeilen = zeilen if zeilen is not None else []
    if tabelle in gesehen or tiefe > 4:
        return zeilen
    gesehen.add(tabelle)
    for k in kinder(tabelle, tok):
        ziel, spalte = k["tabelle"], k["kind_spalte"]
        if auswahl and spalte:
            wo = f'where "{spalte}" in ({auswahl})'
            genau = True
        else:
            wo, genau = "", not auswahl
        n = frage(f'select count(*) as n from public."{ziel}" {wo};', tok)[0]["n"]
        zeilen.append((tiefe, ziel, k["folge"], k["art"], n, genau))
        if k["art"] == "c":  # nur CASCADE reißt weiter
            unter = None
            if auswahl and spalte:
                pk = pk_spalte(ziel, tok)
                if pk:
                    unter = f'select "{pk}" from public."{ziel}" {wo}'
            baum(ziel, tok, unter, tiefe + 1, gesehen, zeilen)
    return zeilen


def main():
    p = argparse.ArgumentParser()
    p.add_argument("tabelle")
    p.add_argument("--wo", help="Bedingung, z.B. \"id = '...'\" — zählt genau")
    a = p.parse_args()
    tok = token()

    auswahl = None
    if a.wo:
        n = frage(
            f'select count(*) as n from public."{a.tabelle}" where {a.wo};', tok
        )[0]["n"]
        print(f"\nLöschen in public.{a.tabelle} where {a.wo}  →  {n} Zeilen\n")
        pk = pk_spalte(a.tabelle, tok)
        if pk:
            auswahl = f'select "{pk}" from public."{a.tabelle}" where {a.wo}'
        else:
            print("  Hinweis: kein einspaltiger Primärschlüssel — die Zahlen unten")
            print("  sind Tabellengrößen, nicht die betroffenen Zeilen.\n")
    else:
        n = frage(f'select count(*) as n from public."{a.tabelle}";', tok)[0]["n"]
        print(f"\nLöschen in public.{a.tabelle}  (Tabelle hat {n} Zeilen)\n")

    zeilen = baum(a.tabelle, tok, auswahl)
    if not zeilen:
        print("  Nichts hängt dran. Löschen betrifft nur diese Tabelle.\n")
        return 0

    schlimm = set()
    betroffen = 0
    schon = set()
    for tiefe, t, folge, art, anzahl, genau in zeilen:
        if (tiefe, t, art) in schon:  # zwei Fremdschlüssel auf dieselbe Tabelle
            continue
        schon.add((tiefe, t, art))
        einzug = "  " * tiefe + "└─ "
        # Nur markieren, was WIRKLICH betroffen ist. Eine Tabelle mit 0
        # betroffenen Zeilen ist kein Warnzeichen, auch wenn sie groß ist.
        wirkt = anzahl > 0
        marke = "⚠️  " if (art == "c" and wirkt) else "    "
        zusatz = "" if genau else "  (Tabellengröße, nicht gefiltert)"
        print(f"{marke}{einzug}{t:<28} {anzahl:>6} Zeilen   {folge}{zusatz}")
        if art == "c" and wirkt:
            schlimm.add(t)
            betroffen += anzahl
    schlimm = len(schlimm)

    print()
    if schlimm:
        print(f"  ⚠️  {schlimm} Tabellen betroffen, {betroffen} Zeilen werden MITGELÖSCHT.")
        print("      Vorher sichern:")
        print(f'        python3 scripts/sicherung.py --vor "{a.tabelle}-aufraeumen"')
    elif auswahl:
        print("  Nichts wird mitgelöscht — an diesen Zeilen hängt nichts.")
    else:
        print("  Nichts wird mitgelöscht.")
    print()
    return 0


if __name__ == "__main__":
    sys.exit(main())
