create schema connectia;
revoke all on schema connectia from public, anon, authenticated;

create table connectia.facilities (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  created_at timestamptz not null default now()
);

create table connectia.staff_memberships (
  facility_id uuid not null references connectia.facilities(id),
  user_id uuid not null references auth.users(id),
  role text not null check (role in ('registration','clinician','coordinator','admin')),
  primary key (facility_id, user_id, role)
);
create index on connectia.staff_memberships(user_id);

create table connectia.patients (
  id uuid primary key default gen_random_uuid(),
  connectia_id text not null unique,
  name text not null check (length(btrim(name)) > 0),
  auth_user_id uuid unique references auth.users(id),
  registering_facility_id uuid not null references connectia.facilities(id),
  allergies text,
  demo_abha_linked boolean not null default false,
  created_at timestamptz not null default now()
);
create index on connectia.patients(registering_facility_id);

create table connectia.icu_capacity (
  facility_id uuid primary key references connectia.facilities(id),
  available_beds integer not null check (available_beds >= 0),
  updated_at timestamptz not null default now(),
  stale_at timestamptz not null,
  check (stale_at >= updated_at)
);

create table connectia.transfers (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references connectia.patients(id),
  from_facility_id uuid not null references connectia.facilities(id),
  to_facility_id uuid not null references connectia.facilities(id),
  reason text not null check (length(btrim(reason)) > 0),
  status text not null default 'awaiting_confirmation'
    check (status in ('awaiting_confirmation','needs_reroute','bed_confirmed','handoff_acknowledged','completed','cancelled')),
  confirm_by timestamptz not null,
  acknowledged_at timestamptz,
  created_at timestamptz not null default now(),
  check (from_facility_id <> to_facility_id),
  check (status not in ('handoff_acknowledged','completed') or acknowledged_at is not null)
);
create index on connectia.transfers(patient_id, created_at desc);
create index on connectia.transfers(from_facility_id);
create index on connectia.transfers(to_facility_id, status);

create table connectia.handoff_consents (
  transfer_id uuid primary key references connectia.transfers(id),
  requested_at timestamptz not null default now(),
  granted_at timestamptz,
  expires_at timestamptz,
  revoked_at timestamptz,
  check ((granted_at is null) = (expires_at is null)),
  check (granted_at is null or (granted_at >= requested_at and expires_at > granted_at)),
  check (revoked_at is null or (granted_at is not null and revoked_at >= granted_at))
);

create table connectia.prescriptions (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  patient_id uuid not null references connectia.patients(id),
  facility_id uuid not null references connectia.facilities(id),
  issuer_name text not null,
  document_text text not null check (length(btrim(document_text)) > 0),
  sha256 text not null check (sha256 = encode(sha256(convert_to(document_text, 'UTF8')), 'hex')),
  supersedes_id uuid unique,
  issued_at timestamptz not null default now(),
  unique (patient_id, id),
  foreign key (patient_id, supersedes_id) references connectia.prescriptions(patient_id, id),
  check (supersedes_id is distinct from id)
);
create index on connectia.prescriptions(facility_id);

create table connectia.appointment_slots (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null references connectia.facilities(id),
  specialty text not null,
  starts_at timestamptz not null,
  unique (facility_id, specialty, starts_at)
);

create table connectia.appointments (
  id uuid primary key default gen_random_uuid(),
  slot_id uuid not null references connectia.appointment_slots(id),
  patient_id uuid not null references connectia.patients(id),
  status text not null default 'confirmed' check (status in ('confirmed','cancelled')),
  created_at timestamptz not null default now()
);
create unique index on connectia.appointments(slot_id) where status = 'confirmed';
create index on connectia.appointments(slot_id);
create index on connectia.appointments(patient_id);

create table connectia.ambulance_requests (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references connectia.patients(id),
  pickup_location text not null,
  callback text not null,
  status text not null default 'pending' check (status in ('pending','demo_acknowledged','cancelled')),
  created_at timestamptz not null default now()
);
create index on connectia.ambulance_requests(patient_id, created_at desc);

create table connectia.prescription_review_requests (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references connectia.patients(id),
  detail text not null,
  status text not null default 'pending' check (status in ('pending','resolved')),
  created_at timestamptz not null default now()
);
create index on connectia.prescription_review_requests(patient_id, created_at desc);

create table connectia.activity_events (
  id bigint generated always as identity primary key,
  patient_id uuid references connectia.patients(id),
  facility_id uuid references connectia.facilities(id),
  actor_user_id uuid references auth.users(id),
  event_type text not null,
  detail text,
  created_at timestamptz not null default now()
);
create index on connectia.activity_events(patient_id, created_at desc);
create index on connectia.activity_events(facility_id);
create index on connectia.activity_events(actor_user_id);

alter table connectia.facilities enable row level security;
alter table connectia.staff_memberships enable row level security;
alter table connectia.patients enable row level security;
alter table connectia.icu_capacity enable row level security;
alter table connectia.transfers enable row level security;
alter table connectia.handoff_consents enable row level security;
alter table connectia.prescriptions enable row level security;
alter table connectia.appointment_slots enable row level security;
alter table connectia.appointments enable row level security;
alter table connectia.ambulance_requests enable row level security;
alter table connectia.prescription_review_requests enable row level security;
alter table connectia.activity_events enable row level security;

revoke all on all tables in schema connectia from public, anon, authenticated;

insert into connectia.facilities (code, name) values
  ('connectia-clinic', 'Connectia Demo Clinic'),
  ('northview', 'Northview Hospital'),
  ('lakeside', 'Lakeside Medical Centre');

insert into connectia.patients (connectia_id, name, registering_facility_id, allergies, demo_abha_linked)
select 'CT-1042', 'Aarav Sharma (demo)', id, 'None reported', true
from connectia.facilities where code = 'connectia-clinic';

insert into connectia.icu_capacity (facility_id, available_beds, stale_at)
select id, case code when 'northview' then 2 else 3 end, now() + interval '1 day'
from connectia.facilities where code in ('northview', 'lakeside');

insert into connectia.appointment_slots (facility_id, specialty, starts_at)
select f.id, s.name, ((current_timestamp at time zone 'Asia/Kolkata')::date + 1 + t.start_time) at time zone 'Asia/Kolkata'
from connectia.facilities f
cross join (values ('General practice'), ('Dermatology'), ('Orthopedics')) s(name)
cross join (values (time '09:00'), (time '10:30'), (time '14:00'), (time '15:30')) t(start_time)
where f.code = 'connectia-clinic';
