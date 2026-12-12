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
const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${name} | ${detail}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

(async () => {
  const uri = fs.readFileSync(MONGO_URI_FILE, 'utf8').trim();
  await mongoose.connect(uri);

  const admin = await call('/auth/login', { method: 'POST', body: { email: 'admin@test.com', password: process.env.TEST_ADMIN_PASSWORD } });
  const adminToken = admin.json.token;

  const doc = await call('/auth/register', { method: 'POST', body: { name: 'Dr Slots', email: 'docslots@test.com', password: 'secret123', role: 'doctor' } });
  const pat = await call('/auth/register', { method: 'POST', body: { name: 'Patient S', email: 'ps@test.com', password: 'secret123', role: 'patient' } });
  const pending = await call('/admin/doctors?status=pending&limit=50', { token: adminToken });
  const mine = (pending.json.doctors || []).find((d) => d.user?.email === 'docslots@test.com');
  await call(`/admin/doctors/${mine._id}/verify`, { method: 'PUT', token: adminToken });
  const doctorId = mine._id;

  // ---------- M2: a public GET must not keep writing ----------
  const first = await call(`/doctors/${doctorId}`);
  const afterFirst = (await mongoose.connection.db.collection('doctors').findOne({ _id: new mongoose.Types.ObjectId(doctorId) })).updatedAt;
  await sleep(1200);
  await call(`/doctors/${doctorId}`);
  const afterSecond = (await mongoose.connection.db.collection('doctors').findOne({ _id: new mongoose.Types.ObjectId(doctorId) })).updatedAt;
  check('M2 public doctor page stops writing on every view', String(afterFirst) === String(afterSecond), `updatedAt ${afterFirst} vs ${afterSecond}`);

  const doctor = first.json.doctor;
  const allSlots = (doctor.workingHours || []).flatMap((wh) => (wh.slots || []).map((s) => ({ ...s, day: wh.day })));
  check('slots are still generated for patients', allSlots.length > 0, `${allSlots.length} slots`);

// A slot is only bookable if it is still an hour or more away: the clinic
// clock moves during the day, and a morning slot is gone by lunchtime.
function isFutureSlot(slot) {
  const when = new Date(slot.date);
  const [hours, minutes] = String(slot.startTime || '00:00').split(':').map(Number);
  when.setHours(hours, minutes, 0, 0);
  return when.getTime() > Date.now() + 60 * 60 * 1000;
}

  // ---------- M1: deleting one slot only blocks that date ----------
  const target = allSlots.find((s) => !s.isBooked && isFutureSlot(s)) || allSlots[0];
  const targetDate = new Date(target.date).toDateString();
  const sameTimeLater = allSlots.find((s) => s.startTime === target.startTime && new Date(s.date).toDateString() !== targetDate);
  const del = await call(`/doctors/slots/${target.day}/${target._id}`, { method: 'DELETE', token: doc.json.token });
  check('M1 slot delete succeeds', del.status === 200, `HTTP ${del.status}`);

  const afterDel = await call(`/doctors/${doctorId}`);
  const afterSlots = (afterDel.json.doctor.workingHours || []).flatMap((wh) => wh.slots || []);
  const gone = !afterSlots.some((s) => s.startTime === target.startTime && new Date(s.date).toDateString() === targetDate);
  const laterKept = sameTimeLater ? afterSlots.some((s) => s.startTime === sameTimeLater.startTime && new Date(s.date).toDateString() === new Date(sameTimeLater.date).toDateString()) : true;
  check('M1 deleted slot is gone for that date only', gone && laterKept, `gone=${gone} sameTimeOnAnotherDateKept=${laterKept}`);

  // ---------- booking still works after the slot changes ----------
  const free = afterSlots.find((s) => !s.isBooked && !s.isBlocked && isFutureSlot(s));
  const book = await call('/appointments', {
    method: 'POST',
    token: pat.json.token,
    body: { doctorId, date: free.date, startTime: free.startTime, endTime: free.endTime },
  });
  check('booking still works after slot deletion', book.status === 201, `HTTP ${book.status} ${book.json?.message || ''}`);

  // ---------- M3: workingHours cannot be overwritten through the profile ----------
  const before = await call('/doctors/me', { token: doc.json.token });
  await call('/doctors/profile', { method: 'PUT', token: doc.json.token, body: { workingHours: [], bio: 'تحديث' } });
  const after = await call('/doctors/me', { token: doc.json.token });
  check('M3 profile update cannot wipe the schedule', (after.json.doctor.workingHours || []).length > 0 && after.json.doctor.bio === 'تحديث', `days=${(after.json.doctor.workingHours || []).length} bio=${after.json.doctor.bio}`);

  // ---------- C5 positive: a real token still receives its own notifications ----------
  const socket = io(SOCKET, { auth: { token: pat.json.token }, transports: ['websocket'], reconnection: false });
  await new Promise((resolve) => { socket.on('connect', resolve); socket.on('connect_error', resolve); setTimeout(resolve, 4000); });
  let got = 0;
  socket.on('newNotification', () => { got += 1; });
  const free2 = (await call(`/doctors/${doctorId}`)).json.doctor.workingHours.flatMap((wh) => wh.slots || []).find((s) => !s.isBooked && !s.isBlocked && isFutureSlot(s));
  await call('/appointments', { method: 'POST', token: pat.json.token, body: { doctorId, date: free2.date, startTime: free2.startTime, endTime: free2.endTime } });
  await sleep(2000);
  check('C5 an authenticated socket still gets its own notifications', got > 0, `notifications received: ${got}`);
  socket.close();

  // ---------- chat message over the API still lands ----------
  const msg = await call('/messages', { method: 'POST', token: pat.json.token, body: { receiverId: doc.json.user._id, content: 'مرحبا دكتور' } });
  const conv = await call(`/messages/${doc.json.user._id}`, { token: pat.json.token });
  check('patient/doctor messaging still works', msg.status === 201 && (conv.json?.messages || []).length > 0, `send ${msg.status} thread ${(conv.json?.messages || []).length}`);

  // ---------- notification IDOR ----------
  const notifs = await call('/notifications', { token: doc.json.token });
  const docNotif = (notifs.json?.notifications || [])[0];
  const patNotifs = await call('/notifications', { token: pat.json.token });
  const patNotif = (patNotifs.json?.notifications || [])[0];
  if (docNotif && patNotif) {
    const flip = await call(`/notifications/${patNotif._id}/read`, { method: 'PUT', token: doc.json.token });
    check('M6 another user cannot mark your notification read', flip.status === 404, `HTTP ${flip.status}`);
  }

  await mongoose.disconnect();
  const failed = results.filter((r) => !r.ok);
  console.log(`\nSUMMARY: ${results.length - failed.length}/${results.length} passed`);
  if (failed.length) { console.log('FAILED: ' + failed.map((f) => f.name).join(' | ')); process.exit(1); }
})().catch((e) => { console.error('verify2 crashed', e); process.exit(1); });
