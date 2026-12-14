create table connectia.mock_identity_formats (
  code text primary key,
  jurisdiction text not null,
  label text not null,
  issuer text not null,
  format_hint text not null,
  layout text not null,
  layout_hint text not null,
  source_url text not null,
  pattern text not null,
  checksum text not null check (checksum in ('none','nhs','luhn','nhi','nir'))
);
create table connectia.mock_identity_fixtures (
  code text not null references connectia.mock_identity_formats(code),
  sample text not null,
  document_label text not null,
  record_kind text not null,
  record_title text not null,
  record_date date not null,
  record_summary text not null,
  primary key (code,sample)
);
create table connectia.mock_identity_links (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references connectia.patients(id),
  code text not null,
  sample text not null,
  linked_at timestamptz not null default now(),
  consented_at timestamptz,
  revoked_at timestamptz,
  unique(patient_id,code,sample),
  foreign key (code,sample) references connectia.mock_identity_fixtures(code,sample)
);
create index on connectia.mock_identity_links(code,sample);
alter table connectia.mock_identity_formats enable row level security;
alter table connectia.mock_identity_fixtures enable row level security;
alter table connectia.mock_identity_links enable row level security;
revoke all on connectia.mock_identity_formats, connectia.mock_identity_fixtures, connectia.mock_identity_links from public, anon, authenticated;

insert into connectia.mock_identity_formats values
('abha','India','ABHA number','National Health Authority','14 digits','card','Read the ABHA number field on the bilingual card. The ABHA address and QR are separate.','https://abdm.gov.in/strapicms/uploads/ABDM_STANDEE_24aabea939.pdf','^[0-9]{14}$','none'),
('nhs','England and Wales','NHS number','NHS','10 digits · Modulus 11','letter','Find NHS number on an NHS letter, prescription or app profile. The record connector example represents England.','https://archive.datadictionary.nhs.uk/DD%20Release%20January%202023/attributes/nhs_number.html','^[0-9]{10}$','nhs'),
('hc','Northern Ireland','Health and Care number','Health and Social Care Northern Ireland','10 digits · Modulus 11','letter','Read the H&C number from health correspondence. It has its own issuer even though it uses the NHS number format.','https://archive.datadictionary.nhs.uk/DD%20Release%20June%202023/attributes/health_and_care_number.html','^[0-9]{10}$','nhs'),
('ihi','Australia','Individual Healthcare Identifier','Healthcare Identifiers Service','16 digits · 800360 prefix · Luhn','portal','Use the IHI shown in an identifier service. A Medicare card number and its person-row reference are separate.','https://implementer.digitalhealth.gov.au/resources/hi-service-ihi-lookup-test-cases','^800360[0-9]{10}$','luhn'),
('nhi','New Zealand','National Health Index number','Health New Zealand','7 characters · original and 2026 variants','letter','Read the NHI from a health record. The original version ends in a digit and the new version ends in a letter.','https://www.tewhatuora.govt.nz/assets/Publications/HISO-Standards/HISO-10046-2024-Consumer-Health-Identity-Standard.pdf','^[A-HJ-NP-Z]{3}[0-9]{2}([0-9]{2}|[A-HJ-NP-Z][A-HJ-NP-Y])$','nhi'),
('nir','France','INS matricule · NIR','Agence du Numérique en Santé','15 characters · 2-character key','portal','Read the NIR from a mock qualified INS response. A Carte Vitale serial number is a different field.','https://xml.insee.fr/schema/nir.html','^[0-9]{5}([0-9]{2}|2[AB])[0-9]{8}$','nir'),
('cns','Brazil','Cartão Nacional de Saúde','Sistema Único de Saúde','15 digits · demo fixture match','card','Find CNS on the reverse of the digital card with the QR. The CPF is a separate identifier and is prioritized in current SUS policy.','https://fhir-hm.ans.gov.br/StructureDefinition-paciente.html','^[0-9]{15}$','none'),
('ohip','Canada · Ontario','Ontario health number','Ontario Ministry of Health','10 digits · provincial identifier','card','Read the personal health number. A version code, when present, is a separate card field.','https://www.ontario.ca/document/resources-for-physicians/registration-ontario-health-insurance-coverage','^[1-9][0-9]{9}$','none'),
('mbi','United States','Medicare Beneficiary Identifier','Centers for Medicare & Medicaid Services','11 characters · CMS position rules','card','Read Medicare Number separately from coverage dates and Part A or B. This fixture imports a claim.','https://www.cms.gov/medicare/new-medicare-card/mbi-format-pdf.pdf','^[1-9][ACDEFGHJKMNPQRTUVWXY][0-9ACDEFGHJKMNPQRTUVWXY][0-9][ACDEFGHJKMNPQRTUVWXY][0-9ACDEFGHJKMNPQRTUVWXY][0-9][ACDEFGHJKMNPQRTUVWXY]{2}[0-9]{2}$','none');

insert into connectia.mock_identity_fixtures values
('abha','00999999999999','ABHA card','Lab report','Lab report available','2026-11-12','Synthetic lab report received from the demo ABDM connector.'),
('nhs','9991234567','GP appointment letter','Visit summary','GP consultation summary','2026-11-22','Synthetic summary from the demo GP record connector.'),
('hc','9991234567','HSC appointment letter','Referral','Outpatient referral','2026-11-24','Synthetic referral from the demo Northern Ireland connector.'),
('ihi','8003601240025671','HI Service result','Discharge summary','Discharge summary available','2026-11-19','Synthetic discharge document from the demo My Health Record connector.'),
('nhi','ZAC5361','Original NHI record','Encounter','Outpatient encounter','2026-11-16','Synthetic encounter from an original-format NHI profile.'),
('nhi','ZBN77VL','2026 NHI record','Visit summary','Community care visit','2026-11-28','Synthetic visit summary from a new-format NHI profile.'),
('nir','199992A99999924','Qualified INS result (mock)','Visit summary','Consultation report','2026-11-06','Synthetic consultation report from the demo DMP connector.'),
('cns','000000000000000','Meu SUS Digital card','Immunization record','Immunization record available','2026-11-21','Synthetic card fixture with a sample immunization document.'),
('ohip','9999999999','Ontario health card','Coverage','Coverage snapshot','2026-11-20','Synthetic Ontario coverage fixture.'),
('mbi','1EG4TE5MK73','Medicare card','Insurance claim','Medicare outpatient claim','2026-11-25','Synthetic claim from the demo Blue Button connector.');

create function connectia.mock_id_valid(value text, pattern text, algorithm text)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  total integer;
  digit integer;
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  number_part bigint;
begin
  if value is null or value !~ pattern then return false; end if;
  case algorithm
    when 'nhs' then
      select sum(substr(value, i, 1)::int * (11-i)) into total from generate_series(1,9) i;
      digit := (11 - total % 11) % 11;
      return digit < 10 and right(value,1) = digit::text;
    when 'luhn' then
      select sum(case when weighted > 9 then weighted - 9 else weighted end) into total
        from (select substr(value,i,1)::int * case when i % 2 = 1 then 2 else 1 end as weighted from generate_series(1,16) i) digits;
      return total % 10 = 0;
    when 'nhi' then
      select sum((case when substr(value,i,1) ~ '[0-9]' then substr(value,i,1)::int
        else strpos(alphabet, substr(value,i,1)) end) * (8-i)) into total from generate_series(1,6) i;
      if right(value,1) ~ '[0-9]' then
        digit := 11 - total % 11;
        return digit <> 11 and digit % 10 = right(value,1)::int;
      end if;
      return right(value,1) = substr(alphabet,23-total % 23,1);
    when 'nir' then
      number_part := translate(left(value,13),'AB','00')::bigint
        - case substr(value,7,1) when 'A' then 1000000 when 'B' then 2000000 else 0 end;
      return 97 - number_part % 97 = right(value,2)::int;
    else return true;
  end case;
end;
$$;
revoke all on function connectia.mock_id_valid(text,text,text) from public,anon,authenticated;

create function connectia.identity_demo(action text,args jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  patient uuid;
  id_format connectia.mock_identity_formats%rowtype;
  normalized text;
  link uuid;
  transfer connectia.transfers%rowtype;
begin
  if actor is null then raise insufficient_privilege; end if;
  if action='handoff' then
    select t.* into transfer from connectia.transfers t join connectia.handoff_consents c on c.transfer_id=t.id
      where t.id=(args->>'item')::uuid and t.to_facility_id=(args->>'facility')::uuid and t.status='bed_confirmed'
      and c.revoked_at is null and c.expires_at>now()
      and exists(select 1 from connectia.staff_memberships m where m.facility_id=t.to_facility_id and m.user_id=actor and m.role in ('admin','coordinator'));
    if not found then raise insufficient_privilege; end if;
    return coalesce((select jsonb_agg(jsonb_build_object('title',f.record_title,'kind',f.record_kind,'date',f.record_date,'jurisdiction',s.jurisdiction) order by f.record_date desc)
      from connectia.mock_identity_links l join connectia.mock_identity_fixtures f using(code,sample)
      join connectia.mock_identity_formats s using(code)
      where l.patient_id=transfer.patient_id and l.consented_at is not null and l.revoked_at is null),'[]'::jsonb);
  end if;

  select p.id into patient from connectia.patients p where p.auth_user_id=actor;
  if patient is null then raise insufficient_privilege; end if;

  if action='overview' then
    return jsonb_build_object(
      'formats',(select jsonb_agg((to_jsonb(s)-'pattern'-'checksum') || jsonb_build_object('samples',(
        select jsonb_agg(jsonb_build_object('value',f.sample,'document',f.document_label,'kind',f.record_kind) order by f.sample)
        from connectia.mock_identity_fixtures f where f.code=s.code
      )) order by s.jurisdiction) from connectia.mock_identity_formats s),
      'links',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'code',l.code,'last4',right(l.sample,4),'imported',l.consented_at is not null,
        'title',case when l.consented_at is not null then f.record_title end,'kind',f.record_kind,'date',f.record_date,
        'summary',case when l.consented_at is not null then f.record_summary end) order by f.record_date desc)
        from connectia.mock_identity_links l join connectia.mock_identity_fixtures f using(code,sample)
        where l.patient_id=patient and l.revoked_at is null),'[]'::jsonb));
  end if;

  if action='link' then
    select * into id_format from connectia.mock_identity_formats where code=args->>'code';
    if not found then raise exception 'Choose an issuing system.'; end if;
    normalized := upper(regexp_replace(translate(left(args->>'value',81),chr(160)||chr(8239)||chr(8209)||chr(8211),'  --'),'[[:space:]-]','','g'));
    if length(args->>'value')>80 or not connectia.mock_id_valid(normalized,id_format.pattern,id_format.checksum)
      then raise exception 'The identifier did not pass this format or checksum. Review the sample.'; end if;
    if not exists(select 1 from connectia.mock_identity_fixtures where code=id_format.code and sample=normalized)
      then raise exception 'This mock issuer could not match the identifier. No identifier was saved. Use a supplied sample.'; end if;
    insert into connectia.mock_identity_links(patient_id,code,sample) values(patient,id_format.code,normalized)
      on conflict (patient_id,code,sample) do update set linked_at=now(),revoked_at=null,consented_at=null
      where connectia.mock_identity_links.revoked_at is not null;
  elsif action in ('import','unlink') then
    link := (args->>'id')::uuid;
    if action='import' then
      if args->'consent' is distinct from 'true'::jsonb then raise exception 'Confirm the demo import consent first.'; end if;
      update connectia.mock_identity_links set consented_at=coalesce(consented_at,now())
        where id=link and patient_id=patient and revoked_at is null;
    else
      update connectia.mock_identity_links set revoked_at=now(),consented_at=null
        where id=link and patient_id=patient and revoked_at is null;
    end if;
    if not found then raise insufficient_privilege; end if;
  else raise insufficient_privilege;
  end if;
  return jsonb_build_object('ok',true);
end;
$$;
revoke all on function connectia.identity_demo(text,jsonb) from public,anon,authenticated;
grant execute on function connectia.identity_demo(text,jsonb) to authenticated;
create function public.connectia_identity_demo(action text,args jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select connectia.identity_demo(action,args);
$$;
revoke all on function public.connectia_identity_demo(text,jsonb) from public,anon,authenticated;
grant execute on function public.connectia_identity_demo(text,jsonb) to authenticated;
