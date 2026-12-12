// Doctor-Zone regression suite. Self-contained: it talks to the API the suite
// started and to the throwaway database through mongoose.
const path = require('path');
const REPO = process.env.DZ_REPO || path.resolve(__dirname, '..', '..');
const API_PORT = process.env.DZ_API_PORT || '5055';
const MONGO_URI_FILE = process.env.DZ_MONGO_URI_FILE || '/tmp/mongo-uri.txt';
const fs = require('fs');
const { io } = require('socket.io-client');
const mongoose = require(path.join(REPO, 'backend', 'node_modules', 'mongoose'));

const API = `http://127.0.0.1:${API_PORT}/api`;
const SOCKET = `http://127.0.0.1:${API_PORT}`;
const ADMIN_PASSWORD = process.env.TEST_ADMIN_PASSWORD || 'FirstPass123!';
const results = [];

function check(name, ok, detail) {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${name} | ${detail}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(pathname, { method = 'GET', body, token } = {}) {
  const res = await fetch(API + pathname, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return { status: res.status, json };
}

async function register(name, email, role) {
  return call('/auth/register', { method: 'POST', body: { name, email, password: 'secret123', role } });
}

// A slot is only bookable if it is still an hour or more away: the clinic
// clock moves during the day, and a morning slot is gone by lunchtime.
function isFutureSlot(slot) {
  const when = new Date(slot.date);
  const [hours, minutes] = String(slot.startTime || '00:00').split(':').map(Number);
  when.setHours(hours, minutes, 0, 0);
  return when.getTime() > Date.now() + 60 * 60 * 1000;
}

function firstFreeSlot(doctor) {
  for (const wh of doctor.workingHours || []) {
    for (const s of wh.slots || []) {
      if (!s.isBooked && !s.isBlocked && isFutureSlot(s)) return s;
    }
  }
  return null;
}

(async () => {
  const uri = fs.readFileSync(MONGO_URI_FILE, 'utf8').trim();
  await mongoose.connect(uri);

  // Admin comes from the seed run that happened before this script.
  const adminLogin = await call('/auth/login', { method: 'POST', body: { email: 'admin@test.com', password: ADMIN_PASSWORD } });
  check('C2 seeded admin can log in with SEED_ADMIN_PASSWORD', adminLogin.status === 200 && !!adminLogin.json?.token, `HTTP ${adminLogin.status}`);
  const adminToken = adminLogin.json?.token;

  // ---------- C1 ----------
  const adminTry = await register('Mallory', 'mallory@test.com', 'admin');
  check('C1 register with role=admin rejected', adminTry.status === 400, `HTTP ${adminTry.status} ${adminTry.json?.message || ''}`);

  const doctorReg = await register('Dr Test', 'doctor1@test.com', 'doctor');
  check('doctor self sign-up still works', doctorReg.status === 201, `HTTP ${doctorReg.status}`);
  const doctor2Reg = await register('Dr Other', 'doctor2@test.com', 'doctor');
  const pa = await register('Patient A', 'pa@test.com', 'patient');
  const pb = await register('Patient B', 'pb@test.com', 'patient');
  check('patient sign-up works', pa.status === 201 && pb.status === 201, `A ${pa.status} B ${pb.status}`);

  // approve both doctors through the admin API
  for (const email of ['doctor1@test.com', 'doctor2@test.com']) {
    const pending = await call('/admin/doctors?status=pending&limit=50', { token: adminToken });
    const match = (pending.json?.doctors || []).find((d) => d.user?.email === email);
    if (match) await call(`/admin/doctors/${match._id}/verify`, { method: 'PUT', token: adminToken });
  }

  const docProfile = await call('/doctors/me', { token: doctorReg.json.token });
  const doctor = docProfile.json.doctor;
  const doctorId = doctor._id;

  // A real fee, so the earnings bookkeeping is observable.
  await call('/doctors/profile', { method: 'PUT', token: doctorReg.json.token, body: { consultationFee: 300 } });
  check('doctor approved and profile reachable', !!doctorId && doctor.isApproved === true, `approved=${doctor.isApproved}`);

  const slot = firstFreeSlot(doctor);
  if (!slot) {
    console.log('NO FREE SLOT - aborting');
    process.exit(1);
  }

  const booking = await call('/appointments', {
    method: 'POST',
    token: pa.json.token,
    body: { doctorId, date: slot.date, startTime: slot.startTime, endTime: slot.endTime, reason: 'صداع' },
  });
  check('patient can book a slot', booking.status === 201, `HTTP ${booking.status} ${booking.json?.message || ''}`);
  const apptId = booking.json?.appointment?._id;

  // ---------- C3 ----------
  const foreignComplete = await call(`/appointments/${apptId}/status`, { method: 'PUT', token: pb.json.token, body: { status: 'completed' } });
  check('C3 patient B cannot change patient A appointment', foreignComplete.status === 403, `HTTP ${foreignComplete.status} ${foreignComplete.json?.message || ''}`);

  const selfConfirm = await call(`/appointments/${apptId}/status`, { method: 'PUT', token: pa.json.token, body: { status: 'confirmed' } });
  check('C3 patient cannot confirm their own appointment', selfConfirm.status === 403, `HTTP ${selfConfirm.status} ${selfConfirm.json?.message || ''}`);

  const doctorConfirm = await call(`/appointments/${apptId}/status`, { method: 'PUT', token: doctorReg.json.token, body: { status: 'confirmed' } });
  check('C3 owning doctor can confirm', doctorConfirm.status === 200, `HTTP ${doctorConfirm.status}`);

  const doctor2Complete = await call(`/appointments/${apptId}/status`, { method: 'PUT', token: doctor2Reg.json.token, body: { status: 'completed' } });
  check('C3 another doctor cannot change the appointment', doctor2Complete.status === 403, `HTTP ${doctor2Complete.status}`);

  const adminAny = await call(`/appointments/${apptId}/status`, { method: 'PUT', token: adminToken, body: { status: 'confirmed' } });
  check('C3 admin is still allowed', adminAny.status === 200, `HTTP ${adminAny.status}`);

  // ---------- C4 ----------
  const foreignCancel = await call(`/appointments/${apptId}/cancel`, { method: 'PUT', token: pb.json.token, body: { reason: 'x' } });
  check('C4 patient B cannot cancel patient A appointment', foreignCancel.status === 403, `HTTP ${foreignCancel.status} ${foreignCancel.json?.message || ''}`);

  // ---------- H1 ----------
  const paProfile = await call('/patients/profile', { token: pa.json.token });
  const patientId = paProfile.json.patient._id;

  const strangerDoctor = await call(`/patients/${patientId}/shared`, { token: doctor2Reg.json.token });
  check('H1 doctor without an appointment cannot open a patient record', strangerDoctor.status === 403, `HTTP ${strangerDoctor.status} ${strangerDoctor.json?.message || ''}`);

  const treatingDoctor = await call(`/patients/${patientId}/shared`, { token: doctorReg.json.token });
  check('H1 treating doctor can open the record', treatingDoctor.status === 200, `HTTP ${treatingDoctor.status}`);

  // ---------- H5 race ----------
  const freeSlots = (doctor.workingHours || []).flatMap((wh) => wh.slots || []).filter((s) => !s.isBooked && !s.isBlocked && isFutureSlot(s));
  const raceSlot = freeSlots.find((s) => s.startTime !== slot.startTime) || freeSlots[0];
  const [r1, r2] = await Promise.all([
    call('/appointments', { method: 'POST', token: pa.json.token, body: { doctorId, date: raceSlot.date, startTime: raceSlot.startTime, endTime: raceSlot.endTime } }),
    call('/appointments', { method: 'POST', token: pb.json.token, body: { doctorId, date: raceSlot.date, startTime: raceSlot.startTime, endTime: raceSlot.endTime } }),
  ]);
  const statuses = [r1.status, r2.status].sort();
  check('H5 two simultaneous bookings of one slot: exactly one wins', statuses[0] === 201 && statuses[1] === 400, `HTTP ${r1.status}/${r2.status} ${r1.json?.message || r2.json?.message || ''}`);

  const indexes = await mongoose.connection.db.collection('appointments').indexes();
  const uniqueIndex = indexes.find((i) => i.unique && i.key && i.key.doctor === 1 && i.key.startTime === 1);
  check('H5 unique index exists on (doctor,date,startTime)', !!uniqueIndex, uniqueIndex ? JSON.stringify(uniqueIndex.key) : 'missing');

  // ---------- C3 earnings idempotency ----------
  const usedSlots = new Set([`${slot.startTime}`, `${raceSlot.startTime}`]);
  const freshDoctor = await call(`/doctors/${doctorId}`);
  const freshSlots = (freshDoctor.json?.doctor?.workingHours || [])
    .flatMap((wh) => wh.slots || [])
    .filter((s) => !s.isBooked && !s.isBlocked && !usedSlots.has(s.startTime) && isFutureSlot(s));
  const earnSlot = freshSlots[0];
  const earnBooking = await call('/appointments', {
    method: 'POST',
    token: pa.json.token,
    body: { doctorId, date: earnSlot.date, startTime: earnSlot.startTime, endTime: earnSlot.endTime },
  });
  const earnApptId = earnBooking.json?.appointment?._id;
  const doctorDoc = () => mongoose.connection.db.collection('doctors').findOne({ _id: new mongoose.Types.ObjectId(doctorId) });
  const b0 = (await doctorDoc()).totalEarnings;
  await call(`/appointments/${earnApptId}/status`, { method: 'PUT', token: doctorReg.json.token, body: { status: 'completed' } });
  const b1 = (await doctorDoc()).totalEarnings;
  await call(`/appointments/${earnApptId}/status`, { method: 'PUT', token: doctorReg.json.token, body: { status: 'completed' } });
  const b2 = (await doctorDoc()).totalEarnings;
  check('C3 completing twice adds the fee once', b1 - b0 === 300 && b2 === b1, `totalEarnings ${b0} -> ${b1} -> ${b2} (fee 300)`);

  // ---------- C5 socket ----------
  const noToken = await new Promise((resolve) => {
    const s = io(SOCKET, { transports: ['websocket'], reconnection: false, timeout: 4000 });
    s.on('connect', () => resolve('connected'));
    s.on('connect_error', (e) => resolve(`rejected: ${e.message}`));
    setTimeout(() => resolve('timeout'), 5000);
  });
  check('C5 socket without a token is rejected', noToken !== 'connected', String(noToken));

  const bSocket = io(SOCKET, { auth: { token: pb.json.token }, transports: ['websocket'], reconnection: false });
  await new Promise((resolve) => {
    bSocket.on('connect', resolve);
    bSocket.on('connect_error', resolve);
    setTimeout(resolve, 4000);
  });
  let leaked = 0;
  bSocket.on('newNotification', () => {
    leaked += 1;
  });
  bSocket.emit('join', pa.json.user._id);
  const otherSlot = freeSlots.find((s) => s !== raceSlot && s.startTime !== slot.startTime);
  await call('/appointments', {
    method: 'POST',
    token: pa.json.token,
    body: { doctorId, date: otherSlot.date, startTime: otherSlot.startTime, endTime: otherSlot.endTime },
  });
  await sleep(2000);
  check('C5 socket cannot join another user room', leaked === 0, `notifications received by B: ${leaked}`);
  bSocket.close();

  // ---------- H2 ----------
  const review = await call('/reviews', { method: 'POST', token: pa.json.token, body: { doctorId, rating: 5, comment: 'جيد' } });
  check('patient can review after a completed appointment', review.status === 201, `HTTP ${review.status} ${review.json?.message || ''}`);
  if (review.json?.review?._id) {
    const foreignDelete = await call(`/reviews/${review.json.review._id}`, { method: 'DELETE', token: pb.json.token });
    check('H2 patient B cannot delete patient A review', foreignDelete.status === 403, `HTTP ${foreignDelete.status} ${foreignDelete.json?.message || ''}`);
    const ownDelete = await call(`/reviews/${review.json.review._id}`, { method: 'DELETE', token: pa.json.token });
    check('H2 patient can delete own review', ownDelete.status === 200, `HTTP ${ownDelete.status}`);
  }

  // ---------- M6 ----------
  const publicDoctor = await call(`/doctors/${doctorId}`);
  const publicUser = publicDoctor.json?.doctor?.user || {};
  check('M6 public doctor page hides email and phone', !publicUser.email && !publicUser.phone, `keys: ${Object.keys(publicUser).join(',')}`);

  const settings = await call('/admin/settings', { token: adminToken });
  check('M6 admin settings do not return the whatsapp token', settings.status === 200 && settings.json?.settings?.whatsappToken === undefined, `keys: ${Object.keys(settings.json?.settings || {}).join(',')}`);

  // ---------- M5 ----------
  const badSort = await call('/doctors?sort=__v&limit=99999');
  check('M5 sort whitelist and limit cap do not error', badSort.status === 200 && (badSort.json?.doctors || []).length <= 50, `HTTP ${badSort.status} count=${(badSort.json?.doctors || []).length}`);

  await mongoose.disconnect();

  const failed = results.filter((r) => !r.ok);
  console.log(`\nSUMMARY: ${results.length - failed.length}/${results.length} passed`);
  if (failed.length) {
    console.log('FAILED: ' + failed.map((f) => f.name).join(' | '));
    process.exit(1);
  }
})().catch((e) => {
  console.error('verify crashed', e);
  process.exit(1);
});
