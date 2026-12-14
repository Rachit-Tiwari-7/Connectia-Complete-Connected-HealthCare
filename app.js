import { signedIn, signIn, signOut, workspace, identityDemo } from './supabase-client.js';

const app = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const toast = document.querySelector('#toast');

const icons = {
  pulse: '<path d="M2 12h5l3-7 4 14 3-7h5"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  people: '<circle cx="9" cy="7" r="4"/><path d="M2 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2m2-15a4 4 0 0 1 0 7m4 8v-2a4 4 0 0 0-3-4"/>',
  arrows: '<path d="M3 7h17m-4-4 4 4-4 4M21 17H4m4-4-4 4 4 4"/>',
  file: '<path d="M6 3h8l4 4v14H6zm8 0v5h5M9 12h6m-6 4h6"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4m8-4v4"/>',
  chat: '<path d="M21 11a9 9 0 0 1-9 9H4l1.5-4A9 9 0 1 1 21 11Z"/>',
  heart: '<path d="M12 21 3.5 12a5 5 0 0 1 8.5-5 5 5 0 0 1 8.5 5Z"/>',
  shield: '<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  bed: '<path d="M3 5v15m18 0v-7a2 2 0 0 0-2-2H3m0 6h18M7 11V8h4v3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
};

function icon(name) {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[name] + '</svg>';
}

const blank = () => ({ patients: [], facilities: [], transfers: [], prescriptions: [], appointments: [], slots: [], activity: [], ambulance: null });
let data = blank();
let identityFormat;
let identitySample = 0;
let profile;
let active;
let selectedPatient;
let busy = false;
let readyVersion = 0;
let loginError = '';

const hospital = {
  overview: ['Overview', 'grid'], patients: ['Patients', 'people'], transfers: ['Transfers & capacity', 'arrows'],
  records: ['Prescriptions', 'file'], schedule: ['Appointments', 'calendar'],
};
const portal = {
  home: ['My health', 'heart'], identities: ['Health IDs', 'shield'], assistant: ['Care assistant', 'chat'], scan: ['Prescription scanner', 'file'],
  booking: ['Book a doctor', 'calendar'], ambulance: ['Ambulance', 'pulse'], nutrition: ['Nutrition', 'heart'],
};
let page = 'overview';
let language = 'en';
let chatResult = '';
let scanResult = '';
let mealResult = '';
let verifyResult = '';
let previewUrl;
let toastTimer;

const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character]));
const patient = () => data.patients.find((entry) => entry.key === selectedPatient) || data.patients[0];
const button = (label, action, primary = false, glyph = '') =>
  '<button type="button" class="button ' + (primary ? 'primary' : '') + '" data-action="' + action + '">' + (glyph ? icon(glyph) : '') + label + '</button>';
const pill = (label, style = '') => '<span class="pill ' + style + '">' + escape(label) + '</span>';
const title = (heading, description) => '<div class="section-title"><h2>' + heading + '</h2><p>' + description + '</p></div>';
const empty = (message) => '<p class="muted">' + message + '</p>';
const intro = (label, heading, description, action = '') =>
  '<section class="hero"><div><div class="overline">' + label + '</div><h1>' + heading + '</h1><p>' + description + '</p></div>' + action + '</section>';
const rpc = (action, args = {}) => workspace(action, { facility: active?.facility, ...args });
const can = (role) => active?.facility && [role, 'admin'].includes(active.role);

function announce(message) {
  toast.textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.textContent = ''; }, 3400);
}

function activity() {
  return '<div class="card">' + title('Recent activity', 'Updates across the care network') + '<div class="list">' +
    data.activity.slice(0, 5).map((event) => '<div class="list-item"><strong>' + escape(event.title) +
      '</strong><p class="muted">' + escape(event.detail) + '</p></div>').join('') + '</div></div>';
}

function capacity(full = false) {
  return '<section class="card">' + title('ICU bed availability', 'Demo availability · participating facilities') +
    data.facilities.map((facility, index) => '<div class="list-item row between"><div><strong>' + escape(facility.name) +
      '</strong><p class="muted">' + (facility.status === 'Stale' ? 'Availability needs reconfirmation' :
        facility.beds == null ? 'No ICU beds listed' : facility.beds + ' ICU beds listed · ' + formatTime(facility.updated)) +
      '</p></div><div class="actions">' + pill(facility.status, facility.status === 'Stale' ? 'warn' : 'good') +
      (full && can('coordinator') && facility.id === active.facility && facility.beds != null ? button(facility.status === 'Stale' ? 'Refresh listing' : 'Mark stale', 'capacity:' + index) : '') +
      '</div></div>').join('') + '</section>';
}

function overview() {
  const stats = [
    ['Registered patients', data.patients.length, 'Connectia identities', 'people'],
    ['Available ICU beds', data.facilities.filter((f) => f.status === 'Available').reduce((count, f) => count + f.beds, 0), 'Current facility listings', 'bed'],
    ['Active transfers', data.transfers.filter((t) => t.status !== 'Completed').length, 'Across the care network', 'arrows'],
    ['Appointments', data.appointments.length, 'Confirmed demo bookings', 'calendar'],
  ];
  return intro('Hospital workspace', 'Care coordination', 'Manage patients, hospital capacity, and transfers from one workspace.', (can('coordinator') && patient() ? button('New transfer', 'new-transfer', true, 'plus') : '')) +
    '<div class="grid stats">' + stats.map(([label, count, note, glyph]) => '<div class="card stat"><div class="iconbox">' + icon(glyph) +
      '</div><p class="muted">' + label + '</p><strong>' + count + '</strong><p class="muted">' + note + '</p></div>').join('') +
    '</div><div class="grid columns"><div class="grid">' + capacity() + transferList(false) + '</div>' + activity() + '</div>';
}

function transferList(full) {
  const rows = data.transfers.map((transfer, index) => {
    const nextActions = {
      'Awaiting confirmation': [
        ...(transfer.incoming ? [['Confirm bed', 'confirm'], ['Decline', 'decline']] : []),
        ...(transfer.outgoing ? [['Reroute', 'reroute']] : []),
      ],
      'Needs reroute': transfer.outgoing ? [['Reroute', 'reroute']] : [],
      'Bed confirmed': transfer.incoming && transfer.consentUntil > Date.now() ? [['Open handoff', 'handoff']] :
        transfer.outgoing && transfer.consentUntil <= Date.now() && !transfer.consentRequested ? [['Request patient consent', 'consent']] : [],
      'Handoff acknowledged': transfer.outgoing ? [['Complete transfer', 'complete']] : [],
    };
    return '<div class="list-item"><div class="row between"><strong>' + escape(transfer.name) + ' · ' + escape(data.facilities[transfer.facility].name) +
      '</strong>' + pill(transfer.status, transfer.status === 'Needs reroute' ? 'warn' : 'good') + '</div><p class="muted">' +
      escape(transfer.reason) + (transfer.status === 'Awaiting confirmation' ? ' · Confirm by ' + new Date(transfer.deadline).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '') +
      '</p>' + (full && can('coordinator') ? '<div class="actions spaced">' + (nextActions[transfer.status] || [])
        .map(([label, action], position) => button(label, action + ':' + index, position === 0)).join('') + '</div>' : '') + '</div>';
  });
  return '<section class="card"><div class="row between">' + title('Transfer requests', 'Receiving-facility confirmations and handoffs') +
    (full ? '' : button('Open transfers', 'go:transfers')) + '</div>' +
    (rows.join('') || empty('No transfers yet. Start a request when a patient needs an ICU bed.')) + '</section>';
}

function patients() {
  return intro('Hospital workspace', 'Patients', 'Register a demo patient and manage their Connectia identity.', (can('registration') ? button('Register patient', 'new-patient', true, 'plus') : '')) +
    '<section class="card">' + title('Patient directory', 'Choose the active patient for the hospital and patient workspaces.') +
    data.patients.map((entry, index) => '<div class="list-item row between"><div><strong>' + escape(entry.name) + '</strong><p class="muted">' +
      escape(entry.id) + '</p></div>' +
      (patient()?.key === entry.key ? pill('Active patient', 'good') : button('Select patient', 'patient:' + index)) + '</div>').join('') + '</section>';
}

function records() {
  if (!can('clinician')) return intro('Hospital workspace', 'Prescriptions', 'Choose a clinician membership to access prescriptions.');
  if (!patient()) return intro('Hospital workspace', 'Prescriptions', 'Register a patient before issuing a prescription.');
  const rows = prescriptions().map((entry) => '<div class="list-item"><strong>' + escape(entry.text) + '</strong><p class="muted">' +
    escape(entry.id) + ' · ' + escape(entry.issuer) + ' · ' + (entry.superseded ? 'Superseded' : 'Current') +
    '</p><p class="note spaced">' + escape(entry.hash) + '</p>' +
    (entry.superseded ? '' : '<div class="actions spaced">' + button('Prepare correction', 'correct:' + entry.id) + '</div>') + '</div>');
  return intro('Hospital workspace', 'Prescriptions', 'Issue and verify prescriptions for ' + escape(patient().name) + '.', button('Issue prescription', 'issue', true, 'plus')) +
    '<div class="grid split"><section class="card">' + title('Issued documents', 'The hash is tied to the exact issued text.') + (rows.join('') || empty('No prescriptions issued for this patient.')) +
    '</section><section class="card">' + title('Verify document', 'Enter the issued identifier and paste the document text.') +
    '<form class="form" data-form="verify"><label>Prescription identifier<input name="id" required placeholder="RX-…"></label><label>Document text<textarea name="text" required></textarea></label>' +
    '<button class="button primary">Verify document</button></form>' + (verifyResult ? '<p class="note spaced" role="status">' + escape(verifyResult) + '</p>' : '') + '</section></div>';
}

function prescriptions() {
  return data.prescriptions.filter((entry) => entry.patientKey === patient()?.key);
}

const formatTime = (date) => date ? new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata',
}).format(new Date(date)) + ' IST' : '';
function appointments(forPatient) {
  const bookings = forPatient ? data.appointments.filter((entry) => entry.patientKey === patient()?.key) : data.appointments;
  return '<section class="card">' + title('Confirmed appointments', 'Demo clinic schedule') +
    (bookings.map((entry) => '<div class="list-item row between"><div><strong>' + escape(entry.specialty) + '</strong><p class="muted">' +
      escape(entry.name) + ' · ' + escape(formatTime(entry.slot)) + '</p></div>' + pill('Confirmed', 'good') + '</div>').join('') || empty('No appointments booked yet.')) + '</section>';
}

function home() {
  const entry = patient();
  const requests = data.transfers.map((value, index) => ({ ...value, index })).filter((value) => value.patientKey === entry.key);
  return intro('Patient portal', 'My health', 'Welcome, ' + escape(entry.name) + '. Manage your care and shared records.', button('Open care assistant', 'go:assistant', true, 'chat')) +
    '<div class="grid split"><section class="card">' + title('Connectia health card', 'Patient identity') + '<h3>' + escape(entry.name) +
    '</h3><p class="muted spaced">' + escape(entry.id) + ' · ' + ((data.identity?.links || []).some((link) => link.code === 'abha') ? 'Mock ABHA linked' : 'Manage linked health IDs') +
    '</p><p class="muted spaced">Allergies: ' + escape(entry.allergies) + '</p><div class="spaced">' + button('Manage health IDs', 'go:identities') + '</div></section><section class="card">' +
    title('Transfers and consent', 'Review transfer status and approve one-hour access to the handoff packet.') +
    (requests.map((request) => '<div class="list-item"><div class="row between"><strong>' + escape(data.facilities[request.facility].name) +
      '</strong>' + pill(request.status) + '</div>' + (['Bed confirmed', 'Handoff acknowledged'].includes(request.status) && request.consentRequested ?
      '<div class="actions spaced">' + (request.consentUntil > Date.now() ? pill('Access granted', 'good') + button('Revoke access', 'revoke:' + request.index) :
        request.status === 'Bed confirmed' ? button('Grant one-hour access', 'grant:' + request.index, true) : '') + '</div>' : '') + '</div>').join('') || empty('No hospital transfers.')) +
    '</section><section class="card">' + title('Health timeline', 'Hospital-issued records and follow-up') +
    (prescriptions().map((rx) => '<div class="list-item"><strong>' + escape(rx.text) + '</strong><p class="muted">' + escape(rx.id) + ' · ' + escape(rx.issuer) +
      ' · ' + (rx.superseded ? 'Superseded' : 'Current · Document fingerprint recorded') + '</p></div>').join('') || empty('No prescriptions on file.')) +
    importedRecords() + '<p class="note spaced">Visit summary: Demo intake recorded. Review any medication questions with your care team.</p></section>' + appointments(true) + '</div>';
}

function assistant() {
  const hindi = language === 'hi';
  return intro('Patient portal', 'Care assistant', 'Try a scripted symptom and care-navigation flow in English or Hindi.') +
    '<section class="card"><div class="row between">' + title(hindi ? 'लक्षण बताएं' : 'Tell us your symptoms', 'Demo scenarios · synthetic information only') +
    '<label>Language<select id="language"><option value="en">English</option><option value="hi" ' + (hindi ? 'selected' : '') + '>हिन्दी</option></select></label></div>' +
    '<form class="form" data-form="chat"><label>' + (hindi ? 'डेमो स्थिति चुनें' : 'Choose a sample scenario') +
    '<select name="scenario"><option value="routine">' + (hindi ? 'नियमित स्वास्थ्य परामर्श' : 'Routine care question') +
    '</option><option value="urgent">' + (hindi ? 'आपात स्थिति का उदाहरण' : 'Emergency example') +
    '</option></select></label><button class="button primary">' + (hindi ? 'आगे बढ़ें' : 'Continue') +
    '</button></form>' + (chatResult ? '<div class="note spaced" role="status">' + escape(chatResult) + '</div><div class="actions spaced">' +
    button('Find a doctor', 'go:booking') + button('Emergency options', 'go:ambulance') + '</div>' : '') + '</section>';
}

const sample = 'CONNECTIA DEMO PRESCRIPTION\nPatient: Aarav Sharma\nMedication: Sample medicine\nDirections: [unclear handwriting]';
function scanner() {
  return intro('Patient portal', 'Prescription scanner', 'Review an uploaded image beside a scripted OCR example.') +
    '<div class="grid split"><section class="card">' + title('Prescription image', 'Use a synthetic sample for this demo.') +
      '<label>Preview a local image<input id="scan-file" type="file" accept="image/*"></label><div class="spaced" id="preview">' +
      (previewUrl ? '<img class="preview" alt="Uploaded prescription preview" src="' + previewUrl + '">' : '<pre class="note" style="white-space:pre-wrap">' + escape(sample) + '</pre>') +
      '</div>' + button('Run sample OCR', 'scan', true) + '</section><section class="card">' + title('Review extracted text', 'The sample leaves ambiguous directions for human review.') +
      (scanResult ? '<p class="note" role="status">' + escape(scanResult) + '</p><div class="actions spaced">' + button('Flag unclear directions', 'flag') + '</div>' :
        empty('Run sample OCR to see the review screen. Uploaded images are only previewed locally.')) + '</section></div>';
}

function booking() {
  return intro('Patient portal', 'Book a doctor', 'Choose a specialty and confirm an available demo appointment.') +
    '<div class="grid split"><section class="card">' + title('Find a slot', 'Connectia demo clinic') +
    (data.slots.length ? '<form class="form" data-form="booking"><label>Available appointment<select name="slot">' +
      data.slots.map((item) => '<option value="' + item.id + '">' + escape(item.specialty + ' · ' + formatTime(item.slot)) + '</option>').join('') +
      '</select></label><button class="button primary">Confirm appointment</button><p class="muted" data-form-message aria-live="polite"></p></form>' :
      empty('No upcoming demo appointments are available.')) + '</section>' +
    appointments(true) + '</div>';
}

function ambulance() {
  const request = data.ambulance;
  return intro('Patient portal', 'Ambulance', 'Demonstrate a request and dispatcher acknowledgement with synthetic details.') +
    '<section class="card">' + title('Emergency options', 'In an emergency, call your local emergency service directly. This demo cannot dispatch an ambulance.') +
    '<form class="form" data-form="ambulance"><label>Demo pickup location<input name="location" required placeholder="Demo clinic, east entrance"></label>' +
    '<label>Demo callback<input name="phone" required placeholder="Demo callback number"></label><button class="button primary">Request demo ambulance</button></form>' +
    (request ? '<div class="list-item spaced row between"><div><strong>' + escape(request.location) + '</strong><p class="muted">' +
      escape(request.status) + '</p></div>' + (request.status === 'Pending dispatcher' ? button('Simulate dispatcher acknowledgement', 'dispatch') : pill('Acknowledged', 'good')) + '</div>' : '') + '</section>';
}

function nutrition() {
  return intro('Patient portal', 'Nutrition', 'Explore general meal examples using synthetic preferences.') +
    '<section class="card">' + title('Meal preferences', 'This preview uses a fixed menu. Condition-specific nutrition requires professional review.') +
    '<form class="form" data-form="meal"><label>Preference<select name="preference"><option value="plant">Plant-based</option><option value="mixed">Mixed diet</option></select></label>' +
    '<label>Food allergies<select name="allergies"><option value="none">None reported</option><option value="review">An allergy is present or uncertain</option></select></label>' +
    '<button class="button primary">Show example</button></form>' + (mealResult ? '<p class="note spaced" role="status">' + escape(mealResult) + '</p>' : '') + '</section>';
}

const views = {
  overview, patients, records, home, identities, assistant, booking, ambulance, nutrition, scan: scanner,
  transfers: () => intro('Hospital workspace', 'Transfers & capacity', 'Coordinate beds and consented handoffs across the demo network.',
    (can('coordinator') && patient() ? button('New transfer', 'new-transfer', true, 'plus') : '')) + '<div class="grid columns">' + transferList(true) + capacity(true) + '</div>',
  schedule: () => intro('Hospital workspace', 'Appointments', 'See confirmed bookings from the patient portal.') + appointments(false),
};


const labels = {
  awaiting_confirmation: 'Awaiting confirmation', needs_reroute: 'Needs reroute', bed_confirmed: 'Bed confirmed',
  handoff_acknowledged: 'Handoff acknowledged', completed: 'Completed', cancelled: 'Cancelled',
  pending: 'Pending dispatcher', demo_acknowledged: 'Demo dispatcher acknowledged',
};

function renderLogin() {
  app.innerHTML = '<main class="login" id="content"><div class="brand"><span class="logo">' + icon('pulse') +
    '</span>Connectia</div><section class="card"><h1>Sign in</h1><p class="muted spaced">Use your assigned hospital or patient demo account.</p>' +
    '<form class="form spaced" data-form="login"><label>Email<input name="email" type="email" required autocomplete="username"></label>' +
    '<label>Password<input name="password" type="password" required autocomplete="current-password"></label>' +
    '<button class="button primary">Sign in</button><p class="muted" data-form-message aria-live="polite">' +
    escape(loginError) + '</p></form></section></main>';
}

function render() {
  if (!signedIn()) return renderLogin();
  if (!profile) {
    app.innerHTML = '<main id="content"><p role="status">Loading your Connectia workspace…</p></main>';
    return;
  }
  if (!active) {
    app.innerHTML = '<main id="content" class="login"><section class="card"><h1>Access pending</h1>' +
      '<p class="muted spaced">Ask the demo administrator to assign your hospital membership or link your patient record.</p><div class="spaced">' +
      button('Sign out', 'logout') + '</div></section></main>';
    return;
  }
  const navigation = active.facility ? hospital : portal;
  app.innerHTML = '<div class="shell"><aside class="sidebar"><div class="brand"><span class="logo">' + icon('pulse') +
    '</span>Connectia</div><p class="nav-label">' + (active.facility ? 'Hospital workspace' : 'Patient portal') +
    '</p><nav aria-label="Workspace">' + Object.entries(navigation).map(([key, [label, glyph]]) =>
      '<button data-action="go:' + key + '" ' + (page === key ? 'aria-current="page"' : '') + '>' + icon(glyph) + label + '</button>').join('') +
    '</nav><div class="sidebar-bottom">' + button('Sign out', 'logout') + '</div></aside><div><header class="topbar"><span>' +
    escape(active.name || patient()?.id || 'Patient portal') + '</span><div class="top-meta">' + pill('Demo workspace', 'demo') +
    (profile.access.length > 1 ? '<label>Workspace<select id="workspace-select">' +
      profile.access.map((entry, index) => '<option value="' + index + '"' + (entry === active ? ' selected' : '') + '>' +
        escape(entry.facility ? entry.name + ' · ' + entry.role : 'Patient portal') + '</option>').join('') + '</select></label>' :
      pill(active.role || 'Patient')) + '</div></header><main id="content" tabindex="-1">' + views[page]() + '</main></div></div>';
}

async function refresh({ repaint = true } = {}) {
  const version = ++readyVersion;
  const [result, identity] = await Promise.all([rpc('snapshot'), active?.facility ? null : identityDemo('overview')]);
  result.identity = identity;
  if (version !== readyVersion) return;
  result.transfers = result.transfers.map((entry) => ({
    ...entry, status: labels[entry.status], deadline: Date.parse(entry.deadline), consentUntil: Date.parse(entry.consentUntil) || 0,
    facility: result.facilities.findIndex((facility) => facility.id === entry.facilityKey),
  }));
  if (result.ambulance) result.ambulance.status = labels[result.ambulance.status];
  const hasChange = JSON.stringify(data) !== JSON.stringify(result);
  data = result;
  if (repaint && hasChange) render();
}

function navigate(target) {
  const routes = active?.facility ? hospital : portal;
  if (!Object.hasOwn(routes, target)) return;
  page = target;
  if (location.hash !== '#' + target) history.pushState(null, '', '#' + target);
  render();
  document.querySelector('main').focus();
  window.scrollTo(0, 0);
  if (!busy) refresh().catch(reportError);
}

async function loadProfile() {
  profile = await workspace('profile');
  profile.access = [...profile.memberships, ...(profile.patient ? [{ name: 'Patient portal' }] : [])];
  const target = location.hash.slice(1);
  active = (Object.hasOwn(portal, target) && profile.patient ? profile.access.at(-1) : profile.access[0]);
  if (active) {
    await refresh({ repaint: false });
    const routes = active.facility ? hospital : portal;
    page = Object.hasOwn(routes, target) ? target : active.facility ? 'overview' : 'home';
  }
  render();
}

function reportError(error) {
  if (!signedIn() || error.status === 401) {
    announce('Your session expired. Sign in again.');
    signOut().catch(() => {}).finally(() => { resetSession(); render(); });
  } else {
    announce(error.code === '42501' ? 'Your account does not have access to this action.' :
      error.code === '23505' ? 'This record or slot has already been used.' : error.message);
  }
}

function resetSession() {
  ++readyVersion;
  profile = null;
  active = null;
  selectedPatient = null;
  loginError = '';
  identityFormat = undefined;
  identitySample = 0;
  chatResult = scanResult = mealResult = verifyResult = '';
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = null;
  data = blank();
}

function modal(heading, form, fields, label) {
  dialog.innerHTML = '<div class="section-title row between"><h2 id="dialog-title">' + heading + '</h2>' +
    button('Close', 'close') + '</div><form class="form" data-form="' + form + '">' + fields +
    '<button class="button primary">' + label + '</button><p class="muted" data-form-message aria-live="polite"></p></form>';
  dialog.showModal();
}

function transferForm(previous) {
  const options = data.facilities.filter((facility) => facility.status === 'Available' && facility.beds > 0 &&
    facility.id !== active.facility && facility.id !== previous?.facilityKey);
  if (!options.length) return announce('No other current ICU listings are available.');
  if (!previous && !patient()) return announce('Register or select a patient first.');
  modal(previous ? 'Reroute transfer' : 'New ICU transfer', previous ? 'reroute' : 'transfer',
    (previous ? '<input type="hidden" name="item" value="' + previous.key + '">' :
      '<input type="hidden" name="patient" value="' + patient().key + '"><p class="note">Patient: ' + escape(patient().name) + '</p>') +
    '<label>Receiving facility<select name="destination">' + options.map((facility) =>
      '<option value="' + facility.id + '">' + escape(facility.name) + '</option>').join('') + '</select></label>' +
    (previous ? '' : '<label>Transfer reason<textarea required name="reason" maxlength="300"></textarea></label>'), 'Send request');
}

function issueForm(previous) {
  modal(previous ? 'Correct prescription' : 'Issue prescription', 'issue',
    (previous ? '<input type="hidden" name="item" value="' + previous.key + '">' : '') +
    '<input type="hidden" name="patient" value="' + patient().key + '"><p class="note">Patient: ' + escape(patient().name) +
    '</p><label>Issued by<input required name="issuer" value="' + escape(previous?.issuer || 'Demo clinician') + '" maxlength="80"></label>' +
    '<label>Synthetic prescription text<textarea required name="text" maxlength="1500">' + escape(previous?.text || '') +
    '</textarea></label>', previous ? 'Issue corrected prescription' : 'Issue prescription');
}

const transferActions = {
  confirm: 'Receiving facility confirmed a bed.', decline: 'Request declined.', consent: 'Consent request saved.',
  grant: 'One-hour access granted.', revoke: 'Handoff access revoked.', complete: 'Transfer completed.',
};

async function handleAction(action) {
  const [type, argument] = action.split(':');
  if (type === 'close') return dialog.close();
  if (type === 'go') return navigate(argument);
  if (busy) return;
  if (type === 'logout') {
    ++readyVersion;
    try { await signOut(); } finally { resetSession(); render(); }
    return;
  }
  const transfer = data.transfers[Number(argument)];
  if (type === 'new-transfer' || type === 'reroute') return transferForm(type === 'reroute' ? transfer : null);
  if (type === 'new-patient') return modal('Register patient', 'register',
    '<label>Synthetic patient name<input required name="name" maxlength="80"></label>' +
    '<label>Allergies<input name="allergies" maxlength="120" placeholder="None reported"></label>' +
    '<p class="muted">The patient can link a mock health ID after signing in.</p>', 'Create Connectia ID');
  if (type === 'patient') {
    selectedPatient = data.patients[Number(argument)].key;
    verifyResult = '';
    return render();
  }
  if (type === 'issue' || type === 'correct') return issueForm(prescriptions().find((entry) => entry.id === argument));
  if (type === 'identity-scan') {
    const format = data.identity.formats.find((item) => item.code === identityFormat) || data.identity.formats[0];
    const input = document.querySelector('#identity-value');
    input.value = format.samples[identitySample].value;
    input.focus();
    return announce('Sample field copied. Review the identifier before linking.');
  }
  if (type === 'identity-import' || type === 'identity-unlink') {
    const isImport = type === 'identity-import';
    const link = data.identity.links.find((item) => item.id === argument);
    if (!link) return;
    return modal(isImport ? 'Import sample record' : 'Unlink demo ID', type,
      '<input type="hidden" name="id" value="' + link.id + '">' + (isImport
        ? '<p>Import the synthetic ' + escape(link.kind.toLowerCase()) + ' into your Connectia timeline. A receiving hospital can see its summary while your transfer consent is active.</p>' +
          '<label class="identity-consent"><input type="checkbox" name="consent" required> I approve this mock import.</label>'
        : '<p>The mock ID and its imported summary will be removed from your timeline. You can link the sample again later.</p>'),
      isImport ? 'Approve and import' : 'Unlink ID');
  }
  if (type === 'scan') {
    scanResult = 'Sample medicine was identified. Directions are unclear. Ask the issuing clinician or pharmacist to review this line.';
    return render();
  }
  busy = true;
  try {
    if (type === 'handoff') {
      const [record, imported] = await Promise.all([rpc(type, { item: transfer.key }),
        identityDemo('handoff', { facility: active.facility, item: transfer.key })]);
      modal('Transfer handoff', 'ack', '<input type="hidden" name="item" value="' + transfer.key +
        '"><div class="note"><strong>' + escape(record.name) + ' · ' + escape(record.id) +
        '</strong><p>Transfer reason: ' + escape(record.reason) + '</p><p>Allergies: ' + escape(record.allergies || 'None reported') +
        '</p><p>Medication record: ' + escape(record.medication || 'None documented') + '</p></div>' + (imported.length ? '<div><strong>Imported demo summaries</strong>' +
          imported.map((item) => '<p>' + escape(item.title + ' · ' + item.jurisdiction + ' · ' + item.date) + '</p>').join('') + '</div>' : ''), 'Acknowledge handoff');
      return;
    }
    if (type === 'capacity') {
      const facility = data.facilities[Number(argument)];
      await rpc(type, { stale: facility.status !== 'Stale' });
    } else if (type === 'flag') await rpc(type);
    else if (type === 'dispatch') await rpc(type, { item: data.ambulance.key });
    else if (Object.hasOwn(transferActions, type)) await rpc(type, { item: transfer.key });
    else return;
    await refresh({ repaint: false });
    render();
    announce(transferActions[type] || { capacity: 'Facility listing updated.', flag: 'Review request saved.', dispatch: 'Demo dispatcher acknowledged.' }[type]);
  } finally {
    busy = false;
  }
}

document.addEventListener('click', (event) => {
  const control = event.target.closest('[data-action]');
  if (control) handleAction(control.dataset.action).catch(reportError);
});

document.addEventListener('change', async (event) => {
  const { id, value } = event.target;
  if (id === 'workspace-select' && !busy) {
    busy = true;
    const previous = active;
    active = profile.access[Number(value)];
    try {
      await refresh({ repaint: false });
      selectedPatient = null;
      verifyResult = '';
      navigate(active.facility ? 'overview' : 'home');
    } catch (error) {
      active = previous;
      render();
      reportError(error);
    } finally { busy = false; }
  }
  if (id === 'identity-format' || id === 'identity-sample') {
    if (id === 'identity-format') { identityFormat = value; identitySample = 0; }
    else identitySample = Number(value);
    render();
    document.getElementById(id)?.focus();
  }
  if (id === 'language') {
    language = value;
    chatResult = '';
    render();
    document.querySelector('#language').focus();
  }
  if (id === 'scan-file') {
    const file = event.target.files[0];
    if (!file || !file.type.startsWith('image/')) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(file);
    document.querySelector('#preview').innerHTML = '<img class="preview" alt="Uploaded prescription preview" src="' + previewUrl + '">';
  }
});

const confirmations = {
  transfer: 'Transfer request saved.', reroute: 'Transfer rerouted.', ack: 'Receiving team acknowledged the handoff.',
  booking: 'Demo appointment confirmed.', ambulance: 'Simulated request entered the dispatch queue.',
};

document.addEventListener('submit', async (event) => {
  const form = event.target;
  const type = form.dataset.form;
  if (!type) return;
  event.preventDefault();
  if (busy) return;
  const values = Object.fromEntries(new FormData(form));
  const message = (text) => {
    const output = form.querySelector('[data-form-message]');
    if (output) output.textContent = text;
    else announce(text);
  };
  const submit = form.querySelector('button:not([type])');
  busy = true;
  if (submit) submit.disabled = true;
  try {
    if (type === 'login') {
      await signIn(values.email.trim(), values.password);
      await loadProfile();
      return;
    }
    if (type.startsWith('identity-')) {
      const operation = type.slice('identity-'.length);
      if (operation === 'link') values.code = identityFormat || data.identity.formats[0].code;
      if (operation === 'import') values.consent = values.consent === 'on';
      await identityDemo(operation, values);
      await refresh({ repaint: false });
      if (dialog.open) dialog.close();
      render();
      announce({ link: 'Mock identity linked.', import: 'Sample record imported.', unlink: 'Demo ID unlinked.' }[operation]);
      return;
    }
    if (type === 'meal') {
      mealResult = values.allergies === 'review' ? 'Ask a clinician or dietitian to confirm suitable ingredients before choosing a meal.' :
        values.preference === 'plant' ? 'Example meal: lentils, rice, cucumber, and fruit.' : 'Example meal: rice, cooked vegetables, grilled chicken, and fruit.';
      return render();
    }
    if (type === 'chat') {
      chatResult = values.scenario === 'urgent'
        ? (language === 'hi' ? 'आपात स्थिति में स्थानीय आपातकालीन सेवा को तुरंत कॉल करें।' : 'In an emergency, call your local emergency service immediately.')
        : (language === 'hi' ? 'सामान्य चिकित्सक से मिलने का समय चुनें।' : 'For this sample scenario, explore a routine general practice appointment.');
      return render();
    }
    if (type === 'verify') {
      const result = await rpc(type, { patient: patient().key, reference: values.id, text: values.text });
      verifyResult = result.result;
      return render();
    }
    if (type === 'booking') values.item = values.slot;
    const result = await rpc(type, values);
    if (type === 'register') selectedPatient = result.patient;
    if (dialog.open) dialog.close();
    await refresh({ repaint: false });
    if (type === 'transfer' || type === 'reroute') navigate('transfers');
    else render();
    announce(result.reference ? result.reference + ' saved.' : confirmations[type]);
  } catch (error) {
    if (type === 'login' && signedIn()) await signOut().catch(() => {});
    if (type !== 'login' && (!signedIn() || error.status === 401)) reportError(error);
    else message(error.code === '42501' ? 'Your account does not have access to this action.' :
      error.code === '23505' ? 'That slot or document has already been used.' : error.message);
  } finally {
    if (submit) submit.disabled = false;
    busy = false;
  }
});

window.addEventListener('hashchange', () => navigate(location.hash.slice(1)));
setInterval(() => {
  if (active && !busy && !dialog.open && !document.querySelector('main form :focus')) {
    refresh().catch((error) => { if (error.status === 401 || !signedIn()) reportError(error); });
  }
}, 3500);
if (signedIn()) loadProfile().catch((error) => {
  loginError = error.message;
  signOut().catch(() => {}).finally(renderLogin);
});
else renderLogin();

function importedRecords() {
  return (data.identity?.links || []).filter((link) => link.imported).map((link) => {
    const format = data.identity.formats.find((entry) => entry.code === link.code);
    return '<div class="list-item"><strong>' + escape(link.title) + '</strong><p class="muted">' +
      escape(link.kind + ' · ' + format.jurisdiction + ' · ' + link.date + ' · Mock import') +
      '</p><p>' + escape(link.summary) + '</p></div>';
  }).join('');
}

function identities() {
  const { formats, links } = data.identity;
  const format = formats.find((entry) => entry.code === identityFormat) || formats[0];
  const sample = format.samples[identitySample];
  const value = ['nhs', 'hc'].includes(format.code)
    ? sample.value.replace(/^(...)(...)(.*)$/, '$1 $2 $3')
    : format.code === 'mbi' ? sample.value.replace(/^(.{4})(.{3})(.*)$/, '$1-$2-$3') : sample.value;
  const rows = links.map((link) => {
    const issuer = formats.find((entry) => entry.code === link.code);
    return '<div class="list-item"><div class="row between"><strong>' + escape(issuer.label) + '</strong>' +
      pill(link.imported ? 'Imported' : 'Mock linked', link.imported ? 'good' : 'demo') + '</div><p class="muted">' +
      escape(issuer.jurisdiction + ' · •••• ' + link.last4 + ' · ' + link.kind) + '</p><div class="actions spaced">' +
      (link.imported ? '' : button('Import sample record', 'identity-import:' + link.id, true)) +
      button('Unlink demo ID', 'identity-unlink:' + link.id) + '</div></div>';
  }).join('');
  return intro('Patient portal', 'Health IDs', 'Link sample health IDs to ' + escape(patient().id) + ' and bring their records into one timeline.') +
    '<div class="grid split"><section class="card">' + title('Link an identity', 'Use the supplied mock samples. No external service is contacted.') +
    '<form class="form" data-form="identity-link"><label>Issuing system<select id="identity-format">' +
    formats.map((entry) => '<option value="' + entry.code + '"' + (entry === format ? ' selected' : '') + '>' +
      escape(entry.jurisdiction + ' · ' + entry.label) + '</option>').join('') + '</select></label>' +
    (format.samples.length > 1 ? '<label>Sample layout<select id="identity-sample">' +
      format.samples.map((entry, index) => '<option value="' + index + '"' + (index === identitySample ? ' selected' : '') + '>' +
        escape(entry.document) + '</option>').join('') + '</select></label>' : '') +
    '<div class="identity-document identity-' + format.layout + '"><div class="row between"><strong>' + escape(sample.document) +
    '</strong>' + pill('Sample', 'demo') + '</div><p class="muted">' + escape(format.issuer) +
    '</p><p class="identity-field">' + escape(format.label) + '<strong>' + escape(value) +
    '</strong></p><p class="muted">' + escape(format.layout_hint) + '</p></div>' +
    '<div>' + button('Simulate scan', 'identity-scan') + '</div>' +
    '<label>Identifier<input required name="value" id="identity-value" maxlength="80" autocomplete="off" spellcheck="false" placeholder="' +
    escape(format.format_hint) + '"></label><button class="button primary">Check and link</button>' +
    '<p class="muted" data-form-message aria-live="polite"></p></form><a href="' + escape(format.source_url) +
    '" target="_blank" rel="noreferrer">Official format reference</a></section><div class="grid"><section class="card">' +
    title('Linked identities', 'Mock matches are scoped to the issuing system.') + (rows || empty('No sample identities linked yet.')) +
    '</section><section class="card">' + title('Imported timeline', 'Sample documents with their original source.') +
      (importedRecords() || empty('Approve a record import to see it here.')) + '</section></div></div>';
}
