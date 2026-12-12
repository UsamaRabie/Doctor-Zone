// Doctor-Zone regression suite. Self-contained: it talks to the API the suite
// started and to the throwaway database through mongoose.
const path = require('path');
const REPO = process.env.DZ_REPO || path.resolve(__dirname, '..', '..');
const API_PORT = process.env.DZ_API_PORT || '5055';
const MONGO_URI_FILE = process.env.DZ_MONGO_URI_FILE || '/tmp/mongo-uri.txt';
const fs = require('fs');
const mongoose = require(path.join(REPO, 'backend', 'node_modules', 'mongoose'));

const API = `http://127.0.0.1:${API_PORT}/api`;
const ADMIN_PASSWORD = process.env.TEST_ADMIN_PASSWORD || 'FirstPass123!';
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${name} | ${detail}`);
}
async function call(pathname, { method = 'GET', body, token } = {}) {
  const res = await fetch(API + pathname, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try { json = await res.json(); } catch { json = null; }
  return { status: res.status, json };
}
const toDateKey = (d) => {
  const date = new Date(d);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

let db;
async function register(name, email, role) {
  return call('/auth/register', { method: 'POST', body: { name, email, password: 'secret123', role } });
}
async function makeDoctor(adminToken, name, email) {
  const reg = await register(name, email, 'doctor');
  const userId = reg.json?.user?._id;
  const doc = await db.collection('doctors').findOne({ user: new mongoose.Types.ObjectId(userId) });
  await call(`/admin/doctors/${doc._id}/verify`, { method: 'PUT', token: adminToken });
  const login = await call('/auth/login', { method: 'POST', body: { email, password: 'secret123' } });
  return { userId, doctorId: doc._id.toString(), token: login.json?.token };
}
function allSlots(view) {
  const out = [];
  for (const day of view.weeklyView || []) {
    for (const slot of day.slots || []) out.push({ ...slot, dateKey: toDateKey(day.date), dayName: day.dayName });
  }
  return out;
}
// A slot is only bookable if it is still an hour or more away: the clinic
// clock moves during the day, and a morning slot is gone by lunchtime.
function isFutureSlot(slot) {
  const when = new Date(slot.date);
  const [hours, minutes] = String(slot.startTime || '00:00').split(':').map(Number);
  when.setHours(hours, minutes, 0, 0);
  return when.getTime() > Date.now() + 60 * 60 * 1000;
}

const freeSlots = (view) => allSlots(view).filter((s) => !s.isBooked && !s.isBlocked && isFutureSlot(s));

(async () => {
  const uri = fs.readFileSync(MONGO_URI_FILE, 'utf8').trim();
  await mongoose.connect(uri);
  db = mongoose.connection.db;

  const adminLogin = await call('/auth/login', { method: 'POST', body: { email: 'admin@test.com', password: ADMIN_PASSWORD } });
  const adminToken = adminLogin.json?.token;
  check('admin login', !!adminToken, `HTTP ${adminLogin.status}`);

  const doc1 = await makeDoctor(adminToken, 'د. كريم', 'docp1@test.com');
  const doc2 = await makeDoctor(adminToken, 'د. هالة', 'docp2@test.com');
  check('two approved doctors', !!doc1.token && !!doc2.token, `${doc1.doctorId} / ${doc2.doctorId}`);

  const pat1 = await register('مريض مؤكد', 'patp1@test.com', 'patient');
  const pat2 = await register('مريض منتظر', 'patp2@test.com', 'patient');
  const p1 = pat1.json?.token;
  const p2 = pat2.json?.token;
  const patientDoc1 = await db.collection('patients').findOne({ user: new mongoose.Types.ObjectId(pat1.json?.user?._id) });
  const patientDoc2 = await db.collection('patients').findOne({ user: new mongoose.Types.ObjectId(pat2.json?.user?._id) });
  check('patients have profile records', !!patientDoc1 && !!patientDoc2, `${patientDoc1?._id} / ${patientDoc2?._id}`);

  // ---------- the tester's path: book as patient, accept as doctor ----------
  const view = await call('/doctors/weekly-view', { token: doc1.token });
  const slots = freeSlots(view.json || {});
  check('doctor has free slots to book', slots.length >= 2, `${slots.length} free`);

  const book1 = await call('/appointments', {
    method: 'POST', token: p1,
    body: { doctorId: doc1.doctorId, date: slots[0].dateKey, startTime: slots[0].startTime, endTime: slots[0].endTime, reason: 'كشف' },
  });
  check('patient books an appointment', book1.status === 201, `HTTP ${book1.status} ${book1.json?.message || ''}`);
  const appt1 = await db.collection('appointments').findOne({
    doctor: new mongoose.Types.ObjectId(doc1.doctorId), startTime: slots[0].startTime,
    date: { $gte: new Date(slots[0].dateKey + 'T00:00:00'), $lt: new Date(slots[0].dateKey + 'T23:59:59') },
  });
  check('the booking is stored as pending', !!appt1 && appt1.status === 'pending', `status=${appt1?.status}`);

  const beforeAccept = await call('/doctors/patients', { token: doc1.token });
  const beforeRow = (beforeAccept.json?.patients || []).find((row) => String(row._id) === String(patientDoc1._id));
  check('the pending patient already shows in the list', beforeAccept.status === 200 && !!beforeRow, `HTTP ${beforeAccept.status}, rows=${(beforeAccept.json?.patients || []).length}`);
  check('a pending patient is marked not-yet-confirmed', beforeRow && beforeRow.hasConfirmed === false, `hasConfirmed=${beforeRow?.hasConfirmed}`);

  const accept = await call(`/appointments/${appt1._id}/status`, { method: 'PUT', token: doc1.token, body: { status: 'confirmed' } });
  check('doctor accepts the appointment', accept.status === 200, `HTTP ${accept.status} ${accept.json?.message || ''}`);

  const afterAccept = await call('/doctors/patients', { token: doc1.token });
  const row1 = (afterAccept.json?.patients || []).find((row) => String(row._id) === String(patientDoc1._id));
  check('the confirmed patient is in the المرضى list', afterAccept.status === 200 && !!row1, `HTTP ${afterAccept.status}`);
  check('the row says the file can be opened', row1 && row1.hasConfirmed === true, `hasConfirmed=${row1?.hasConfirmed}, count=${row1?.appointmentCount}`);
  check('the row carries what the card shows', row1 && !!row1.user?.name && row1.appointmentCount >= 1, `name=${row1?.user?.name} appointments=${row1?.appointmentCount}`);

  // the page the card links to
  const file1 = await call(`/patients/${patientDoc1._id}/full-history`, { token: doc1.token });
  check('/patients/[id] opens for the confirmed patient', file1.status === 200 && !!file1.json?.patient, `HTTP ${file1.status} ${file1.json?.message || ''}`);

  // treatment from that page (the dead end the tester hit)
  const treat = await call(`/appointments/${appt1._id}/treatment`, { method: 'PUT', token: doc1.token, body: { treatment: 'راحة تامة لمدة يومين' } });
  check('doctor can write a treatment from the patient file', treat.status === 200, `HTTP ${treat.status} ${treat.json?.message || ''}`);
  const treatSeen = await call(`/patients/${patientDoc1._id}/full-history`, { token: doc1.token });
  const treatments = treatSeen.json?.treatments || [];
  const stored = await db.collection('appointments').findOne({ _id: new mongoose.Types.ObjectId(appt1._id) });
  check('the treatment shows in the patient file',
    treatments.some((t) => (t.treatment || '').includes('راحة تامة')),
    `${treatments.length} treatments, appointment holds ${JSON.stringify(stored?.treatment || null)}, familyMemberId=${JSON.stringify(stored?.familyMemberId ?? 'absent')}`);

  // a second, still-pending patient
  const view2 = await call('/doctors/weekly-view', { token: doc1.token });
  const slots2 = freeSlots(view2.json || {});
  const book2 = await call('/appointments', {
    method: 'POST', token: p2,
    body: { doctorId: doc1.doctorId, date: slots2[0].dateKey, startTime: slots2[0].startTime, endTime: slots2[0].endTime, reason: 'كشف' },
  });
  check('a second patient books', book2.status === 201, `HTTP ${book2.status}`);
  const list2 = await call('/doctors/patients', { token: doc1.token });
  const row2 = (list2.json?.patients || []).find((row) => String(row._id) === String(patientDoc2._id));
  const file2 = await call(`/patients/${patientDoc2._id}/full-history`, { token: doc1.token });
  check('the pending patient is listed but not linked', row2 && row2.hasConfirmed === false, `hasConfirmed=${row2?.hasConfirmed}`);
  check('the file stays closed until the appointment is confirmed', file2.status === 403, `HTTP ${file2.status}`);

  // ---------- scoping ----------
  const doc2List = await call('/doctors/patients', { token: doc2.token });
  const leaked = (doc2List.json?.patients || []).filter((row) => [String(patientDoc1._id), String(patientDoc2._id)].includes(String(row._id)));
  check("a doctor never sees another doctor's patients", doc2List.status === 200 && leaked.length === 0, `HTTP ${doc2List.status}, leaked=${leaked.length}`);

  const assist = await call('/doctors/assistants', { method: 'POST', token: doc1.token, body: { name: 'مساعد كريم', email: 'assistp@test.com', password: 'assist123' } });
  const alogin = await call('/auth/login', { method: 'POST', body: { email: 'assistp@test.com', password: 'assist123' } });
  const aToken = alogin.json?.token;
  // 79f33f5 gives the assistant the doctor's patient list and patient file, scoped to their doctor.
  const docListNow = await call('/doctors/patients', { token: doc1.token });
  const aList = await call('/doctors/patients', { token: aToken });
  const doctorIds = (docListNow.json?.patients || []).map((row) => String(row._id)).sort();
  const asstIds = (aList.json?.patients || []).map((row) => String(row._id)).sort();
  check("assistant reads exactly their doctor's patient list",
    aList.status === 200 && doctorIds.length > 0 && JSON.stringify(asstIds) === JSON.stringify(doctorIds),
    `HTTP ${aList.status}, rows=${asstIds.length}, sameAsDoctor=${JSON.stringify(asstIds) === JSON.stringify(doctorIds)}`);

  // a patient who belongs to the other doctor, booked and confirmed there
  const pat3 = await register('مريض الطبيب الآخر', 'patp3@test.com', 'patient');
  const p3 = pat3.json?.token;
  const patientDoc3 = await db.collection('patients').findOne({ user: new mongoose.Types.ObjectId(pat3.json?.user?._id) });
  const viewOther = await call('/doctors/weekly-view', { token: doc2.token });
  const slotOther = freeSlots(viewOther.json || {})[0];
  const bookOther = await call('/appointments', {
    method: 'POST', token: p3,
    body: { doctorId: doc2.doctorId, date: slotOther.dateKey, startTime: slotOther.startTime, endTime: slotOther.endTime, reason: 'كشف' },
  });
  const apptOther = await db.collection('appointments').findOne({
    doctor: new mongoose.Types.ObjectId(doc2.doctorId), startTime: slotOther.startTime,
    date: { $gte: new Date(slotOther.dateKey + 'T00:00:00'), $lt: new Date(slotOther.dateKey + 'T23:59:59') },
  });
  await call(`/appointments/${apptOther._id}/status`, { method: 'PUT', token: doc2.token, body: { status: 'confirmed' } });
  const asstOtherFile = await call(`/patients/${patientDoc3._id}/full-history`, { token: aToken });
  const asstOwnFile = await call(`/patients/${patientDoc1._id}/full-history`, { token: aToken });
  check("assistant is refused another doctor's patient file",
    bookOther.status === 201 && asstOtherFile.status === 403 && asstOwnFile.status === 200,
    `booking=${bookOther.status} other=${asstOtherFile.status} own=${asstOwnFile.status}`);

  const asstStats = await call('/doctors/stats/dashboard', { token: aToken });
  const asstMe = await call('/doctors/me', { token: aToken });
  const asstManage = await call('/doctors/assistants', { token: aToken });
  check('assistant keeps no doctor-only access',
    asstStats.status === 403 && asstMe.status === 403 && asstManage.status === 403,
    `stats=${asstStats.status} me=${asstMe.status} assistants=${asstManage.status}`);
  const pList = await call('/doctors/patients', { token: p1 });
  check('patient cannot read the patient list', pList.status === 403, `HTTP ${pList.status}`);
  const anonList = await call('/doctors/patients');
  check('anonymous cannot read the patient list', anonList.status === 401, `HTTP ${anonList.status}`);
  const search = await call('/doctors/patients?search=مؤكد', { token: doc1.token });
  check('the patient list search filters', search.status === 200 && (search.json?.patients || []).length === 1, `HTTP ${search.status}, rows=${(search.json?.patients || []).length}`);

  // ---------- public browsing + real landing numbers ----------
  const anonDoctors = await call('/doctors');
  check('anonymous can list doctors', anonDoctors.status === 200 && (anonDoctors.json?.doctors || []).length >= 2, `HTTP ${anonDoctors.status}, ${(anonDoctors.json?.doctors || []).length} doctors`);
  const anonOne = await call(`/doctors/${doc1.doctorId}`);
  check('anonymous can open a doctor page', anonOne.status === 200 && !!anonOne.json?.doctor, `HTTP ${anonOne.status}`);
  const anonSmart = await call('/doctors/smart-search?q=صداع');
  check('anonymous can use the symptom search', anonSmart.status === 200, `HTTP ${anonSmart.status}`);

  const stats = await call('/doctors/public-stats');
  const dbDoctors = await db.collection('doctors').countDocuments({ isApproved: true });
  const dbPatients = await db.collection('patients').countDocuments({});
  const dbAppointments = await db.collection('appointments').countDocuments({});
  const dbSpecialties = (await db.collection('doctors').distinct('specialty', { isApproved: true, specialty: { $nin: ['', null] } })).length;
  const s = stats.json?.stats || {};
  check('public stats need no account', stats.status === 200, `HTTP ${stats.status}`);
  check('public stats are the real counts',
    s.doctors === dbDoctors && s.patients === dbPatients && s.appointments === dbAppointments && s.specialties === dbSpecialties,
    `api=${JSON.stringify(s)} db=${JSON.stringify({ doctors: dbDoctors, patients: dbPatients, appointments: dbAppointments, specialties: dbSpecialties })}`);

  // ---------- مواعيد محذوفة: the restore list the tester could not finish ----------
  const view3 = await call('/doctors/weekly-view', { token: doc1.token });
  const target = freeSlots(view3.json || {})[0];
  const dayKey = { 'الأحد': 'sunday', 'الإثنين': 'monday', 'الثلاثاء': 'tuesday', 'الأربعاء': 'wednesday', 'الخميس': 'thursday', 'الجمعة': 'friday', 'السبت': 'saturday' }[target.dayName] || target.dayName;
  const del = await call(`/doctors/slots/${dayKey}/${target.slotId}`, { method: 'DELETE', token: doc1.token });
  const deletedList = await call('/doctors/slots/deleted', { token: doc1.token });
  const listed = (deletedList.json?.deletedSlots || []).find((d) => d.startTime === target.startTime && toDateKey(d.date) === target.dateKey);
  check('a deleted slot shows in مواعيد محذوفة', del.status === 200 && !!listed, `HTTP ${del.status}, listed=${!!listed}, rows=${(deletedList.json?.deletedSlots || []).length}`);

  const restore = await call('/doctors/slots/restore', { method: 'POST', token: doc1.token, body: { day: dayKey, date: target.dateKey, startTime: target.startTime } });
  const deletedAfter = await call('/doctors/slots/deleted', { token: doc1.token });
  const stillListed = (deletedAfter.json?.deletedSlots || []).find((d) => d.startTime === target.startTime && toDateKey(d.date) === target.dateKey);
  const view4 = await call('/doctors/weekly-view', { token: doc1.token });
  const back = allSlots(view4.json || {}).find((s2) => s2.slotId === target.slotId);
  check('restoring removes it from the list and puts the slot back', restore.status === 200 && !stillListed && !!back && !back.isBlocked, `HTTP ${restore.status}, listed=${!!stillListed}, back=${!!back}`);

  const failed = results.filter((r) => !r.ok);
  console.log(`\n===== ${results.length - failed.length}/${results.length} checks passed =====`);
  await mongoose.disconnect();
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error('HARNESS ERROR', e); process.exit(1); });
