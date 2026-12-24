#!/usr/bin/env python3
"""Vollständige Sicherung der ArtCyc-Datenbank.

Warum es dieses Skript gibt
---------------------------
Das Supabase-Projekt läuft auf dem **Free-Plan**. Free-Projekte haben
**keine Backups, die man zurückholen kann** — kein Point-in-Time-Recovery,
keine täglichen Sicherungen in der Konsole. Geprüft am 14.12.2026:
`pitr_enabled: false`, Backup-Liste leer, Plan "free".

Das heißt: Wenn ein DELETE, ein DROP oder eine fehlerhafte Migration Daten
zerstört, gibt es **nichts**, worauf man zurückgehen könnte — außer dem,
was dieses Skript geschrieben hat.

Was gesichert wird
------------------
1. **Daten** — jede Tabelle in `public` plus `auth.users` als JSON.
2. **Aufbau** — Spalten, Fremdschlüssel, Indizes, Trigger, Funktionen,
   RLS-Regeln, Sequenz-Stände. Alles als lesbares SQL.

Warum beides: Die Migrationen im Repo beschreiben den Aufbau zwar auch,
aber vieles wurde direkt im SQL-Editor gemacht. Nur ein echter Abzug aus
der laufenden Datenbank sagt die Wahrheit.

Aufruf
------
    python3 scripts/sicherung.py                 # in den Standardordner
    python3 scripts/sicherung.py /pfad/zum/ziel  # woandershin

Zurückspielen: siehe scripts/wiederherstellen.py
"""
import gzip
import json
import os
import pathlib
import shutil
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone

PROJEKT = "cpxsfctijcsezkspjlxy"

# Der Hauptort liegt bewusst NICHT in iCloud. macOS sperrt iCloud Drive
# für Hintergrund-Aufträge (TCC): am 14.12.2026 schrieb der launchd-Lauf
# die Dateien zwar, scheiterte aber beim Auflisten des Ordners
# ("Operation not permitted"). Also: Hauptort lokal, wo es immer geht —
# und zusätzlich nach iCloud gespiegelt, solange das erlaubt ist.
# Das Spiegeln darf fehlschlagen, ohne die Sicherung zu gefährden.
STANDARD_ZIEL = pathlib.Path.home() / "ArtCyc-Sicherungen"
SPIEGEL = pathlib.Path.home() / (
    "Library/Mobile Documents/com~apple~CloudDocs/ArtCyc/Sicherungen"
)
# Seitengröße beim Holen. Die Management-API antwortet als eine einzige
# JSON-Antwort; zu große Seiten laufen in eine Zeitüberschreitung.
SEITE = 2000


def token() -> str:
    """Das Supabase-Token wird von der Platte gelesen — nie als Argument."""
    return (pathlib.Path.home() / ".supabase/access-token").read_text().strip()


def frage(sql: str, tok: str):
    r = urllib.request.Request(
        f"https://api.supabase.com/v1/projects/{PROJEKT}/database/query",
        data=json.dumps({"query": sql}).encode(),
        headers={"Authorization": "Bearer " + tok, "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(r, timeout=180) as a:
            return json.load(a)
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"HTTP {e.code}: {e.read().decode()[:500]}") from None


def tabellen(tok):
    zeilen = frage(
        """
        select c.relname as name,
               (select count(*) from pg_attribute a
                 where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped) as spalten
        from pg_class c join pg_namespace n on n.oid=c.relnamespace
        where n.nspname='public' and c.relkind='r'
        order by c.relname;
        """,
        tok,
    )
    return [z["name"] for z in zeilen]


def spaltenplan(tok):
    """Für jede Tabelle: Spaltenname, echter Typ, und ob die Spalte von
    Postgres selbst berechnet wird.

    Der echte Typ muss aus `format_type` kommen, nicht aus dem
    information_schema: das sagt zu `numeric[]` bloß "ARRAY", und damit
    kann man nichts zurückschreiben.

    Berechnete Spalten (`attgenerated`) dürfen beim Einfügen NICHT
    mitgeschickt werden — Postgres weist das ab. Betroffen sind
    ski_contacts.name_key, ski_votes.name_key und auth.users.confirmed_at.
    """
    zeilen = frage(
        """
        select n.nspname as schema, c.relname as tabelle, a.attname as spalte,
               format_type(a.atttypid, a.atttypmod) as typ,
               (a.attgenerated <> '') as berechnet
        from pg_attribute a
        join pg_class c on c.oid = a.attrelid
        join pg_namespace n on n.oid = c.relnamespace
        where c.relkind = 'r' and a.attnum > 0 and not a.attisdropped
          and (n.nspname = 'public' or (n.nspname = 'auth' and c.relname = 'users'))
        order by n.nspname, c.relname, a.attnum;
        """,
        tok,
    )
    plan = {}
    for z in zeilen:
        schluessel = z["tabelle"] if z["schema"] == "public" else "auth.users"
        plan.setdefault(schluessel, []).append(
            {"spalte": z["spalte"], "typ": z["typ"], "berechnet": z["berechnet"]}
        )
    return plan


def zaehle(tabelle, tok, schema="public"):
    return frage(f'select count(*) as n from {schema}."{tabelle}";', tok)[0]["n"]


def hole_tabelle(tabelle, tok, schema="public", spalten=None):
    """Holt eine Tabelle in Seiten. Sortiert nach ctid, damit die Seiten
    sich nicht überlappen, auch ohne Primärschlüssel.

    **Jede Spalte wird als Text geholt**, nicht als JSON-Wert. Das ist
    der Kern: Postgres' eigene Ausgabe ist verlustfrei, JSON ist es nicht.
    Am 14.12.2026 beim Rückspieltest aufgefallen — `takt_scale` kam als
    `[7, 7.5]` zurück, in der Datenbank steht `{7.0,7.5}`. Die Rechnung
    stimmt zwar weiter, aber eine Sicherung soll zeichengenau sein, sonst
    merkt man beim nächsten Mal nicht, ob etwas Echtes verloren ging.
    """
    n = zaehle(tabelle, tok, schema)
    if spalten:
        liste = ", ".join(f'"{s["spalte"]}"::text as "{s["spalte"]}"' for s in spalten)
    else:
        liste = "*"
    alles = []
    for start in range(0, max(n, 1), SEITE):
        teil = frage(
            f'select {liste} from {schema}."{tabelle}" order by ctid '
            f"limit {SEITE} offset {start};",
            tok,
        )
        alles.extend(teil)
        if len(teil) < SEITE:
            break
    return alles, n


def aufbau(tok):
    """Der komplette Aufbau als SQL-Text — zum Nachlesen und Nachbauen."""
    teile = {}

    teile["spalten"] = frage(
        """
        select table_name, ordinal_position, column_name, data_type,
               is_nullable, column_default
        from information_schema.columns
        where table_schema='public'
        order by table_name, ordinal_position;
        """,
        tok,
    )

    teile["bedingungen"] = frage(
        """
        select rel.relname as tabelle, con.conname as name,
               pg_get_constraintdef(con.oid) as definition, con.contype as art
        from pg_constraint con
        join pg_class rel on rel.oid=con.conrelid
        join pg_namespace n on n.oid=rel.relnamespace
        where n.nspname='public'
        order by rel.relname, con.conname;
        """,
        tok,
    )

    teile["indizes"] = frage(
        "select tablename as tabelle, indexname as name, indexdef as definition "
        "from pg_indexes where schemaname='public' order by tablename, indexname;",
        tok,
    )

    teile["regeln"] = frage(
        """
        select tablename as tabelle, policyname as name, cmd as befehl,
               roles::text as rollen, qual as lesen, with_check as schreiben
        from pg_policies where schemaname='public'
        order by tablename, policyname;
        """,
        tok,
    )

    teile["rls_an"] = frage(
        """
        select c.relname as tabelle, c.relrowsecurity as rls,
               c.relforcerowsecurity as erzwungen
        from pg_class c join pg_namespace n on n.oid=c.relnamespace
        where n.nspname='public' and c.relkind='r' order by c.relname;
        """,
        tok,
    )

    teile["funktionen"] = frage(
        """
        select p.proname as name, pg_get_functiondef(p.oid) as definition
        from pg_proc p join pg_namespace n on n.oid=p.pronamespace
        where n.nspname='public'
          and p.prokind in ('f','p')
        order by p.proname;
        """,
        tok,
    )

    teile["ausloeser"] = frage(
        """
        select c.relname as tabelle, t.tgname as name,
               pg_get_triggerdef(t.oid) as definition
        from pg_trigger t
        join pg_class c on c.oid=t.tgrelid
        join pg_namespace n on n.oid=c.relnamespace
        where n.nspname='public' and not t.tgisinternal
        order by c.relname, t.tgname;
        """,
        tok,
    )

    teile["aufzaehlungen"] = frage(
        """
        select t.typname as name,
               array_agg(e.enumlabel order by e.enumsortorder)::text as werte
        from pg_type t
        join pg_enum e on e.enumtypid=t.oid
        join pg_namespace n on n.oid=t.typnamespace
        where n.nspname='public'
        group by t.typname order by t.typname;
        """,
        tok,
    )

    teile["sequenzen"] = frage(
        "select schemaname, sequencename, last_value "
        "from pg_sequences where schemaname='public' order by sequencename;",
        tok,
    )

    teile["erweiterungen"] = frage(
        "select e.extname as name, n.nspname as schema, e.extversion as version "
        "from pg_extension e join pg_namespace n on n.oid=e.extnamespace "
        "order by e.extname;",
        tok,
    )

    teile["pg_cron"] = frage(
        "select jobid, schedule, command, nodename, active, jobname "
        "from cron.job order by jobid;",
        tok,
    )

    return teile


def aufbau_als_sql(teile) -> str:
    """Der Aufbau als SQL-Datei — kein vollwertiger pg_dump, aber alles,
    was man braucht, um die Datenbank von Hand nachzubauen."""
    z = ["-- ArtCyc: Aufbau der Datenbank", f"-- Erstellt {datetime.now(timezone.utc).isoformat()}", ""]

    z.append("-- === ERWEITERUNGEN ===")
    for e in teile["erweiterungen"]:
        z.append(f"create extension if not exists \"{e['name']}\" "
                 f"with schema {e['schema']};  -- {e['version']}")

    z.append("\n-- === AUFZÄHLUNGSTYPEN ===")
    for e in teile["aufzaehlungen"]:
        werte = e["werte"].strip("{}").split(",")
        liste = ", ".join("'" + w.strip('"') + "'" for w in werte)
        z.append(f"create type public.{e['name']} as enum ({liste});")

    z.append("\n-- === TABELLEN ===")
    nach_tabelle = {}
    for s in teile["spalten"]:
        nach_tabelle.setdefault(s["table_name"], []).append(s)
    for t, spalten in sorted(nach_tabelle.items()):
        z.append(f"\ncreate table if not exists public.\"{t}\" (")
        zeilen = []
        for s in spalten:
            teil = f'  "{s["column_name"]}" {s["data_type"]}'
            if s["column_default"]:
                teil += f" default {s['column_default']}"
            if s["is_nullable"] == "NO":
                teil += " not null"
            zeilen.append(teil)
        z.append(",\n".join(zeilen))
        z.append(");")

    z.append("\n-- === BEDINGUNGEN (Schlüssel, CHECKs, Fremdschlüssel) ===")
    for c in teile["bedingungen"]:
        z.append(f'alter table public."{c["tabelle"]}" '
                 f'add constraint "{c["name"]}" {c["definition"]};')

    z.append("\n-- === INDIZES ===")
    for i in teile["indizes"]:
        if i["definition"]:
            z.append(i["definition"] + ";")

    z.append("\n-- === FUNKTIONEN ===")
    for f in teile["funktionen"]:
        z.append(f["definition"] + ";\n")

    z.append("\n-- === AUSLÖSER (Trigger) ===")
    for t in teile["ausloeser"]:
        z.append(t["definition"] + ";")

    z.append("\n-- === ZEILENSCHUTZ (RLS) ===")
    for t in teile["rls_an"]:
        if t["rls"]:
            z.append(f'alter table public."{t["tabelle"]}" enable row level security;')

    z.append("\n-- === REGELN (Policies) ===")
    for p in teile["regeln"]:
        s = f'create policy "{p["name"]}" on public."{p["tabelle"]}"'
        s += f'\n  for {p["befehl"].lower()}'
        if p["rollen"]:
            s += f'\n  to {p["rollen"].strip("{}")}'
        if p["lesen"]:
            s += f'\n  using ({p["lesen"]})'
        if p["schreiben"]:
            s += f'\n  with check ({p["schreiben"]})'
        z.append(s + ";")

    z.append("\n-- === SEQUENZ-STÄNDE ===")
    for s in teile["sequenzen"]:
        if s["last_value"] is not None:
            z.append(f"select setval('{s['schemaname']}.{s['sequencename']}', "
                     f"{s['last_value']}, true);")

    z.append("\n-- === ZEITPLÄNE (pg_cron) ===")
    for j in teile["pg_cron"]:
        an = "aktiv" if j["active"] else "AUS"
        z.append(f"-- [{an}] {j.get('jobname') or j['jobid']}: {j['schedule']}")
        z.append(f"--   {j['command'][:400]}")

    return "\n".join(z) + "\n"


TITEL_TOTMANN = "Datensicherung läuft nicht mehr"


def melde_lauf(tok, zusammen):
    """Schiebt den Eintrag in `expiries` vor. Wird er nicht vorgeschoben,
    mahnt das bestehende System per Mail."""
    note = (
        f"Letzte Sicherung: {zusammen['zeitpunkt'][:16]} — "
        f"{zusammen['zeilen_gesamt']} Zeilen aus {zusammen['tabellen']} Tabellen, "
        f"{zusammen['groesse_daten_bytes'] // 1024} kB. "
        "Läuft dieser Eintrag ab, hat die tägliche Sicherung seit vier Tagen "
        "nicht mehr gelaufen. Das Supabase-Projekt ist auf dem Free-Plan und "
        "hat KEINE eigenen Backups — ohne dieses Skript gibt es nichts "
        "zurückzuholen. Nachsehen: launchctl list | grep artcyc, "
        "dann ~/Library/Logs/artcyc-sicherung.log lesen. "
        "Von Hand nachholen: python3 scripts/sicherung.py im Web-Repo."
    )
    marke = "$note$"
    sql = f"""
    insert into public.expiries (title, due_on, lead_days, note)
    values ({marke}{TITEL_TOTMANN}{marke}, current_date + 4, 0, {marke}{note}{marke})
    on conflict (title) do update
      set due_on = current_date + 4, note = excluded.note,
          last_notified_on = null;
    """
    try:
        frage(sql, tok)
    except RuntimeError:
        # Kein eindeutiger Index auf title: dann von Hand aktualisieren.
        frage(
            f"update public.expiries set due_on = current_date + 4, "
            f"note = {marke}{note}{marke}, last_notified_on = null "
            f"where title = {marke}{TITEL_TOTMANN}{marke};",
            tok,
        )
        da = frage(
            f"select count(*) as n from public.expiries "
            f"where title = {marke}{TITEL_TOTMANN}{marke};",
            tok,
        )[0]["n"]
        if not da:
            frage(
                f"insert into public.expiries (title, due_on, lead_days, note) "
                f"values ({marke}{TITEL_TOTMANN}{marke}, current_date + 4, 0, "
                f"{marke}{note}{marke});",
                tok,
            )


def schwund_pruefen(bericht, ziel, ordner):
    """Vergleicht mit der letzten Sicherung und schlägt Alarm, wenn Zeilen
    verschwunden sind.

    Das ist der eigentliche Schutz vor dem, was uns schon zweimal passiert
    ist: Am 11.12.2026 verlor das Zusammenführen von Sportlern still Gruppen,
    Ziele und Programme, am 13.12. riss der Papierkorb-Purge per CASCADE
    lebende Trainings mit. Beide Male war das Löschen technisch korrekt —
    nur wollte es niemand. Eine Sicherung hilft dagegen nur, wenn jemand
    merkt, dass etwas fehlt, SOLANGE die Sicherung noch jung ist.

    Darum: nach jedem Lauf gegen den vorigen zählen. Wachsen ist normal,
    Schrumpfen ist eine Frage.
    """
    vorige = sorted(
        d for d in ziel.iterdir()
        if d.is_dir() and d.name[0].isdigit() and d != ordner
        and (d / "bericht.json").exists()
    )
    if not vorige:
        return []
    alt = json.loads((vorige[-1] / "bericht.json").read_text())["je_tabelle"]
    jetzt = {b[0]: b[2] for b in bericht}

    verluste = []
    for t, war in alt.items():
        ist = jetzt.get(t)
        if ist is None:
            verluste.append((t, war, 0, "TABELLE WEG"))
        elif ist < war:
            verluste.append((t, war, ist, f"-{war - ist}"))
    return verluste


def fremde_uebungen(tok):
    """Zählt Trainings und Ziele, die an der Übung eines anderen Kontos hängen.

    Am 23.12.2026 lagen 142 Trainings an fremden Übungen: Sie fehlten in der
    Statistik des Sportlers und standen in der eines anderen. Seitdem darf es
    keine geben. Die Abfrage liest nur, sie ändert nichts; was die einzelnen
    Zahlen heißen, steht in waechter_fremde_uebungen.sql.
    """
    sql = (pathlib.Path(__file__).parent / "waechter_fremde_uebungen.sql").read_text(
        encoding="utf-8"
    )
    return frage("begin transaction read only;\n" + sql.rstrip().rstrip(";") + ";", tok)[0]


def main():
    # --vor "wofür": Sicherung vor einem Eingriff, mit sprechendem Namen.
    #
    # ⚠️ Der Text hinter --vor ist KEIN Zielordner. Bis zum 16.12.2026 wurde er
    # trotzdem als einer genommen: `arg` sammelte alles ohne „--" ein, und der
    # Vergleich lief gegen den schon umgeschriebenen Namen (Leerzeichen →
    # Bindestriche), traf also nie. Ergebnis: ein Ordner „Einladung Dieter
    # Maute: Rolle sportler → leiter" mitten im Projekt — und die Sicherung
    # lag nicht dort, wo sie jemand sucht. Deshalb wird der Wert hier
    # ausdrücklich aus der Liste der freien Argumente entfernt.
    vor = None
    roh = None
    frei = []
    ueberspringen = False
    for i, a in enumerate(sys.argv[1:]):
        if ueberspringen:
            ueberspringen = False
            continue
        if a == "--vor":
            if i + 2 <= len(sys.argv) - 1:
                roh = sys.argv[i + 2]
                vor = roh.strip().replace(" ", "-").replace("/", "-")
                ueberspringen = True
            continue
        if a.startswith("--"):
            continue
        frei.append(a)

    ziel = pathlib.Path(frei[0]) if frei else STANDARD_ZIEL
    stempel = datetime.now().strftime("%Y-%m-%d_%H%M")
    if vor:
        stempel += "-vor-" + vor
    ordner = ziel / stempel
    ordner.mkdir(parents=True, exist_ok=True)

    tok = token()
    print(f"→ {ordner}")

    # 1. Aufbau
    print("  Aufbau …", end="", flush=True)
    teile = aufbau(tok)
    plan = spaltenplan(tok)
    teile["spaltenplan"] = plan
    (ordner / "aufbau.sql").write_text(aufbau_als_sql(teile), encoding="utf-8")
    (ordner / "aufbau.json").write_text(
        json.dumps(teile, indent=1, ensure_ascii=False, default=str), encoding="utf-8"
    )
    print(f" {len(teile['spalten'])} Spalten, {len(teile['funktionen'])} Funktionen, "
          f"{len(teile['regeln'])} Regeln")

    # 2. Daten
    daten = {}
    bericht = []
    namen = tabellen(tok)
    for t in namen:
        rows, n = hole_tabelle(t, tok, spalten=plan.get(t))
        daten[t] = rows
        bericht.append((t, n, len(rows)))
        marke = "✓" if n == len(rows) else "✗ UNVOLLSTÄNDIG"
        print(f"  {t:<34} {len(rows):>6} / {n:<6} {marke}")

    # auth.users gehört dazu — ohne die Konten nützen die Daten wenig.
    try:
        rows, n = hole_tabelle("users", tok, schema="auth",
                               spalten=plan.get("auth.users"))
        daten["auth.users"] = rows
        bericht.append(("auth.users", n, len(rows)))
        print(f"  {'auth.users':<34} {len(rows):>6} / {n:<6} ✓")
    except RuntimeError as e:
        print(f"  auth.users konnte nicht gelesen werden: {e}")

    pfad = ordner / "daten.json.gz"
    with gzip.open(pfad, "wt", encoding="utf-8") as f:
        json.dump(daten, f, ensure_ascii=False, default=str)

    # 3. Prüfbericht — damit man einer Sicherung ansieht, ob sie taugt
    unvollstaendig = [b for b in bericht if b[1] != b[2]]
    zusammen = {
        "zeitpunkt": datetime.now(timezone.utc).isoformat(),
        "projekt": PROJEKT,
        "tabellen": len(bericht),
        "zeilen_gesamt": sum(b[2] for b in bericht),
        "vollstaendig": not unvollstaendig,
        "unvollstaendig": [b[0] for b in unvollstaendig],
        "je_tabelle": {b[0]: b[2] for b in sorted(bericht)},
        "groesse_daten_bytes": pfad.stat().st_size,
    }
    (ordner / "bericht.json").write_text(
        json.dumps(zusammen, indent=1, ensure_ascii=False), encoding="utf-8"
    )

    mb = pfad.stat().st_size / 1048576
    print(f"\n  {zusammen['zeilen_gesamt']} Zeilen in {len(bericht)} Tabellen, "
          f"{mb:.1f} MB gepackt")
    if unvollstaendig:
        print(f"  ⚠️  UNVOLLSTÄNDIG: {', '.join(zusammen['unvollstaendig'])}")
        return 1
    print("  ✓ vollständig")

    # Schwund-Wächter — siehe schwund_pruefen()
    try:
        verluste = schwund_pruefen(bericht, ziel, ordner)
    except OSError:
        verluste = []
    if verluste:
        print("\n  ⚠️  ZEILEN SIND VERSCHWUNDEN seit der letzten Sicherung:")
        for t, war, ist, wie in verluste:
            print(f"      {t:<32} {war} → {ist}   ({wie})")
        print("      Wenn das keiner wollte: die vorige Sicherung steht noch.")
        print("      python3 scripts/wiederherstellen.py --liste")
        zusammen["schwund"] = [
            {"tabelle": t, "war": w, "ist": i} for t, w, i, _ in verluste
        ]
        (ordner / "bericht.json").write_text(
            json.dumps(zusammen, indent=1, ensure_ascii=False), encoding="utf-8"
        )
        try:
            text = ", ".join(f"{t}: {w}→{i}" for t, w, i, _ in verluste[:4])
            os.system(
                "/usr/bin/osascript -e 'display notification "
                f'"{text}" with title "ArtCyc" '
                "subtitle \"Daten sind verschwunden\" sound name \"Basso\"' "
                "2>/dev/null"
            )
        except Exception:
            pass

    # Wächter: Hängen wieder Trainings oder Ziele an der Übung eines anderen?
    try:
        w = fremde_uebungen(tok)
        zusammen["fremde_uebungen"] = w
        (ordner / "bericht.json").write_text(
            json.dumps(zusammen, indent=1, ensure_ascii=False), encoding="utf-8"
        )
        if w["trainings_fremd"] or w["ziele_fremd"]:
            text = f"{w['trainings_fremd']} Trainings, {w['ziele_fremd']} Ziele"
            print(f"\n  ⚠️  AN DER ÜBUNG EINES ANDEREN: {text}")
            print("      Einzelheiten: scripts/waechter_fremde_uebungen.sql")
            os.system(
                "/usr/bin/osascript -e 'display notification "
                f'"{text} hängen an der Übung eines anderen Sportlers" with title "ArtCyc" '
                "subtitle \"Falsch zugeordnet\" sound name \"Basso\"' 2>/dev/null"
            )
        else:
            print("  ✓ keine Trainings oder Ziele an fremden Übungen"
                  + (f" ({w['warten']} noch jung)" if w["warten"] else ""))
    except Exception as e:  # die Sicherung gilt auch ohne diese Zählung
        print(f"  ⚠️  Wächter für fremde Übungen lief nicht: {str(e)[:120]}")

    # Totmann-Schaltung: Der Eintrag in `expiries` wird bei jedem
    # erfolgreichen Lauf um vier Tage vorgeschoben. Bleibt die Sicherung
    # aus — Mac aus, Skript kaputt, Token abgelaufen — läuft der Eintrag
    # ab und das bestehende Mahn-System schickt eine Mail an
    # info@artcyc.app. Ohne das merkt man einen toten Sicherungs-Job erst,
    # wenn man ihn braucht.
    try:
        melde_lauf(tok, zusammen)
        print("  ✓ Totmann-Schaltung weitergestellt (mahnt nach 4 Tagen Stille)")
    except Exception as e:  # eine Sicherung ist auch ohne Mahnung eine Sicherung
        print(f"  ⚠️  Totmann-Schaltung nicht erreicht: {str(e)[:120]}")

    # 4. Zweiter Ort: nach iCloud spiegeln. Eine Sicherung, die nur auf
    #    derselben Platte liegt wie gar nichts, hilft bei einem Plattenschaden
    #    nicht. Darf fehlschlagen (siehe Hinweis bei SPIEGEL oben).
    if ziel == STANDARD_ZIEL:
        try:
            zweit = SPIEGEL / stempel
            zweit.mkdir(parents=True, exist_ok=True)
            for f in ordner.iterdir():
                shutil.copy2(f, zweit / f.name)
            print(f"  ✓ gespiegelt nach iCloud: {zweit}")
        except OSError as e:
            print(f"  ⚠️  iCloud-Spiegel nicht möglich ({e.strerror}). "
                  "Die Sicherung liegt trotzdem lokal.")

    # 5. Alte aufräumen: die letzten 30 behalten
    for ort in (ziel, SPIEGEL if ziel == STANDARD_ZIEL else None):
        if ort is None:
            continue
        try:
            alle = sorted(
                d for d in ort.iterdir() if d.is_dir() and d.name[0].isdigit()
            )
        except OSError:
            continue  # nicht erreichbar (iCloud aus dem Hintergrund) — egal
        for alt in alle[:-30]:
            for f in alt.iterdir():
                f.unlink()
            alt.rmdir()
            print(f"  alt entfernt: {alt.name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
