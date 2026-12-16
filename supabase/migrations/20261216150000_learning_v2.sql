-- Server-only, deliberately absent from PostgREST exposed schemas.
create schema learning_v2;
revoke all on schema learning_v2 from public, anon, authenticated, service_role;
create role blobus_learning_v2 nologin noinherit nobypassrls;
grant usage on schema learning_v2 to blobus_learning_v2;

create table learning_v2.lessons (
    id uuid primary key,
    user_id uuid not null references auth.users(id) on delete cascade,
    revision bigint not null check (revision between 0 and 9007199254740991),
    current_lesson jsonb not null,
    pending jsonb,
    check ((jsonb_typeof(current_lesson)='object'
        and current_lesson->'revision'=to_jsonb(revision)
        and current_lesson#>'{state,v}'='2'::jsonb) is true),
    check (pending is null or (jsonb_typeof(pending)='object'
        and pending#>'{request,revision}'=to_jsonb(revision)
        and pending->>'token' is not null and pending->>'expires' is not null) is true)
);
create index lessons_owner on learning_v2.lessons(user_id);

create table learning_v2.attempts (
    session_id uuid references learning_v2.lessons(id) on delete cascade,
    token uuid,
    dispatched boolean not null default false,
    meter jsonb check (jsonb_typeof(meter)='object'),
    primary key(session_id,token)
);

create table learning_v2.receipts (
    session_id uuid references learning_v2.lessons(id) on delete cascade,
    command_id uuid,
    request jsonb not null,
    snapshot jsonb not null check (jsonb_typeof(snapshot)='object'),
    evidence_count integer not null check (evidence_count>=0),
    token uuid,
    outcome text not null check (outcome in ('applied','technical_error','unknown')),
    user_quota smallint not null default 0 check (user_quota in (0,1)),
    primary key(session_id, command_id),
    foreign key(session_id,token) references learning_v2.attempts(session_id,token),
    unique(session_id,token),
    check (((request->>'id')::uuid=command_id) is true),
    check (user_quota=0 or (token is not null and outcome='applied'))
);

revoke all on all tables in schema learning_v2 from public, anon, authenticated, service_role;
alter table learning_v2.lessons enable row level security;
alter table learning_v2.attempts enable row level security;
alter table learning_v2.receipts enable row level security;

grant select,insert,update(current_lesson,revision,pending) on learning_v2.lessons to blobus_learning_v2;
grant select,insert,update(dispatched,meter) on learning_v2.attempts to blobus_learning_v2;
grant select,insert,update(user_quota) on learning_v2.receipts to blobus_learning_v2;

create policy server_owner on learning_v2.lessons to blobus_learning_v2
    using (user_id=nullif(current_setting('blobus.owner',true),'')::uuid);
create policy server_attempt on learning_v2.attempts to blobus_learning_v2
    using (exists(select 1 from learning_v2.lessons l where l.id=session_id));
create policy server_receipt on learning_v2.receipts to blobus_learning_v2
    using (exists(select 1 from learning_v2.lessons l where l.id=session_id));
