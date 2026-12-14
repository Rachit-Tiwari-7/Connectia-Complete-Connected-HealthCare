# Connectia progress

Updated 14 December 2026. The current deliverable is the web demo for the VIT Bhopal–Johns Hopkins Health Hack. See [the feature plan](CONNECTIA-FEATURES.md) for the wider scope.

## Done

- Responsive blue-and-white hospital workspace and patient portal. Run `npm start` and open [localhost:3000](http://localhost:3000).
- Supabase email/password sign-in and database-backed workflows. Patients access their linked profile. Staff actions are scoped to their facility membership and role.
- Hospital workflows for patient registration and Connectia IDs, ICU availability, transfer requests and rerouting, time-limited patient consent, receiving-facility acknowledgement, appointment visibility, and prescription issuance and SHA-256 verification.
- Patient workflows for the health card, timeline, appointments, and transfer consent. English/Hindi care guidance, prescription OCR review, ambulance dispatch, and nutrition are scripted or simulated.
- Mock health ID linking and consented record imports across nine issuing systems, with both New Zealand NHI variants. Imported summaries show their source and can be shared through an active transfer consent. The database migrations are under [supabase/migrations](supabase/migrations).
- Verified in Chrome and Edge with separate accounts. Checks covered prescription and appointment sync, transfer handoff, staff-only action denial, and mock ID import and unlink sync. All 10 identity fixtures passed the implemented format checks. `npm run check` passes.

## Left for the hackathon

- Rehearse and reset a repeatable demo with a synthetic patient, a stale ICU listing, two receiving options, and a consented transfer handoff.
- Prepare a hosted demo URL and a private way for judges or teammates to get demo access. Demo accounts belong in Supabase Auth. Local credentials are Git-ignored.
- Replace the scripted scan with reliable document OCR if time permits. Keep the review step and preserve the supplied fixtures as a fallback.
- Add a live WhatsApp demo if the SYNAPSE webhook and Meta test recipient are ready. Keep web chat as the main walkthrough.

## Left after the hackathon

- Real national identifier verification and consented record retrieval, starting with ABDM sandbox. The current document layouts and external record connectors use synthetic data.
- Live hospital EHR/FHIR, provider calendars, dispatch and GPS, and resource coordination integrations. Blood and organ workflows require authorized partner systems.
- Production account provisioning, access review, audit and monitoring, and privacy controls before handling real patient data.
- Native mobile and desktop apps, plus the additional patient and hospital features in the feature plan.
