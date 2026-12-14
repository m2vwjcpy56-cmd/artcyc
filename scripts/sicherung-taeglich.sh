#!/bin/zsh
# Täglicher Sicherungslauf. Wird von launchd gestartet
# (~/Library/LaunchAgents/app.artcyc.sicherung.plist).
#
# Protokoll: ~/Library/Logs/artcyc-sicherung.log
# Schlägt der Lauf fehl, kommt eine Mitteilung auf den Bildschirm — und
# wenn das auch untergeht, mahnt nach vier Tagen die Totmann-Schaltung
# per Mail an info@artcyc.app.

PROTOKOLL="$HOME/Library/Logs/artcyc-sicherung.log"
REPO="$HOME/Projects/artcyc"

{
  echo ""
  echo "===== $(date '+%Y-%m-%d %H:%M:%S') ====="
  cd "$REPO" || { echo "Repo nicht gefunden: $REPO"; exit 1; }
  /usr/bin/python3 -I scripts/sicherung.py
} >> "$PROTOKOLL" 2>&1

STAND=$?

if [ $STAND -ne 0 ]; then
  echo "FEHLGESCHLAGEN (Code $STAND)" >> "$PROTOKOLL"
  /usr/bin/osascript -e 'display notification "Die tägliche Datensicherung ist fehlgeschlagen. Protokoll: ~/Library/Logs/artcyc-sicherung.log" with title "ArtCyc" subtitle "Sicherung fehlgeschlagen" sound name "Basso"' 2>/dev/null
fi

# Protokoll kurz halten: die letzten 2000 Zeilen reichen.
if [ -f "$PROTOKOLL" ]; then
  /usr/bin/tail -n 2000 "$PROTOKOLL" > "$PROTOKOLL.neu" && mv "$PROTOKOLL.neu" "$PROTOKOLL"
fi

exit $STAND
