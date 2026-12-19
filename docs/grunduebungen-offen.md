# Grundübungen — was noch fehlt

Stand 18.12.2026. Erhoben, nicht angelegt: welche Nummern zu einem
Trainerwort gehören, ist Fachwissen. Ruben hakt ab, dann wird gebaut.

Anlass: „Du musst noch mal den ganzen Grundübungen dann auch drüber gehen,
dass du wohl nicht alle erkannt hast. Lenkerdrehung gibt's auch ne
Grundübung."

## Die Lage ist besser als gedacht

Von 66 offenen Namen in den Rückmeldungen:

| | Namen |
|---|---|
| **erledigt die Vorab-Runde** (Name wortgleich mit einer Übung) | 8 |
| **brauchen KEINE Grundübung** (Name trifft genau eine Nummer) | ~20 |
| **ein Dach wäre sinnvoll** | 3 |
| **braucht Rubens Wort** | 3 |

## Brauchen keine Grundübung: die Übergänge

Die zehn „Übergang …"-Namen treffen jeweils genau eine Nummer. Entscheidend
dabei, und erst beim Nachsehen aufgefallen:

```
1291a  Übergang Kehrlenkersitzsteiger Standsteiger
1291b  Übergang Standsteiger Kehrlenkersitzsteiger   ← Gegenrichtung
```

Das sind **zwei verschiedene Übungen**, kein Ausführungspaar wie HR./R.
Deshalb hat die automatische Ableitung dort zu Recht keine Grundübung
gebildet — ein Dach darüber würde Hin- und Rückweg zusammenwerfen.

## Dächer, die sich lohnen

### 1. Lenkerstanddrehung — 10 Rückmeldungen

Acht Nummern, alle 2er, Familie 2358:

| Nummer | Name | Punkte |
|---|---|---|
| 2358c | Lenkerstanddrehung ½-fach / Dornenstand | 5,9 |
| 2358d | Lenkerstanddrehung 1-fach / Dornenstand T | 6,7 |
| 2358e | Lenkerstanddrehung 1½-fach / Dornenstand T | 7,5 |
| 2358f | Lenkerstanddrehung 2-fach / Dornenstand T | 8,3 |
| 2358i | Lenkerstanddrehung aus Reitsitz ½-fach | 6,7 |
| 2358j | Lenkerstanddrehung aus Reitsitz 1-fach T | 7,5 |
| 2358k | Lenkerstanddrehung aus Reitsitz 1½-fach T | 8,3 |
| 2358l | Lenkerstanddrehung aus Reitsitz 2-fach T | 9,1 |

⚠️ **Nicht** dazu gehören `2358a/b/g/h` — das ist der *Lenkerstand* ohne
Drehung, dieselbe Nummernfamilie, andere Übung. Wieder der Beleg dafür,
dass der Zahlenstamm als Gruppierung nicht taugt.

**Offen:** Gehören die vier „aus Reitsitz" mit hinein, oder sind das für
dich zwei verschiedene Grundübungen?

### 2. Frontlenkerstanddrehung

Eigene Übung, nicht dasselbe wie oben. In zwei Disziplinen:
* 1er: `1104i` bis `1104p` (8 Nummern)
* 2er: `2070g` bis `2070n` plus die `…a`-Varianten (16 Nummern)

**Offen:** ein Dach je Disziplin, oder eines über beide?

### 3. Salto — 2 Rückmeldungen

Drei Nummern, zwei Disziplinen:

| Nummer | Name | Punkte |
|---|---|---|
| 1301n | Kehrlenkerstand Salto rw. gehockt | 11,1 |
| 1301q | Frontlenkerstand Salto rw. gehockt | 11,1 |
| 2250a | Kehrlenkerstand Salto rw. gehockt (2er) | 12,1 |

## Braucht Rubens Wort

**„Lenkerdrehung" (4 Rückmeldungen)** — steht so nicht im Reglement. Meinst
du damit die Lenkerstanddrehung von oben, oder etwas anderes?

**„Sprung" (5 Rückmeldungen)** — es gibt Drehsprung, Drehscherensprung,
Kehrhangscherensprung, Grätschsprung. Ein Dach „Sprung" über alle wäre so
grob, dass es nichts mehr aussagt. Lieber je Rückmeldung zuordnen?

**„Rückwärtsserie" (2 Rückmeldungen)** — kommt im Reglement nicht vor. Ein
Trainingsbegriff ohne Entsprechung. Als Grundübung anlegen, oder bleibt es
Freitext?

## Wie ein Dach angelegt wird

Als Migration, nicht aus der App — `base_exercises` ist nur lesbar, und ein
Trigger weist Nummern ab, die nicht im Reglement stehen:

```sql
insert into base_exercises (code, name_de, discipline, kind)
values ('B-2er-lenkerstanddrehung', 'Lenkerstanddrehung', '2er', 'dach');

insert into base_exercise_members (base_code, uci_code) values
  ('B-2er-lenkerstanddrehung', '2358c'),
  ('B-2er-lenkerstanddrehung', '2358d');
  -- …
```

Danach erscheint die Grundübung von selbst: im Picker zum Anlegen, in den
Zuordnungs-Vorschlägen, und ihr Feedback im Block „Allgemein zu …" bei
jeder zugehörigen Variante.

Siehe Memory `artcyc-grunduebungen` für die Entscheidungen von damals.

---

## Stand 18.12.2026 abends — erledigt

**Namensliste je Grundübung** (`base_exercises.aliases`). Umgangssprachliche
Namen haben jetzt einen Ort. Ruben: *„Lenkerdrehung gibt es gar nicht als
Übung. Das ist von Lenkerstanddrehung, Grundübung. Das musst du irgendwie
verbinden."*

Vier neue Dächer für die Drehungen (die bestehenden fassten nur die
Standvarianten HR./R./S/8):

| Dach | Mitglieder | Namensliste |
|---|---|---|
| `B-1er-frontlenkerstanddrehung` | 1104i–p | lenkerdrehung, lenkerstanddrehung |
| `B-2er-frontlenkerstanddrehung` | 2070g–ja | — |
| `B-2er-gg-runde-frontlenkerstanddrehung` | 2070k–na | — |
| `B-2er-lenkerstanddrehung-dornenstand` | 2358c–l | — |

Alle 32 Reglement-Übungen mit „Lenkerstanddreh" im Namen stehen damit unter
einem Dach.

⚠️ Die 1er- und 2er-Varianten sind **getrennt**, auf Rubens Ansage:
*„auf 2er bezogen ist das eine andere Grundübung."* Nur die 1er trägt
„Lenkerdrehung".

**Wirkung auf die code-losen Rückmeldungen:** 16 von 66 Namen sind jetzt
eindeutig zuordenbar (vorher 8), das sind 97 von 170 Rückmeldungen. Die
Namensliste allein brachte 13 davon („Lenkerstanddrehung" 9×,
„Lenkerdrehung" 4×).

### Weiter offen

Die restlichen 50 Namen. Darunter weiterhin die Fragen von oben
(„aus Reitsitz", „Sprung" als Dach, „Rückwärtsserie").

---

## Stand 19.12.2026 — Rubens Antworten

**„Sprung" = immer Maute-Sprung.** Seine Übung trägt 1104o
(Frontlenkerstanddrehung 1-½fach aus Reitsitz). Als Namensliste an
`B-1er-frontlenkerstanddrehung`: `sprung`, `maute-sprung`, `maute sprung`,
`mautesprung`.

⚠️ `sprung` ist Rubens Sprachgebrauch, nicht der des Reglements. Schreibt ein
anderer Nutzer „Sprung" und meint den Drehsprung, bekommt er den falschen
Vorschlag — aber nur einen Vorschlag, keine Automatik.

**„Rückwärtsserie"** ist ein Trainingsbegriff ohne Reglement-Entsprechung:
*„Einbein rw frh. Damensitz und dornbestand alles eine Serie quasi."*
Neues Dach `B-1er-rueckwaertsserie` (kind = `dach`, nicht `ausfuehrung`),
15 Mitglieder, alle Varianten auf Rubens Ansage:

| Gruppe | Nummern |
|---|---|
| Reitsitzsteiger rw. einb. | 1202e–h |
| Damensitz | 1012a–d, 1013a–b |
| Dornenstand | 1046a–e |

**Wirkung:** 19 von 66 Namen sind jetzt eindeutig zuordenbar (gestern 16,
vorgestern 8).

### Weiter offen

Die restlichen 47 Namen. Die drei Fragen von oben sind damit alle beantwortet.
