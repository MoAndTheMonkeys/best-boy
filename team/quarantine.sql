begin;
do $$
begin
 if current_setting('bestboy.isolated_restore',true) is distinct from current_database() then
  raise exception 'Specify the isolated restore target explicitly';
 end if;
end $$;
truncate public.auth_devices, public.auth_sessions, public.auth_flows, bestboy.links, bestboy.joins, bestboy.receipts;
update bestboy.people set active=false, admin=false;
delete from bestboy.project_people;
delete from bestboy.readers;
update bestboy.cards set assignee=null, audience='named', revision=revision+1;
update bestboy.members set active=false, role='guest';
commit;
