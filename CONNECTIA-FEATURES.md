# Connectia feature plan

Build the responsive web app first, with a patient portal and a hospital dashboard. Make the five patient workflows available in both web chat and multilingual WhatsApp. A native phone app and a desktop app are later clients for the same backend.

**Status labels.** Requested comes from the project brief. Deck additions are ideas in the attached pitch that the brief leaves out or describes less specifically. Recommended items are proposals for the team to consider.

## Hospitals, clinicians, and operations

| Feature | Where it came from | What to plan |
| --- | --- | --- |
| Patient onboarding and Universal ID | Requested, slides 3–5 | Staff-assisted registration and in-person identity verification, a Connectia ID or digital card, and optional linking to an existing ABHA. Record identity verification status and provide a way to resolve duplicate profiles. |
| Unified health records | Deck addition, slides 2–5 and 7 | Link or import consented encounters, prescriptions, and lab reports. Show source and history across facilities. Map into an ABDM-compatible HL7 FHIR model with ICD codes where appropriate. Treat NHS connectivity as a later integration. |
| Prescription issuance and integrity | Requested, slides 3–5 and 7 | Capture the issuing clinician and document version, hash each issued prescription, and let authorized staff and patients verify the original. Keep a history of corrected or superseded versions and log access and changes. |
| Inter-hospital resource exchange | Requested, slides 3–4 and 6–7 | Verified facilities list and request resources. The deck calls out live ICU bed availability and blood units. Show last update, request status, receiving-facility confirmation, and transfer handoff. Start with simulated bed availability for the demo. |
| Emergency Organ Grid | Requested, slides 1, 3–4 and 6–7 | Treat this as a transplant-coordinator workflow for authorized facilities and registry handoffs. Use synthetic data for the demo and leave allocation to the authorized transplant system. Indian law prohibits commercial dealings in human organs or tissues. [THOTA, Section 19](https://notto.mohfw.gov.in/WriteReadData/Portal/News/842_1_THOTA_1994_pdf_file.pdf#page=12) |
| Appointments and emergency handoffs | Deck addition, slides 3–5 and 7 | Manage clinician schedules and referrals. Give dispatch and receiving staff a place to acknowledge SOS requests, confirm capacity, and track inter-facility transfers. |
| Hospital access and operations | Deck and recommended, slides 4–6 | Provide roles for registration staff, clinicians, coordinators, and administrators. Add a queue for consent requests, record corrections, and resource requests. |

## Patients and caregivers

Provide the five requested services on the responsive web app and in WhatsApp, with a secure web view for sensitive records and confirmation screens.

| Feature | Where it came from | What to plan |
| --- | --- | --- |
| Multilingual symptom triage | Requested, slides 4–5 and 7 | Ask follow-up questions and guide the patient toward an appropriate level of care. Have clinicians review escalation rules and translations. The deck also proposes voice triage. |
| Prescription OCR and plain-language explanation | Requested, slides 4–5 | Upload a photo, review extracted medication names and directions beside the original, and explain identified medicines in the selected language. Flag uncertain text for review. Keep medication changes and substitutions with the prescribing clinician or pharmacist. |
| Ambulance request and SOS | Requested, slides 3–5 and 7 | Capture a pickup location and callback number, show acknowledgement and tracking when available, and provide an immediate emergency-call option. Show a booking as confirmed only after a dispatcher accepts it. |
| Doctor discovery and appointments | Requested, slides 3–5 and 7 | Suggest a specialty from symptoms, show verified clinicians and available slots, and support confirmation, rescheduling, and cancellation. |
| Nutrition recommendations | Requested, nutrition agent on slide 5 | Start with general meal suggestions based on dietary preferences and allergies. With permission, use relevant records linked through ABHA as context. Escalate condition-specific diet plans to a clinician or dietitian. [ABDM Health Data Management Policy](https://abdm.gov.in/publications/policies_regulations/health_data_management_policy) |
| Personal health dashboard | Deck addition, slides 3–5 and 7 | OTP access, digital health card, prescriptions and lab reports, a timeline of visits and vitals, downloadable reports, and controls for caregiver access and consent. |
| Medication and vaccination reminders | Deck addition, slides 3–5 and 7 | Opt-in reminders across web and WhatsApp, based on the confirmed prescription or schedule, with snooze and opt-out. |
| Pharmacy and medicine lookup | Deck addition, slides 4–5 | Find pharmacies, check availability and generic prices, and surface pharmacist-reviewed interaction information. |
| Medicine-pack QR verification | Deck addition, slides 3–4 and 7 | Check a product or batch identifier against a trusted source and show verified, unknown, or invalid status. This is a separate workflow from prescription document verification. |
| Coverage and ongoing care | Deck addition, slide 5 | Insurance and ABDM scheme navigation, lab report explanations, chronic-condition tracking, and source citations for health guidance. |
| Wellness tools | Deck addition, slide 5 | Food logs, mental health support, activity tracking, and women's health tracking. Plan these after the core patient workflows. |

## Other deck commitments and decisions

- Slide 5 proposes outbreak alerts and regional surveillance. Treat this as a later public-health workflow with an identified data source and owner.
- Slide 5 proposes a shared API for the web and WhatsApp, conversation context, and real-time status updates. Keep identity, consent, and booking state shared across channels. Review how much conversation history each workflow needs.
- Slides 4 and 6 name Hyperledger Fabric, while slide 5 names Polygon and IPFS/Pinata. For the MVP, use private document storage, SHA-256 document verification, and an audit log. A hash detects a change to a document. Issuer identity and versioning establish who issued which copy. Decide whether a ledger adds value after demonstrating the verification workflow.
- Slide 6 suggests reciprocal network priority as a participation incentive. Use participation incentives for onboarding and data freshness. Leave clinical priority and organ allocation with the authorized teams and rules.

## What I would add first

1. **Consent and identity recovery.** Let patients inspect, grant, and revoke sharing access. Define how staff reconcile duplicate IDs and how patients regain access after changing phone numbers.
2. **Human escalation and review.** Give triage and low-confidence OCR a clear handoff. Show the source, confidence, and review status where they affect a patient action.
3. **Confirmation and failure states.** Give appointments, dispatch requests, and transfers explicit pending, confirmed, cancelled, and unavailable states. Show the last update and the fallback action.
4. **Low-bandwidth access.** Start with English and Hindi, test both with users, and keep common flows usable on slow connections. Expand languages once the care and escalation copy has been reviewed.
5. **A single end-to-end demo.** A hospital registers a synthetic patient, issues a verifiable prescription, and posts ICU capacity. The patient views the record, uploads the prescription for a plain-language explanation, and uses triage to find and book a doctor. Demonstrate ambulance status and nutrition with simulated data. Add live ABDM, dispatch, pharmacy verification, and transplant coordination as partner integrations become available.

## Repository and reuse

- Connectia is the main project repository. [Connectia on GitHub](https://github.com/Rachit-Tiwari-7/Connectia-Complete-Connected-HealthCare)
- The SYNAPSE FastAPI repository already documents WhatsApp webhooks and simulation, multilingual translation, symptom triage, appointment endpoints, SOS, medication lookup, mock ABHA IDs, FHIR output, and PDF hashing. Its source tree also includes prescription OCR code and tests. These are reuse candidates based on repository inspection. Runtime behavior and live providers still need verification. [SYNAPSE backend and API inventory](https://github.com/Rachit-Tiwari-7/SYNAPSE-BACKEND)
- Budget Connectia-specific work for verified hospital onboarding, consented record linkage, the resource exchange and its operations dashboard, prescription version verification, provider-confirmed dispatch and appointments, and nutrition. Keep the prototype integrations visibly labeled in the demo.

## Deck reviewed

*Health Hack 2027 - Team Rocket - PPT- 00236.pdf*, slides 1–8. The deck informed the feature inventory. Project scope and implementation decisions come from the request and the recommendations above.
