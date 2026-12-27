alter default privileges revoke execute on functions from public;
create schema bestboy;
revoke all on schema bestboy from public;
grant usage on schema bestboy to bestboy_app;
set search_path = pg_catalog, bestboy;
create table bestboy.people(
 id text primary key, name text not null, account text not null default '',
 admin boolean not null default false, active boolean not null default true
);
create table bestboy.teams(
 id text primary key default gen_random_uuid(), name text not null, change bigint not null default 1
);
create unique index teams_name on bestboy.teams(lower(name));
create table bestboy.members(
 team text references bestboy.teams(id), person text references bestboy.people(id),
 role text not null check(role in ('lead','member','guest')), active boolean not null default true,
 primary key(team,person)
);
create index members_person on bestboy.members(person);
create table bestboy.links(
 digest bytea primary key, team text not null references bestboy.teams(id), role text not null check(role in ('lead','member','guest')),
 issuer text not null references bestboy.people(id), expires timestamptz not null default now()+interval '7 days',
 unique(team,role)
);
create table bestboy.joins(
 team text references bestboy.teams(id), person text references bestboy.people(id),
 role text not null check(role in ('lead','member','guest')), asked timestamptz not null default now(), primary key(team,person)
);
create table bestboy.projects(
 team text references bestboy.teams(id), id text default gen_random_uuid(), name text not null, primary key(team,id)
);
create unique index projects_name on bestboy.projects(team,lower(name));
create table bestboy.project_people(
 team text, project text, person text, primary key(team,project,person),
 foreign key(team,project) references bestboy.projects(team,id), foreign key(team,person) references bestboy.members(team,person)
);
create table bestboy.cards(
 team text not null, id text default gen_random_uuid(), revision integer not null default 1, project text not null,
 origin text, kind text not null check(kind in ('task','decision','call','waiting','reminder')),
 lane text not null default 'now' check(lane in ('now','doing','waiting','review','later','done')),
 title text not null, body text, next text, brief jsonb, answers jsonb not null default '[]', answer text, link text, due text,
 priority text not null default 'Normal' check(priority in ('Normal','Medium','High','Red flag')),
 steward text not null, assignee text, audience text not null default 'named' check(audience in ('named','project','team')),
 created timestamptz not null default now(), done_at timestamptz,
 primary key(team,id), unique(team,steward,origin),
 foreign key(team,project) references bestboy.projects(team,id),
 foreign key(team,steward) references bestboy.members(team,person), foreign key(team,assignee) references bestboy.members(team,person)
);
create table bestboy.readers(
 team text, card text, person text, primary key(team,card,person),
 foreign key(team,card) references bestboy.cards(team,id) on delete cascade, foreign key(team,person) references bestboy.members(team,person)
);
create table bestboy.parks(
 team text, card text, person text, until timestamptz not null, primary key(team,card,person),
 foreign key(team,card) references bestboy.cards(team,id) on delete cascade, foreign key(team,person) references bestboy.members(team,person)
);
create table bestboy.notes(
 team text, card text, id text default gen_random_uuid(), person text not null, said text, shared boolean not null default false,
 at timestamptz not null default clock_timestamp(), body text not null, re text, primary key(team,card,id),
 foreign key(team,card) references bestboy.cards(team,id) on delete cascade, foreign key(team,person) references bestboy.members(team,person)
);
create table bestboy.receipts(
 person text, request text, digest bytea not null, result jsonb not null, at timestamptz not null default now(), primary key(person,request)
);
create table bestboy.audit(
 seq bigint generated always as identity primary key, at timestamptz not null default clock_timestamp(),
 actor text not null, action text not null, team text, card text, subject text, detail jsonb
);

create function bestboy.refuse() returns void language plpgsql set search_path=pg_catalog,bestboy,pg_temp as $$
begin raise exception 'Forbidden'; end $$;
create function bestboy.stale() returns void language plpgsql set search_path=pg_catalog,bestboy,pg_temp as $$
begin raise exception using errcode='P0002'; end $$;

create function bestboy.seen(t text,a text) returns table(card text,rights text)
language sql stable set search_path=pg_catalog,bestboy,pg_temp as $$
 select c.id,case when c.steward=a or m.role='lead' then 'all' when c.assignee=a then 'work' else 'read' end
 from members m join people p on p.id=m.person join cards c on c.team=m.team
 where m.team=t and m.person=a and m.active and p.active and (
  c.steward=a or c.assignee=a or c.id in (select r.card from readers r where r.team=t and r.person=a)
  or (m.role<>'guest' and (c.audience='team'
   or (c.audience='project' and c.project in (select x.project from project_people x where x.team=t and x.person=a)))))
$$;

create function bestboy.card_list(t text,a text,only_from text) returns jsonb
language sql stable set search_path=pg_catalog,bestboy,pg_temp as $$
 with mine as materialized (
  select c.*,s.rights from seen(t,a) s join cards c on c.team=t and c.id=s.card
  where (only_from is null or c.steward=only_from) and (c.done_at is null or c.done_at>now()-interval '30 days'
   or (c.steward=a and c.origin is not null))
 ),
 told as (
  select n.card,jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id',n.id,'by',jsonb_build_object('id',p.id,'name',p.name),
   'said',n.said,'at',n.at,'text',n.body,'re',n.re,'shared',case when n.shared and n.person=a then true end)) order by n.at,n.id) as story
  from notes n join people p on p.id=n.person where n.team=t and n.card in (select id from mine) group by n.card
 ),
 shown as (
  select r.card,jsonb_agg(jsonb_build_object('id',p.id,'name',p.name) order by p.name,p.id) as readers
  from readers r join people p on p.id=r.person where r.team=t and r.card in (select id from mine where rights='all') group by r.card
 )
 select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
  'id',c.id,'revision',c.revision,'origin',case when c.steward=a then c.origin end,'project',j.name,'kind',c.kind,'lane',c.lane,
  'title',c.title,'body',c.body,'next',c.next,'brief',c.brief,'answers',c.answers,'answer',c.answer,'link',c.link,'due',c.due,
  'priority',c.priority,'steward',jsonb_build_object('id',s.id,'name',s.name),
  'assignee',case when w.id is not null then jsonb_build_object('id',w.id,'name',w.name) end,
  'audience',c.audience,'readers',coalesce(shown.readers,'[]'),'parkedUntil',case when only_from is null then k.until end,'created',c.created,'doneAt',c.done_at,
  'rights',c.rights,'story',coalesce(told.story,'[]'))) order by c.created,c.id),'[]')
 from mine c join projects j on j.team=t and j.id=c.project join people s on s.id=c.steward left join people w on w.id=c.assignee
 left join told on told.card=c.id left join shown on shown.card=c.id left join parks k on k.team=t and k.card=c.id and k.person=a
$$;

create function bestboy.snapshot(t text,a text) returns jsonb
language sql stable set search_path=pg_catalog,bestboy,pg_temp as $$
 with me as (select role from members where team=t and person=a and active),
 seen as materialized (select c.* from seen(t,a) s join cards c on c.team=t and c.id=s.card),
 known as (select steward as id from seen union select assignee from seen union select a
   union select r.person from readers r join seen c on r.team=t and r.card=c.id where c.steward=a)
 select jsonb_build_object('change',(select change::text from teams where id=t),'role',me.role,
  'projects',coalesce((select jsonb_agg(jsonb_build_object('id',j.id,'name',j.name,'people',case when me.role='lead' or
     exists(select from project_people y where y.team=t and y.project=j.id and y.person=a) or
     exists(select from seen y where y.project=j.id and y.steward=a and y.audience='project')
     then array(select x.person from project_people x where me.role<>'guest' and x.team=t and x.project=j.id order by x.person) else '{}' end) order by j.name,j.id)
    from projects j where j.team=t and (j.id in (select project from seen)
     or exists(select from project_people x where x.team=t and x.project=j.id and x.person=a))),'[]'),
  'people',coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id',p.id,'name',p.name,
     'account',case when me.role<>'guest' then p.account end,'role',m.role)) order by p.name,p.id)
    from members m join people p on p.id=m.person where m.team=t and m.active and p.active
     and (me.role<>'guest' or p.id in (select id from known))),'[]'),
  'asking',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'account',p.account,'role',q.role) order by q.asked)
    from joins q join people p on p.id=q.person where q.team=t and me.role='lead'),'[]'),
  'cards',card_list(t,a,null)) from me
$$;

create function bestboy.adopt(t text,heir text) returns void
language sql set search_path=pg_catalog,bestboy,pg_temp as $$
 update cards c set steward=heir,origin=null,revision=revision+1 where c.team=t
  and not exists(select from members m where m.team=t and m.person=c.steward and m.active)
  and (c.audience='team' or c.assignee is not null
   or (c.audience='project' and exists(select from project_people x where x.team=t and x.project=c.project and x.person<>c.steward))
   or exists(select from readers r where r.team=t and r.card=c.id))
$$;
create function bestboy.leave(t text,who text,heir text) returns void
language plpgsql set search_path=pg_catalog,bestboy,pg_temp as $$
begin
 delete from readers where team=t and person=who;
 delete from parks where team=t and person=who;
 delete from project_people where team=t and person=who;
 delete from joins where team=t and person=who;
 delete from links where team=t and issuer=who;
 update cards set assignee=null,revision=revision+1 where team=t and assignee=who;
 update members set active=false where team=t and person=who;
 if heir is not null then perform adopt(t,heir); end if;
 update teams set change=change+1 where id=t;
end $$;
create function bestboy.make_link(t text,r text,a text) returns jsonb
language plpgsql set search_path=pg_catalog,bestboy,pg_temp as $$
declare token text:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
begin
 delete from links where team=t and role=r;
 insert into links(digest,team,role,issuer) values(sha256(convert_to(token,'UTF8')),t,r,a);
 return jsonb_build_object('token',token);
end $$;
create function bestboy.project_named(t text,n text,a text) returns text
language plpgsql set search_path=pg_catalog,bestboy,pg_temp as $$
declare p text;
begin
 select id into p from projects where team=t and lower(name)=lower(btrim(n));
 if p is null then
  insert into projects(team,name) values(t,btrim(n)) returning id into p;
  insert into project_people values(t,p,a);
 end if;
 return p;
end $$;
create function bestboy.member(t text,who text) returns text
language plpgsql stable set search_path=pg_catalog,bestboy,pg_temp as $$
begin
 if who is not null and not exists(select from members m join people p on p.id=m.person where m.team=t and m.person=who and m.active and p.active)
  then perform refuse(); end if;
 return who;
end $$;
create function bestboy.show_to(t text,c text,people jsonb) returns void
language plpgsql set search_path=pg_catalog,bestboy,pg_temp as $$
begin
 delete from readers where team=t and card=c;
 insert into readers select distinct t,c,member(t,x) from jsonb_array_elements_text(people) x;
end $$;

create function bestboy.whole(a text,cmd text,b jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,bestboy,pg_temp as $$
declare t text; l links; who text:=b->>'personId';
begin
 if cmd='join' then
  select * into l from links where digest=sha256(convert_to(b->>'token','UTF8')) and expires>now();
  if l.team is null then perform refuse(); end if;
  perform from teams where id=l.team for update;
  if not exists(select from links x join people p on p.id=x.issuer where x.digest=l.digest and p.active
    and ((l.role='lead' and p.admin) or exists(select from members m where m.team=l.team and m.person=p.id and m.role='lead' and m.active)))
   then perform refuse(); end if;
  if not exists(select from members where team=l.team and person=a and active
    and (role=l.role or role='lead' or l.role='guest')) then
   insert into joins(team,person,role) values(l.team,a,l.role) on conflict(team,person) do update set role=excluded.role,asked=now();
   update teams set change=change+1 where id=l.team;
  end if;
  return jsonb_build_object('id',l.team);
 end if;
 if not (select admin from people where id=a) then perform refuse(); end if;
 if cmd='newTeam' then
  insert into teams(name) values(btrim(b->>'name')) returning id into t;
  if (b->>'mine')::boolean then insert into members(team,person,role) values(t,a,'lead'); end if;
  return jsonb_build_object('id',t);
 elsif cmd='suspend' and who<>a then
  perform from people where id=who for update;
  if not found then perform refuse(); end if;
  update people set active=not (b->>'on')::boolean where id=who;
  if (b->>'on')::boolean then
   for t in select team from members where person=who and active union select team from joins where person=who order by team loop
    perform from teams where id=t for update;
    perform leave(t,who,(select m.person from members m where m.team=t and m.active and m.role='lead' and m.person<>who order by m.person limit 1));
   end loop;
   delete from public.auth_sessions where actor=who;
   delete from public.auth_devices where actor=who;
   delete from public.auth_devices where actor=who;
  end if;
  return '{}';
 end if;
 perform refuse();
end $$;

create function bestboy.led(t text) returns boolean
language sql stable set search_path=pg_catalog,bestboy,pg_temp as $$
 select exists(select from members m join people p on p.id=m.person where m.team=t and m.role='lead' and m.active and p.active)
$$;
create function bestboy.team_people(a text,lead boolean,cmd text,t text,b jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,bestboy,pg_temp as $$
declare who text:=b->>'personId'; asked joins; boss boolean:=(select admin from people where id=a);
begin
 if cmd='headLink' and boss then return make_link(t,'lead',a); end if;
 if cmd='answerJoin' then
  select * into asked from joins where team=t and person=who;
  if asked.person is null or not (lead or (boss and asked.role='lead' and not led(t))) then perform refuse(); end if;
  if (b->>'yes')::boolean and asked.role<>b->>'role' then perform stale(); end if;
  delete from joins where team=t and person=who;
  if (b->>'yes')::boolean then
   if not (select active from people where id=who) then perform refuse(); end if;
   insert into members(team,person,role) values(t,who,asked.role) on conflict(team,person) do update set role=excluded.role,active=true;
   if asked.role='lead' then perform adopt(t,who); end if;
  end if;
  return '{}';
 end if;
 if not lead then perform refuse(); end if;
 if cmd='invite' and b->>'role' in ('member','guest') then return make_link(t,b->>'role',a);
 elsif cmd='setRole' and who<>a then
  perform member(t,who);
  update members set role=b->>'role' where team=t and person=who;
  if b->>'role'='guest' then
   delete from project_people where team=t and person=who;
   insert into readers select t,id,who from cards where team=t and steward=who and audience<>'named' on conflict do nothing;
   update cards set steward=a,origin=null,revision=revision+1 where team=t and steward=who and audience<>'named';
  end if;
 elsif cmd='remove' and who<>a then
  perform member(t,who);
  perform leave(t,who,a);
 elsif cmd='projectPerson' then
  if not exists(select from projects where team=t and id=b->>'projectId') then perform refuse(); end if;
  if (b->>'on')::boolean then insert into project_people values(t,b->>'projectId',member(t,who)) on conflict do nothing;
  else delete from project_people where team=t and project=b->>'projectId' and person=who; end if;
 else perform refuse(); end if;
 return '{}';
end $$;

create function bestboy.card_write(a text,cmd text,t text,b jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,bestboy,pg_temp as $$
declare c cards; r text; cid text:=b->>'cardId'; p jsonb:=b->'patch'; s jsonb:=b->'card';
begin
 if cmd='addCard' then
  insert into cards(team,project,kind,lane,title,due,priority,steward,assignee,done_at)
   values(t,project_named(t,b->>'project',a),b->>'kind',b->>'lane',b->>'title',b->>'due',b->>'priority',a,null,
    case when b->>'lane'='done' then now() end) returning id into cid;
  return jsonb_build_object('id',cid);
 elsif cmd='share' then
  insert into cards(team,project,origin,kind,title,body,next,brief,answers,link,due,priority,steward,assignee)
   values(t,project_named(t,s->>'project',a),s->>'origin',s->>'kind',s->>'title',s->>'body',s->>'next',s->'brief',
    coalesce(s->'answers','[]'),s->>'link',s->>'due',s->>'priority',a,member(t,b->>'personId'))
   on conflict(team,steward,origin) do update set project=excluded.project,kind=excluded.kind,title=excluded.title,body=excluded.body,
    next=excluded.next,brief=excluded.brief,answers=excluded.answers,link=excluded.link,due=excluded.due,priority=excluded.priority,
    assignee=excluded.assignee,revision=cards.revision+1,
    lane=case when cards.done_at<now()-interval '30 days' then 'now' else cards.lane end,
    answer=case when cards.done_at<now()-interval '30 days' then null else cards.answer end,
    done_at=case when cards.done_at<now()-interval '30 days' then null else cards.done_at end,
    audience=case when cards.audience='project' and cards.project<>excluded.project then 'named' else cards.audience end
   returning id into cid;
  delete from notes where team=t and card=cid and shared;
  insert into notes(team,card,id,person,said,shared,at,body,re)
   select t,cid,x->>'id',a,x->>'said',true,(x->>'at')::timestamptz,x->>'text',x->>'re' from jsonb_array_elements(s->'story') x;
  return jsonb_build_object('id',cid);
 end if;
 select x.rights into r from seen(t,a) x where x.card=cid;
 if r is null then perform refuse(); end if;
 select * into c from cards where team=t and id=cid;
 if cmd='addNote' then
  if b?'re' and not exists(select from notes where team=t and card=cid and id=b->>'re') then perform refuse(); end if;
  insert into notes(team,card,person,body,re) values(t,cid,a,b->>'text',b->>'re') returning id into cid;
  return jsonb_build_object('id',cid);
 elsif cmd='editNote' then
  if btrim(b->>'text')='' then delete from notes where team=t and card=cid and id=b->>'noteId' and person=a;
  else update notes set body=b->>'text' where team=t and card=cid and id=b->>'noteId' and person=a and said is null; end if;
  if not found then perform refuse(); end if;
 elsif cmd='park' then
  delete from parks where team=t and card=cid and person=a;
  if b->>'until' is not null then insert into parks values(t,cid,a,(b->>'until')::timestamptz); end if;
 elsif cmd='takeBack' and r='all' then
  delete from cards where team=t and id=cid;
 elsif cmd='editCard' and (r='all' or (r='work' and p-'lane'-'answer'='{}'::jsonb)) then
  if (b->>'revision')::integer<>c.revision then perform stale(); end if;
  if p?'answer' and not c.answers?(p->>'answer') then perform refuse(); end if;
  if p->>'audience'='project' and c.audience<>'project' and not exists(select from members m where m.team=t and m.person=a
   and (m.role='lead' or exists(select from project_people x where x.team=t and x.project=c.project and x.person=a))) then perform refuse(); end if;
  if p->>'audience'<>'named' and exists(select from members m where m.team=t and m.person=c.steward and m.role='guest') then perform refuse(); end if;
  c.lane:=case when p?'answer' then 'done' else coalesce(p->>'lane',c.lane) end;
  if p?'readers' then perform show_to(t,cid,p->'readers'); end if;
  update cards set lane=c.lane,answer=coalesce(p->>'answer',answer),done_at=case when c.lane='done' then coalesce(done_at,now()) end,
   title=coalesce(p->>'title',title),priority=coalesce(p->>'priority',priority),audience=coalesce(p->>'audience',audience),
   next=case when p?'next' then p->>'next' else next end,due=case when p?'due' then p->>'due' else due end,
   assignee=case when p?'assignee' then member(t,p->>'assignee') else assignee end,revision=revision+1 where team=t and id=cid;
 else perform refuse(); end if;
 return '{}';
end $$;

create function bestboy.command(a text,who text,mail text,cmd text,b jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,bestboy,pg_temp as $$
declare
 t text:=b->>'teamId'; me people; my members; old receipts; ret jsonb; rid text:=b->>'requestId';
 fingerprint bytea:=sha256(convert_to(jsonb_build_array(cmd,b)::text,'UTF8'));
begin
 if cmd='join' then insert into people(id,name,account) values(a,who,mail) on conflict do nothing; end if;
 if cmd='me' and who<>'' then
  update people set name=who,account=mail where id=a and (name,account) is distinct from (who,mail);
  if found then
   perform from teams where id in (select team from members where person=a and active) order by id for update;
   update teams set change=change+1 where id in (select team from members where person=a and active);
  end if;
 end if;
 select * into me from people where id=a;
 if me.id is not null and not me.active then perform refuse(); end if;
 if cmd='me' then
  return jsonb_build_object('id',a,'name',coalesce(nullif(who,''),me.name,''),'account',coalesce(nullif(mail,''),me.account,''),'admin',coalesce(me.admin,false),
   'teams',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'name',x.name,'role',m.role) order by x.name)
     from members m join teams x on x.id=m.team where m.person=a and m.active),'[]'),
   'waiting',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'name',x.name) order by x.name)
     from joins q join teams x on x.id=q.team where q.person=a),'[]'));
 end if;
 if me.id is null then perform refuse(); end if;
 if cmd='teams' then
  if not me.admin then perform refuse(); end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'name',x.name,
    'heads',array(select p.name from members m join people p on p.id=m.person where m.team=x.id and m.active and m.role='lead' order by p.name),
    'people',(select count(*) from members m where m.team=x.id and m.active),
    'asking',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'account',p.account) order by q.asked)
      from joins q join people p on p.id=q.person where q.team=x.id and q.role='lead' and not led(x.id)),'[]')) order by x.name),'[]') from teams x);
 end if;
 if cmd in ('snapshot','seenAs') then
  select * into my from members where team=t and person=a and active;
  if my.person is null then perform refuse(); end if;
  if cmd='seenAs' then
   if my.role='guest' then perform refuse(); end if;
   return card_list(t,b->>'personId',a);
  end if;
  if (select change::text from teams where id=t)=b->>'since' then return jsonb_build_object('change',b->>'since'); end if;
  ret:=snapshot(t,a);
  if ret is null then perform refuse(); end if;
  return ret;
 end if;

 if rid is null then perform refuse(); end if;
 perform pg_advisory_xact_lock(hashtextextended(a||rid,0));
 perform from people where id=a and active for share;
 if not found then perform refuse(); end if;
 if cmd='answerJoin' then perform from people where id=b->>'personId' for share; end if;
 if t is not null then
  perform from teams where id=t for update;
  select * into my from members where team=t and person=a and active;
  if not (select active from people where id=a) or (my.person is null and not (me.admin and cmd in ('headLink','answerJoin')))
   then perform refuse(); end if;
 end if;
 select * into old from receipts where person=a and request=rid;
 if found then
  if old.digest<>fingerprint then perform stale(); end if;
  return old.result;
 end if;
 if cmd in ('join','newTeam','suspend') then ret:=whole(a,cmd,b);
 elsif t is null then perform refuse();
 elsif cmd in ('headLink','answerJoin','invite','setRole','remove','projectPerson') then
  ret:=team_people(a,coalesce(my.role='lead',false),cmd,t,b);
 else ret:=card_write(a,cmd,t,b);
 end if;
 update teams set change=change+1 where id=t;
 delete from receipts where person=a and at<now()-interval '7 days';
 insert into receipts(person,request,digest,result) values(a,rid,fingerprint,ret-'token');
 insert into audit(actor,action,team,card,subject,detail) values(a,cmd,coalesce(t,case when cmd in ('join','newTeam') then ret->>'id' end),
  coalesce(b->>'cardId',case when cmd in ('addCard','share') then ret->>'id' end),
  coalesce(b->>'personId',b#>>'{patch,assignee}'),
  nullif(jsonb_strip_nulls(jsonb_build_object('role',b->'role','yes',b->'yes','on',b->'on','lane',b#>'{patch,lane}',
   'audience',b#>'{patch,audience}','readers',b#>'{patch,readers}')),'{}'));
 return ret;
end $$;
create function bestboy.first_admin(a text,n text) returns void
language sql set search_path=pg_catalog,bestboy,pg_temp as $$
 insert into people(id,name,admin) values(a,n,true) on conflict(id) do update set admin=true,active=true
$$;
revoke all on all functions in schema bestboy from public;
grant execute on function bestboy.command(text,text,text,text,jsonb) to bestboy_app;
reset search_path;
