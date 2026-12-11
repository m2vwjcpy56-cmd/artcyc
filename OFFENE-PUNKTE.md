# Offene Punkte — Stand 12.12.2026

## Heute: Hannahs Datenverlust

Hannah meldete, beim Protokollieren am Stück verschwinden manchmal Daten.
Zwei verschiedene Ursachen, beide gefunden und behoben:

1. **Web — „online" heißt nicht „angekommen".** Der Offline-Zweig fragt
   `navigator.onLine`. In einer Halle mit einem Balken ist der Browser nicht
   offline, er verliert nur jede Anfrage. Der Schreibfehler landete dann in
   einem `console.warn`, danach holte die App den Serverstand und der Eintrag
   war weg — still und endgültig. Jetzt wartet er in der Outbox, bleibt
   sichtbar und wird automatisch nachgetragen. **Live.**
2. **Native App — Rückmeldungen hatten keine Warteschlange.** Als einzige
   Datenart. Schlug das Speichern fehl, schloss sich das Blatt trotzdem.
   Jetzt wie Trainings und Programme: lokal da, Nachtrag per Upsert.
   **In Build 275.**

Was Hannah davon merkt: nichts verschwindet mehr, und wenn die Verbindung
klemmt, steht es als Hinweis da statt als Lücke.

## Von dir zu prüfen — kann ich nicht

- **Einladungs-Link am iPhone.** Aus Mail oder Nachrichten antippen, nicht in
  Safari einfügen — eingefügt greift der Direktsprung nie.
  `https://artcyc.app/web?einladung=04c15944cad74bd3b076c3139121c1726a87a4d188af42cf86e652d3a7824f35`
- **Foto-Scan eines echten Wertungsbogens.**
- **„Was häufig auffällt" nach dem Neuladen** — jetzt mit echten Daten über
  drei Jahre. Taugt der Text?

## Entscheidung von dir

- **Video selbst hochladen** — von dir vertagt, als Notiz abgelegt.
- **Die 48 Rückmeldungen ohne Datum** — du schaust, ob Dieters Original-Excel
  doch eines hat. Sonst bleiben sie auf dem Importtag.
- **Schritt-für-Schritt beim Trainingsdurchlauf** — die Maske fragt jetzt nur
  noch Datum und Programm (wie nativ). Ein echter Assistent lohnt nicht, weil
  es derselbe Editor wie beim Wettkampf ist. Mein Rat: so lassen.

## Wartet auf die nächste App-Store-Version

- **Code-Spalten-Riegel.** `join_code` und `claim_code` darf ich erst
  entziehen, wenn keine alte App mehr draußen ist. Am 11.12. einmal zu früh
  gemacht — du hast keine Gruppe mehr gesehen.

## Backlog

- „Alles freigeben"-Schalter für Gruppen (Datenmodell steht, Oberfläche fehlt)
- Zielstufe „im Ablauf"
- Store-Texte cs/ja ungeprüft, neue Screenshots zur nächsten Einreichung
- Google Play: 12 Tester × 14 Tage
- Logo-Richtung
