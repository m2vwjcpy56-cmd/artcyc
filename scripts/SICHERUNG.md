# Datensicherung

## Warum das nötig ist

Das Supabase-Projekt läuft auf dem **Free-Plan**. Free-Projekte haben
**keine Backups, die man zurückholen kann** — kein Point-in-Time-Recovery,
keine täglichen Sicherungen in der Konsole. Geprüft am 14.12.2026:
`"plan": "free"`, `pitr_enabled: false`, Backup-Liste leer.

Wenn also ein Löschen, ein DROP oder eine schiefgegangene Migration Daten
zerstört, gibt es nichts, worauf man zurückgehen kann — **außer dem, was
diese Skripte geschrieben haben.**

## Was automatisch läuft

Zweimal täglich, 8:15 und 20:15 Uhr (`launchctl list | grep artcyc`).
Verpasste Läufe holt macOS beim Aufwachen nach.

Jeder Lauf schreibt an **zwei Orte**:

| Ort | Pfad |
|---|---|
| lokal (Hauptort) | `~/ArtCyc-Sicherungen/` |
| iCloud (Spiegel) | `…/CloudDocs/ArtCyc/Sicherungen/` |

Die letzten 30 bleiben liegen. Eine Sicherung ist ~380 kB.

**Protokoll:** `~/Library/Logs/artcyc-sicherung.log`

## Die vier Sicherungen hinter der Sicherung

**1. Totmann-Schaltung.** Jeder erfolgreiche Lauf schiebt einen Eintrag in
`public.expiries` um vier Tage vor. Läuft die Sicherung vier Tage nicht —
Mac aus, Skript kaputt, Token abgelaufen — mahnt das bestehende System per
Mail an info@artcyc.app. Ohne das merkt man einen toten Sicherungs-Job erst
dann, wenn man ihn braucht.

**2. Schwund-Wächter.** Nach jedem Lauf wird gegen die vorige Sicherung
gezählt. Sind irgendwo Zeilen verschwunden, kommt eine Mitteilung auf den
Bildschirm. Das ist der eigentliche Schutz gegen „wir zerschießen es selber":

- 11.12.2026 — Sportler zusammenführen verlor still Gruppen, Ziele, Programme
- 13.12.2026 — der Papierkorb-Purge riss per CASCADE lebende Trainings mit

Beide Male war das Löschen technisch korrekt. Nur wollte es niemand. Beide
Fälle hätte der Wächter am selben Tag gemeldet (nachgespielt und bestätigt).

**3. Rückspielprobe.** Eine Sicherung, die man nicht zurückspielen kann, ist
keine Sicherung. `--probe` spielt alles zurück und dreht es sofort wieder
zurück (Transaktion + rollback), vergleicht dabei eine Prüfsumme über den
gesamten Inhalt. Ändert nichts, beweist aber, dass die Sicherung passt.

**4. Wächter für fremde Übungen.** Zählt nach jedem Lauf Trainings und Ziele,
die an der Übung eines anderen Kontos hängen (`waechter_fremde_uebungen.sql`,
liest nur). Am 23.12.2026 waren es 142 Trainings, seitdem soll es null sein.
Sind es mehr, kommt eine Mitteilung auf den Bildschirm; die Zahlen stehen auch
in `bericht.json`. Was jünger als zwei Tage ist, zählt noch nicht mit.

## Befehle

Sicherung von Hand:
```bash
cd ~/Projects/artcyc && python3 -I scripts/sicherung.py
```

**Vor jedem Eingriff in echte Daten** (Migration, Löschaktion, Umhängen):
```bash
cd ~/Projects/artcyc && python3 -I scripts/sicherung.py --vor "was-ich-vorhabe"
```

Prüfen, ob die letzte Sicherung wirklich taugt:
```bash
cd ~/Projects/artcyc && python3 -I scripts/wiederherstellen.py --probe
```

Vorhandene Sicherungen zeigen:
```bash
cd ~/Projects/artcyc && python3 -I scripts/wiederherstellen.py --liste
```

Vor einem Löschen: was hängt dran?
```bash
cd ~/Projects/artcyc && python3 -I scripts/was-reisst-das-mit.py athletes
```

Eine Tabelle zurückspielen (fragt nach, will ein getipptes JA):
```bash
cd ~/Projects/artcyc && python3 -I scripts/wiederherstellen.py --echt --tabelle goals
```

## Was in einer Sicherung liegt

| Datei | Inhalt |
|---|---|
| `daten.json.gz` | alle Daten, jede Spalte als Text von Postgres selbst geschrieben |
| `aufbau.sql` | Tabellen, Schlüssel, Indizes, Funktionen, Trigger, RLS-Regeln, pg_cron |
| `aufbau.json` | dasselbe als Daten, inkl. Spaltenplan fürs Zurückspielen |
| `bericht.json` | Zeilenzahlen, Vollständigkeit, gemeldeter Schwund |

Gesichert werden alle 42 Tabellen in `public` **plus `auth.users`** — ohne
die Konten nützen die Daten wenig.

## Zwei Dinge, die beim Bauen hochkamen

**Der Umweg über JSON ist nicht verlustfrei.** Erster Anlauf holte die Daten
als JSON-Werte. Dabei wurde aus `{7.0,7.5}` in `uci_exercises.takt_scale` ein
`[7, 7.5]` — die Nachkommastelle weg. Die Rechnung stimmt zwar weiter, aber
eine Sicherung soll zeichengenau sein, sonst merkt man beim nächsten Mal
nicht, ob etwas Echtes verloren ging. Jetzt schreibt Postgres jede Spalte
als Text und liest denselben Text zurück — beide Richtungen sind Postgres'
eigene Funktionen.

**Berechnete Spalten lassen sich nicht einfügen.** `ski_contacts.name_key`,
`ski_votes.name_key` und `auth.users.confirmed_at` füllt Postgres selbst und
weist jeden Einfügeversuch ab. Sie werden mitgesichert, aber beim
Zurückspielen ausgelassen.

Beides fiel nur auf, weil die Rückspielprobe lief. Darum gibt es sie.

## Was macOS blockiert

Hintergrund-Aufträge kommen nur eingeschränkt an iCloud Drive (TCC). Der
erste automatische Lauf schrieb die Dateien zwar, scheiterte aber beim
Auflisten des Ordners. Deshalb liegt der Hauptort lokal und iCloud ist nur
der Spiegel — das Spiegeln darf fehlschlagen, ohne die Sicherung zu
gefährden.

Soll der Spiegel ganz zuverlässig sein, braucht `/bin/zsh` einmal
**Vollen Festplattenzugriff** in den Systemeinstellungen unter
Datenschutz & Sicherheit. Nötig ist das nicht.
