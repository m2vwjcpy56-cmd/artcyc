-- Merkzettel für die tägliche Modell-Prüfung (`model-check`).
--
-- Zweck ist allein, nicht jeden Tag dieselbe Mail zu schicken: gespeichert
-- wird, welche Modelle beim letzten Mal fehlten und wann gemeldet wurde.
--
-- Bewusst eine eigene Tabelle statt `app_notices`: dort stehen Hinweise, die
-- den NUTZERN in der App angezeigt werden. Ein Buchhaltungs-Eintrag hätte dort
-- nichts zu suchen und wäre womöglich als Banner aufgetaucht.
--
-- Niemand ausser der Function liest hier: keine Rechte für `authenticated`
-- oder `anon`, und RLS an, damit auch ein späterer, versehentlicher GRANT
-- nichts freigibt.

create table if not exists public.llm_model_state (
  key          text primary key,
  fehlend      text not null default '',
  gemeldet_am  date,
  geprueft_am  timestamptz not null default now()
);

alter table public.llm_model_state enable row level security;

revoke all on public.llm_model_state from authenticated, anon;

comment on table public.llm_model_state is
  'Merkzettel von model-check: welche KI-Modelle zuletzt fehlten und wann gemeldet wurde. Nur die Edge-Function schreibt hier.';

-- Zeitplan: taeglich 07:20 UTC, kurz nach der Ablauf-Erinnerung (07:00), damit
-- nicht zwei Mails gleichzeitig eintreffen. Der Aufruf traegt den Anon-Key
-- (oeffentlich) und `x-cron-secret` aus dem Secret MODEL_CHECK_SECRET —
-- derselbe Weg wie bei `expiry-reminder`.
--
-- Hier steht bewusst nur der Kommentar und nicht der Befehl: In der Datei
-- stuenden sonst Anon-Key und Geheimnis im Klartext im Repo. Eingerichtet am
-- 11.12.2026 ueber den SQL-Editor; nachzusehen mit
--   select jobname, schedule from cron.job;
