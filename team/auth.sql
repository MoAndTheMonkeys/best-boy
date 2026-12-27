create table auth_flows(
  key text primary key,
  verifier text not null,
  nonce text not null,
  state text not null,
  expires timestamptz not null default now()+interval '5 minutes'
);
create table auth_sessions(
  key text primary key,
  actor text not null,
  name text not null,
  account text not null,
  csrf text not null,
  authenticated bigint not null,
  expires timestamptz not null default now()+interval '12 hours'
);
create table auth_devices(
  key text primary key,
  actor text not null,
  name text not null,
  account text not null,
  code boolean not null,
  created timestamptz not null default now(),
  expires timestamptz not null
);
create index auth_devices_actor on auth_devices(actor);
grant select,insert,update,delete on auth_flows,auth_sessions,auth_devices to bestboy_app;
