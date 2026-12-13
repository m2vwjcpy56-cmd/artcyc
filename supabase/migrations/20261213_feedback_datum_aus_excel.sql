-- 13.12.2026 — Rückmeldungs-Datum für die letzten 48 Einträge aus der Excel nachgetragen.
--
-- Vorgeschichte: `given_on` kam nachträglich dazu (default CURRENT_DATE), deshalb trugen alle
-- Altzeilen den Migrationstag 11.12.2026. 20261211_feedback_datum_zurueck.sql holte 125 Daten
-- aus `created_at` zurück; für 48 Zeilen blieb der Importtag stehen, weil der Seed
-- (docs/feedback-import-seed.sql) für sie kein Datum hatte.
--
-- Der Grund dafür steckte in der Quelldatei selbst: in
-- "Feedback_Dokumentation_Optimierte_Förderung_Kompakt-Version_2024.xlsx"
-- steht die Startzeit in ZWEI Formaten — 130 Zeilen als echter Excel-Datumswert,
-- 48 Zeilen als Text im US-Format (z. B. "1.20.24 23:13:53" = 20.01.2024).
-- Der Seed hat nur das erste Format gelesen.
--
-- Zuordnung: je Zeile über Sportler + Fehlerbild (alle 48 eindeutig).
-- Sicherung der Ausgangslage liegt in public.feedback_datum_backup_20261211 (173 Zeilen).

update public.feedback_entries f
   set given_on = v.d
  from (values
  ('42a72a9d-0438-476a-b3bc-40ce12241ce5'::uuid, date '2024-01-20'),
  ('779e693f-2a4a-460a-b239-edf4ebe307b5'::uuid, date '2024-01-27'),
  ('6527b9fc-374b-4028-9f9d-7d63fa38b6c3'::uuid, date '2024-02-18'),
  ('df858047-1aec-43ef-941a-8e23ac01268a'::uuid, date '2024-02-18'),
  ('067de180-a004-46a0-b490-551a48fbbd20'::uuid, date '2024-02-18'),
  ('e3ff4f0f-337a-4192-a146-ad249abcf25c'::uuid, date '2024-02-18'),
  ('3f96db27-2040-442d-86b5-c8d452aeab5b'::uuid, date '2024-02-18'),
  ('f8bc8474-0959-426c-91b5-6c5b3e78c07f'::uuid, date '2024-02-18'),
  ('2cdd97f9-3b48-430f-9725-372611d98d66'::uuid, date '2024-02-18'),
  ('febcfc7d-d510-467f-831b-f2a5ebfd5951'::uuid, date '2024-02-18'),
  ('ff373bc2-17b6-4a67-95a8-ed14cbad733c'::uuid, date '2024-02-18'),
  ('5f2f1734-e494-45b2-a47f-2c4fedeea212'::uuid, date '2024-05-13'),
  ('bf4564a4-e15f-42a5-a381-22f646bba10b'::uuid, date '2024-05-21'),
  ('1298f901-2af5-4f63-9ae4-78ea627a2b9c'::uuid, date '2024-05-21'),
  ('1403ab66-df7e-43dd-be5a-02b051ea8b69'::uuid, date '2024-05-21'),
  ('d900b2f3-8854-4d48-b974-ede879f07558'::uuid, date '2024-05-27'),
  ('0993f95a-ca88-42a6-a064-5c794bbd03d4'::uuid, date '2024-06-22'),
  ('6851648b-8914-4742-b929-dd44d0db3762'::uuid, date '2024-06-26'),
  ('c7428d78-2602-4a86-9196-8092dd773467'::uuid, date '2024-06-26'),
  ('ca131031-b72f-4a4e-a996-4db5cbd3c1d6'::uuid, date '2024-06-26'),
  ('e92ece9a-ded9-40f5-b957-e7e4da2d5ac8'::uuid, date '2024-07-20'),
  ('b3cdfd60-fa7a-4fb1-9afc-a15a82a2a4d5'::uuid, date '2024-07-23'),
  ('f19bffef-ea84-4d72-a407-cfa486924335'::uuid, date '2024-07-23'),
  ('77ed7bbf-f37a-4901-b4d2-f89df05cf0af'::uuid, date '2024-07-23'),
  ('530473f3-a163-43fa-915d-3e351a855832'::uuid, date '2024-07-23'),
  ('71988cae-55c2-42aa-a07f-807047ad73e4'::uuid, date '2024-07-25'),
  ('01fe7184-e2f7-4db8-85e5-bc61719c5036'::uuid, date '2024-08-22'),
  ('d3705529-ef21-48f2-8673-13ce16733561'::uuid, date '2024-08-22'),
  ('75a41b8b-b91b-40bd-a964-13c4952234ac'::uuid, date '2024-09-18'),
  ('cfb86beb-98ab-4d38-bace-c31e9c23e467'::uuid, date '2024-10-20'),
  ('b18fe429-6998-4ab3-8b4c-6eac4d71a464'::uuid, date '2024-11-19'),
  ('3776ccc7-38c1-4f9f-b1e6-0884874480b3'::uuid, date '2024-11-19'),
  ('c47923c5-fd5c-438a-9865-44ebc00ae46c'::uuid, date '2024-11-19'),
  ('5d7ddff4-1372-4c95-9aa9-93e522e84048'::uuid, date '2024-11-19'),
  ('759cb026-517c-46ec-a959-648de0446c02'::uuid, date '2024-11-19'),
  ('fe28ab38-783f-429d-873b-ddb9dfd88571'::uuid, date '2025-05-26'),
  ('4ac15be4-493c-413c-8f1c-2325d53544c4'::uuid, date '2025-05-26'),
  ('6a64be83-89df-4b34-b083-4f414d02753d'::uuid, date '2025-06-23'),
  ('0c8722c3-e4de-48af-96ba-9e44604bffbe'::uuid, date '2025-06-27'),
  ('e6973c23-cfa2-46f2-8dec-155bdd39ae88'::uuid, date '2025-06-27'),
  ('040020dc-caba-46d3-b0f4-cac05e2a8da6'::uuid, date '2025-07-30'),
  ('5b685de4-22bc-4657-8a87-ca086fadff81'::uuid, date '2025-10-15'),
  ('24446cd9-20d5-4473-a68c-72b914a40dda'::uuid, date '2025-10-21'),
  ('a906f199-e095-476e-82d9-c29132fa55c6'::uuid, date '2025-10-21'),
  ('b828c5e1-4f43-40e1-b5fd-7c5e903fa9af'::uuid, date '2025-10-21'),
  ('ddfc5dab-58c6-4638-80e1-e53947ab50fb'::uuid, date '2025-10-21'),
  ('a4836451-abf4-4193-9ae7-492b641ce432'::uuid, date '2025-11-19'),
  ('e3957423-a67f-497e-a63f-61dc90e0585e'::uuid, date '2025-11-19')
       ) as v(id, d)
 where f.id = v.id
   and f.given_on = date '2026-12-11';

-- Ergebnis: 173 von 173 Rückmeldungen tragen ein echtes Datum (20.12.2023 – 18.06.2026),
-- keine mehr auf dem Importtag.
