-- Probe der Einladungs-Funktionen gegen die echte Gruppe, in einer Transaktion
-- mit ROLLBACK: danach ist nichts angelegt und nichts geaendert.
--
-- Alle Ergebnisse landen in einer temporaeren Tabelle, weil die Management-API
-- nur das LETZTE Ergebnis zurueckgibt — und ein `raise notice` gar nicht.
begin;

create temp table probe (nr int, was text, ergebnis text) on commit drop;
-- Die Probe laeuft unter der Rolle `authenticated`; die darf auf die
-- temporaere Tabelle nur schreiben, wenn man es ihr erlaubt.
grant insert, select on probe to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"339bfe2b-e0c5-4a1b-8a94-d44d2c0cb3d4","role":"authenticated"}';

-- 1. Leitung legt an: zwei gueltige Adressen, eine kaputte.
insert into probe
select 1, 'angelegt: ' || out_email, 'Token ' || length(out_token) || ' Zeichen, Gruppe ' || out_group
  from public.create_group_invites(
    'd6a8d74c-08e9-4b1c-9c6c-42bf9cc0da37'::uuid,
    array['Test.Eins@example.org', 'zwei@example.org', 'keine-adresse'],
    'sportler');

-- 2. Was der Eingeladene sieht.
insert into probe
select 2, 'info fuer Eingeladenen',
       'Gruppe=' || coalesce(i.out_group,'-') || ' Adresse=' || coalesce(i.out_email,'-')
       || ' Rolle=' || coalesce(i.out_role,'-') || ' Status=' || coalesce(i.out_status,'-')
       || ' Einlader=' || coalesce(nullif(i.out_inviter,''),'(ohne Name)')
  from public.group_invite_info(
    (select token from public.group_invites
      where group_id = 'd6a8d74c-08e9-4b1c-9c6c-42bf9cc0da37'
        and email = 'test.eins@example.org')) i;

-- 3. Dieselbe Adresse nochmal: dieselbe Zeile, keine zweite, kein Fehler.
insert into probe
select 3, 'nochmal eingeladen: ' || out_email, 'kein Fehler'
  from public.create_group_invites(
    'd6a8d74c-08e9-4b1c-9c6c-42bf9cc0da37'::uuid,
    array['test.eins@example.org'], 'trainer');

insert into probe
select 4, 'Zeilen insgesamt', count(*)::text || ' (erwartet 2 — die kaputte Adresse faellt raus)'
  from public.group_invites where group_id = 'd6a8d74c-08e9-4b1c-9c6c-42bf9cc0da37';

insert into probe
select 5, 'Rolle nach dem zweiten Mal', role || ' (erwartet trainer)'
  from public.group_invites
 where group_id = 'd6a8d74c-08e9-4b1c-9c6c-42bf9cc0da37' and email = 'test.eins@example.org';

-- Die Token VOR dem Rollenwechsel sichern: als Fremder sieht man die Zeilen
-- wegen RLS gar nicht, und die Proben 7 und 8 haetten nur geprueft, dass ein
-- leerer Token unbekannt ist (genau das ist beim ersten Lauf passiert).
create temp table token_merk (was text, tok text) on commit drop;
grant select on token_merk to authenticated;
insert into token_merk
select 'zwei', token from public.group_invites
 where group_id = 'd6a8d74c-08e9-4b1c-9c6c-42bf9cc0da37' and email = 'zwei@example.org';
-- Auch das fremde Profil VOR dem Rollenwechsel merken, aus demselben Grund.
insert into token_merk
select 'fremdes_profil', id::text from public.athletes
 where auth_user_id is not null limit 1;

-- 6. Ein Fremder darf NICHT einladen.
do $$
begin
  perform set_config('request.jwt.claims',
    '{"sub":"00000000-0000-4000-8000-000000000999","role":"authenticated"}', true);
  begin
    perform public.create_group_invites(
      'd6a8d74c-08e9-4b1c-9c6c-42bf9cc0da37'::uuid, array['boese@example.org'], 'trainer');
    insert into probe values (6, 'Fremder laedt ein', 'DURCHGELASSEN — FEHLER');
  exception when others then
    insert into probe values (6, 'Fremder laedt ein', 'abgewiesen: ' || sqlerrm);
  end;
end $$;

-- 7. Ein Fremder mit GUELTIGEM Token darf kein fremdes Sportlerprofil in die
--    Gruppe schieben — sonst koennte er dessen Rueckmeldungen mitlesen.
do $$
declare tok text; fremd uuid;
begin
  select t.tok into tok from token_merk t where t.was = 'zwei';
  select t.tok::uuid into fremd from token_merk t where t.was = 'fremdes_profil';
  insert into probe values (0, 'Vorbedingung 7',
    'Token ' || coalesce(length(tok)::text,'NULL') || ' Zeichen, fremdes Profil ' ||
    coalesce(fremd::text,'NULL'));
  begin
    perform public.accept_group_invite(tok, fremd);
    insert into probe values (7, 'fremdes Profil annehmen', 'DURCHGELASSEN — FEHLER');
  exception when others then
    insert into probe values (7, 'fremdes Profil annehmen', 'abgewiesen: ' || sqlerrm);
  end;
end $$;

-- 8. Rolle 'sportler' ohne Profil annehmen → muss scheitern, sonst entsteht
--    wieder ein stilles Mitglied ohne Profil.
do $$
declare tok text;
begin
  select t.tok into tok from token_merk t where t.was = 'zwei';
  begin
    perform public.accept_group_invite(tok, null);
    insert into probe values (8, 'Sportler ohne Profil', 'DURCHGELASSEN — FEHLER');
  exception when others then
    insert into probe values (8, 'Sportler ohne Profil', 'abgewiesen: ' || sqlerrm);
  end;
end $$;

-- 9. Unbekannter Token.
insert into probe
select 9, 'unbekannter Token', coalesce(out_status, '-') from public.group_invite_info('gibtesnicht');

select nr, was, ergebnis from probe order by nr;

rollback;
