create sequence connectia.patient_number start 1043;
create sequence connectia.prescription_number start 1001;

create function connectia.workspace(action text, args jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  facility uuid := (args->>'facility')::uuid;
  pid uuid := (args->>'patient')::uuid;
  item uuid := (args->>'item')::uuid;
  destination uuid := (args->>'destination')::uuid;
  roles text[];
  own_patient uuid;
  current_transfer connectia.transfers%rowtype;
  prescription connectia.prescriptions%rowtype;
  identifier text;
  body text;
begin
  if actor is null then raise insufficient_privilege; end if;
  select id into own_patient from connectia.patients where auth_user_id = actor;
  select array_agg(role) into roles from connectia.staff_memberships
    where facility_id = facility and user_id = actor;
  if action = 'profile' then
    return jsonb_build_object('patient', own_patient, 'memberships', coalesce((
      select jsonb_agg(jsonb_build_object('facility', f.id, 'name', f.name, 'role', m.role) order by f.name, m.role)
      from connectia.staff_memberships m join connectia.facilities f on f.id = m.facility_id
      where m.user_id = actor), '[]'::jsonb));
  end if;
  if facility is null then
    if own_patient is null then raise insufficient_privilege; end if;
    pid := own_patient;
  else
    if roles is null then raise insufficient_privilege; end if;
    if pid is not null and not exists (
      select 1 from connectia.patients p where p.id = pid and p.registering_facility_id = facility
    ) then raise insufficient_privilege; end if;
  end if;

  if action = 'snapshot' then
    return jsonb_build_object(
      'patients', coalesce((select jsonb_agg(jsonb_build_object('key',p.id,'id',p.connectia_id,'name',p.name,'allergies',coalesce(p.allergies,'None reported'),'abha',p.demo_abha_linked) order by p.connectia_id)
        from connectia.patients p where (facility is null and p.id = own_patient) or p.registering_facility_id = facility),'[]'::jsonb),
      'facilities', coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'name',f.name,'beds',c.available_beds,'status',case when c.stale_at <= now() then 'Stale' else 'Available' end,'updated',c.updated_at) order by f.name)
        from connectia.facilities f left join connectia.icu_capacity c on c.facility_id = f.id
        where c.facility_id is not null or f.id = facility or exists (select 1 from connectia.transfers t where t.patient_id=own_patient and t.to_facility_id=f.id)),'[]'::jsonb),
      'transfers', coalesce((select jsonb_agg(jsonb_build_object('key',t.id,'patientKey',t.patient_id,'name',case when facility is null or t.from_facility_id=facility then p.name else 'Incoming patient' end,
        'facilityKey',t.to_facility_id,'outgoing',t.from_facility_id=facility,'incoming',t.to_facility_id=facility,
        'reason',case when facility is null or t.from_facility_id=facility then t.reason else 'ICU transfer' end,
        'status',case when t.status='awaiting_confirmation' and (t.confirm_by<=now() or c.stale_at<=now()) then 'needs_reroute' else t.status end,
        'deadline',t.confirm_by,'consentRequested',h.transfer_id is not null,'consentUntil',case when h.revoked_at is null then h.expires_at end) order by t.created_at desc)
        from connectia.transfers t join connectia.patients p on p.id=t.patient_id left join connectia.handoff_consents h on h.transfer_id=t.id left join connectia.icu_capacity c on c.facility_id=t.to_facility_id
        where (facility is null and t.patient_id=own_patient) or facility in (t.from_facility_id,t.to_facility_id)),'[]'::jsonb),
      'prescriptions', coalesce((select jsonb_agg(jsonb_build_object('key',r.id,'patientKey',r.patient_id,'id',r.reference,'text',r.document_text,'issuer',r.issuer_name,'hash',r.sha256,
        'superseded',exists(select 1 from connectia.prescriptions newer where newer.supersedes_id=r.id)) order by r.issued_at desc)
        from connectia.prescriptions r where (facility is null and r.patient_id=own_patient) or (r.facility_id=facility and roles && array['clinician','admin'])),'[]'::jsonb),
      'appointments', coalesce((select jsonb_agg(jsonb_build_object('patientKey',a.patient_id,'name',p.name,'specialty',s.specialty,'slot',s.starts_at) order by s.starts_at)
        from connectia.appointments a join connectia.appointment_slots s on s.id=a.slot_id join connectia.patients p on p.id=a.patient_id where a.status='confirmed'
        and ((facility is null and a.patient_id=own_patient) or s.facility_id=facility)),'[]'::jsonb),
      'slots', coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'specialty',s.specialty,'slot',s.starts_at) order by s.starts_at,s.specialty)
        from connectia.appointment_slots s join connectia.facilities f on f.id=s.facility_id
        where facility is null and f.code='connectia-clinic' and s.starts_at>now()
        and not exists(select 1 from connectia.appointments a where a.slot_id=s.id and a.status='confirmed')),'[]'::jsonb),
      'ambulance',(select jsonb_build_object('key',a.id,'location',a.pickup_location,'status',a.status)
        from connectia.ambulance_requests a where facility is null and a.patient_id=own_patient order by a.created_at desc limit 1),
      'activity',coalesce((select jsonb_agg(to_jsonb(e)) from (
        select event_type as title, detail from connectia.activity_events where facility_id=facility order by created_at desc,id desc limit 10
      ) e),'[]'::jsonb));
  end if;

  if action in ('register','capacity','transfer','reroute','confirm','decline','consent','handoff','ack','complete','issue','verify') and facility is null
    then raise insufficient_privilege; end if;
  if action in ('capacity','transfer','reroute','confirm','decline','consent','handoff','ack','complete')
    and not (roles && array['coordinator','admin']) then raise insufficient_privilege; end if;
  if action in ('issue','verify') and not (roles && array['clinician','admin']) then raise insufficient_privilege; end if;
  if action in ('grant','revoke','booking','ambulance','dispatch','flag') and facility is not null then raise insufficient_privilege; end if;

  if action in ('reroute','confirm','decline','consent','handoff','ack','complete','grant','revoke') then
    select * into current_transfer from connectia.transfers where id=item for update;
    if not found then raise insufficient_privilege; end if;
    if (action in ('reroute','consent','complete') and current_transfer.from_facility_id is distinct from facility)
      or (action in ('confirm','decline','handoff','ack') and current_transfer.to_facility_id is distinct from facility)
      or (action in ('grant','revoke') and current_transfer.patient_id is distinct from own_patient) then
      raise insufficient_privilege;
    end if;
    pid := current_transfer.patient_id;
  end if;

  case action
    when 'register' then
      if not (roles && array['registration','admin']) then raise insufficient_privilege; end if;
      identifier := 'CT-' || nextval('connectia.patient_number');
      insert into connectia.patients(connectia_id,name,registering_facility_id,allergies,demo_abha_linked)
        values(identifier,left(btrim(args->>'name'),80),facility,left(btrim(args->>'allergies'),120),coalesce((args->>'abha')::boolean,false))
        returning id into pid;
    when 'capacity' then
      update connectia.icu_capacity set updated_at=now(),stale_at=case when args->>'stale'='true' then now() else now()+interval '1 day' end
        where facility_id=facility;
      if not found then raise exception 'This facility has no ICU listing.'; end if;
      if args->>'stale'='true' then
        update connectia.transfers set status='needs_reroute' where to_facility_id=facility and status='awaiting_confirmation';
      end if;
    when 'transfer', 'reroute' then
      if destination=facility or not exists(select 1 from connectia.icu_capacity where facility_id=destination and available_beds>0 and stale_at>now())
        then raise exception 'Choose a receiving facility with a current ICU listing.'; end if;
      if action='transfer' then
        insert into connectia.transfers(patient_id,from_facility_id,to_facility_id,reason,confirm_by)
          values(pid,facility,destination,left(btrim(args->>'reason'),300),now()+interval '5 minutes');
      else
        if current_transfer.status not in ('awaiting_confirmation','needs_reroute') or current_transfer.to_facility_id=destination
          then raise exception 'This transfer cannot be rerouted to that facility.'; end if;
        update connectia.transfers set to_facility_id=destination,status='awaiting_confirmation',confirm_by=now()+interval '5 minutes' where id=item;
      end if;
    when 'confirm' then
      if current_transfer.status <> 'awaiting_confirmation' or current_transfer.confirm_by<=now() then raise exception 'The confirmation window has closed.'; end if;
      update connectia.icu_capacity set available_beds=available_beds-1
        where facility_id=facility and available_beds>0 and stale_at>now();
      if not found then raise exception 'No current bed is available.'; end if;
      update connectia.transfers set status='bed_confirmed' where id=item;
    when 'decline' then
      if current_transfer.status <> 'awaiting_confirmation' then raise exception 'This transfer is no longer pending.'; end if;
      update connectia.transfers set status='needs_reroute' where id=item;
    when 'consent' then
      if current_transfer.status<>'bed_confirmed' then raise exception 'Confirm the bed first.'; end if;
      insert into connectia.handoff_consents(transfer_id) values(item) on conflict do nothing;
    when 'grant', 'revoke' then
      if current_transfer.status not in ('bed_confirmed','handoff_acknowledged') then raise exception 'The consent window is closed.'; end if;
      if action='grant' and current_transfer.status='bed_confirmed' then
        update connectia.handoff_consents set granted_at=now(),expires_at=now()+interval '1 hour',revoked_at=null where transfer_id=item;
      elsif action='revoke' then
        update connectia.handoff_consents set revoked_at=now() where transfer_id=item and granted_at is not null and revoked_at is null;
      else raise exception 'The handoff was already acknowledged.'; end if;
      if not found then raise exception 'There is no actionable consent request.'; end if;
    when 'handoff', 'ack' then
      perform 1 from connectia.handoff_consents where transfer_id=item and revoked_at is null and expires_at>now() for update;
      if not found or current_transfer.status <> 'bed_confirmed' then raise insufficient_privilege; end if;
      if action='handoff' then
        insert into connectia.activity_events(patient_id,facility_id,actor_user_id,event_type) values(pid,facility,actor,'Handoff opened');
        return (select jsonb_build_object('name',p.name,'id',p.connectia_id,'allergies',p.allergies,'reason',current_transfer.reason,
          'medication',(select string_agg(r.document_text || ' (' || r.reference || ')','; ') from connectia.prescriptions r
            where r.patient_id=pid and r.facility_id=current_transfer.from_facility_id
            and not exists(select 1 from connectia.prescriptions n where n.supersedes_id=r.id)))
          from connectia.patients p where p.id=pid);
      end if;
      update connectia.transfers set status='handoff_acknowledged',acknowledged_at=now() where id=item;
    when 'complete' then
      if current_transfer.status<>'handoff_acknowledged' then raise exception 'The receiving facility must acknowledge the handoff first.'; end if;
      update connectia.transfers set status='completed' where id=item;
    when 'issue' then
      if item is not null and not exists(select 1 from connectia.prescriptions where id=item and patient_id=pid and facility_id=facility)
        then raise insufficient_privilege; end if;
      identifier := 'RX-' || nextval('connectia.prescription_number');
      body := left(btrim(args->>'text'),1500);
      insert into connectia.prescriptions(reference,patient_id,facility_id,issuer_name,document_text,sha256,supersedes_id)
        values(identifier,pid,facility,left(btrim(args->>'issuer'),80),body,encode(sha256(convert_to(body,'UTF8')),'hex'),item);
    when 'verify' then
      select * into prescription from connectia.prescriptions where patient_id=pid and facility_id=facility and reference=upper(btrim(args->>'reference'));
      return jsonb_build_object('result',case when not found then 'No matching document for this patient.'
        when prescription.sha256 <> encode(sha256(convert_to(coalesce(args->>'text',''),'UTF8')),'hex') then 'The text differs from the issued document.'
        when exists(select 1 from connectia.prescriptions where supersedes_id=prescription.id) then 'Document matches a superseded version.'
        else 'Verified: the text matches the current issued document.' end);
    when 'booking' then
      if not exists(select 1 from connectia.appointment_slots s join connectia.facilities f on f.id=s.facility_id
        where s.id=item and f.code='connectia-clinic' and s.starts_at>now()) then raise exception 'Select a current demo appointment slot.'; end if;
      insert into connectia.appointments(slot_id,patient_id) values(item,pid);
    when 'ambulance' then
      insert into connectia.ambulance_requests(patient_id,pickup_location,callback)
        values(pid,left(btrim(args->>'location'),150),left(btrim(args->>'phone'),40));
    when 'dispatch' then
      update connectia.ambulance_requests set status='demo_acknowledged' where id=item and patient_id=own_patient and status='pending';
      if not found then raise insufficient_privilege; end if;
    when 'flag' then
      insert into connectia.prescription_review_requests(patient_id,detail) values(pid,'Unclear directions in demo OCR');
      select registering_facility_id into facility from connectia.patients where id=pid;
    else raise insufficient_privilege;
  end case;

  insert into connectia.activity_events(patient_id,facility_id,actor_user_id,event_type,detail)
  values(pid,facility,actor,replace(initcap(action),'_',' '),identifier);
  return jsonb_build_object('ok',true,'reference',identifier,'patient',pid);
end;
$$;

revoke all on function connectia.workspace(text,jsonb) from public, anon, authenticated;
grant usage on schema connectia to authenticated;
grant execute on function connectia.workspace(text,jsonb) to authenticated;
create function public.connectia_workspace(action text, args jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select connectia.workspace(action,args);
$$;
revoke all on function public.connectia_workspace(text,jsonb) from public, anon, authenticated;
grant execute on function public.connectia_workspace(text,jsonb) to authenticated;
