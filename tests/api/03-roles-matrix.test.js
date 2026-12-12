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
  try { json = await res.json(); } catch { json = null; }
  return { status: res.status, json };
}

const toDateKey = (d) => {
  const date = new Date(d);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

let db;
const doctorsCol = () => db.collection('doctors');
const apptsCol = () => db.collection('appointments');
const usersCol = () => db.collection('users');

async function register(name, email, role) {
  return call('/auth/register', { method: 'POST', body: { name, email, password: 'secret123', role } });
}

async function makeDoctor(adminToken, name, email) {
  const reg = await register(name, email, 'doctor');
  const userId = reg.json?.user?._id;
  const doc = await doctorsCol().findOne({ user: new mongoose.Types.ObjectId(userId) });
  await call(`/admin/doctors/${doc._id}/verify`, { method: 'PUT', token: adminToken });
  const login = await call('/auth/login', { method: 'POST', body: { email, password: 'secret123' } });
  return { userId, doctorId: doc._id.toString(), token: login.json?.token };
}

async function weekly(token) {
  const res = await call('/doctors/weekly-view', { token });
  return res;
}

function allSlots(view) {
  const out = [];
  for (const day of view.weeklyView || []) {
    for (const slot of day.slots || []) {
      out.push({ ...slot, dateKey: toDateKey(day.date), dayName: day.dayName });
    }
  }
  return out;
}

(async () => {
  const uri = fs.readFileSync(MONGO_URI_FILE, 'utf8').trim();
  await mongoose.connect(uri);
  db = mongoose.connection.db;

  const adminLogin = await call('/auth/login', { method: 'POST', body: { email: 'admin@test.com', password: ADMIN_PASSWORD } });
  const adminToken = adminLogin.json?.token;
  check('admin login', !!adminToken, `HTTP ${adminLogin.status}`);

  const doc1 = await makeDoctor(adminToken, 'د. أحمد', 'doc1@test.com');
  const doc2 = await makeDoctor(adminToken, 'د. سارة', 'doc2@test.com');
  check('doctor 1 approved + logged in', !!doc1.token, `doctorId=${doc1.doctorId}`);
  check('doctor 2 approved + logged in', !!doc2.token, `doctorId=${doc2.doctorId}`);

  const pat1 = await register('مريض واحد', 'pat1@test.com', 'patient');
  const pat2 = await register('مريض اثنان', 'pat2@test.com', 'patient');
  const p1 = pat1.json?.token;
  const p2 = pat2.json?.token;

  // =================== ASSISTANTS ===================
  const add1 = await call('/doctors/assistants', {
    method: 'POST', token: doc1.token,
    body: { name: 'مساعد أحمد', email: 'assist1@test.com', password: 'assist123', phone: '01000000001' },
  });
  check('doctor creates an assistant', add1.status === 201 && !!add1.json?.assistant?._id, `HTTP ${add1.status} ${JSON.stringify(add1.json?.message || '')}`);
  const assist1Id = add1.json?.assistant?._id;

  const add2 = await call('/doctors/assistants', {
    method: 'POST', token: doc2.token,
    body: { name: 'مساعد سارة', email: 'assist2@test.com', password: 'assist123' },
  });
  check('second doctor creates their own assistant', add2.status === 201, `HTTP ${add2.status}`);

  const dupEmail = await call('/doctors/assistants', {
    method: 'POST', token: doc1.token,
    body: { name: 'مكرر', email: 'assist1@test.com', password: 'assist123' },
  });
  check('assistant email cannot be reused', dupEmail.status === 400, `HTTP ${dupEmail.status}`);

  const assistLogin = await call('/auth/login', { method: 'POST', body: { email: 'assist1@test.com', password: 'assist123' } });
  const a1 = assistLogin.json?.token;
  check('assistant can sign in', assistLogin.status === 200 && !!a1, `HTTP ${assistLogin.status} role=${assistLogin.json?.user?.role}`);
  const assist2Login = await call('/auth/login', { method: 'POST', body: { email: 'assist2@test.com', password: 'assist123' } });
  const a2 = assist2Login.json?.token;

  const v1 = await weekly(doc1.token);
  const va1 = await weekly(a1);
  const va2 = await weekly(a2);
  check('assistant sees the doctor weekly view', va1.status === 200 && (va1.json?.weeklyView || []).length === 7, `HTTP ${va1.status}`);
  const doc1SlotIds = new Set(allSlots(v1.json || {}).map((s) => String(s.slotId)));
  const a1SlotIds = allSlots(va1.json || {}).map((s) => String(s.slotId));
  const a2SlotIds = allSlots(va2.json || {}).map((s) => String(s.slotId));
  check('assistant view matches the doctor view', a1SlotIds.length === doc1SlotIds.size && a1SlotIds.every((id) => doc1SlotIds.has(id)), `${a1SlotIds.length} slots`);
  check('second assistant sees only the other doctor', a2SlotIds.every((id) => !doc1SlotIds.has(id)), `${a2SlotIds.length} slots, overlap=${a2SlotIds.filter((id) => doc1SlotIds.has(id)).length}`);

  const aStats = await call('/doctors/stats/dashboard', { token: a1 });
  check('assistant cannot read earnings', aStats.status === 403, `HTTP ${aStats.status}`);

  const aProfile = await call('/doctors/profile', { method: 'PUT', token: a1, body: { bio: 'hack' } });
  check('assistant cannot edit the doctor profile', aProfile.status === 403, `HTTP ${aProfile.status}`);

  const aMe = await call('/doctors/me', { token: a1 });
  check('assistant cannot open the doctor-only profile endpoint', aMe.status === 403, `HTTP ${aMe.status}`);

  const aAssistants = await call('/doctors/assistants', { token: a1 });
  check('assistant cannot list or manage assistants', aAssistants.status === 403, `HTTP ${aAssistants.status}`);

  const pAssistants = await call('/doctors/assistants', { method: 'POST', token: p1, body: { name: 'x', email: 'x@test.com', password: 'secret123' } });
  check('patient cannot create an assistant', pAssistants.status === 403, `HTTP ${pAssistants.status}`);

  const firstSlot = allSlots(v1.json || {})[0];
  const aDelete = await call(`/doctors/slots/${(firstSlot?.dayName === 'الأحد' ? 'sunday' : '') || 'monday'}/${firstSlot?.slotId}`, { method: 'DELETE', token: a1 });
  check('assistant cannot delete slots', aDelete.status === 403, `HTTP ${aDelete.status}`);

  const patientId = (await db.collection('patients').findOne({ user: new mongoose.Types.ObjectId(pat1.json?.user?._id) }))._id.toString();
  const aHistory = await call(`/patients/${patientId}/full-history`, { token: a1 });
  check('assistant cannot read patient medical history', aHistory.status === 403, `HTTP ${aHistory.status}`);

  // =================== SLOTS ===================
  // Pick a date with at least two free slots, and the same weekday a week later.
  const slots = allSlots(v1.json || {}).filter((s) => !s.isBooked);
  const byDay = new Map();
  for (const s of slots) {
    if (!byDay.has(s.dateKey)) byDay.set(s.dateKey, []);
    byDay.get(s.dateKey).push(s);
  }
  const dates = [...byDay.keys()].sort();
  const targetDate = dates.find((d) => (byDay.get(d) || []).length >= 3) || dates[dates.length - 1];
  const sameWeekdayLater = dates.find((d) => d !== targetDate && new Date(d).getDay() === new Date(targetDate).getDay());
  const targetSlots = byDay.get(targetDate) || [];
  const victim = targetSlots[0];
  const laterCountBefore = sameWeekdayLater ? (byDay.get(sameWeekdayLater) || []).length : null;

  const dayNameFor = (dateKey) => new Date(dateKey + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'long' }).toLowerCase();

  const del = await call(`/doctors/slots/${dayNameFor(targetDate)}/${victim.slotId}`, { method: 'DELETE', token: doc1.token });
  check('doctor deletes one slot for one date', del.status === 200, `HTTP ${del.status}`);

  const v2 = await weekly(doc1.token);
  const afterSlots = allSlots(v2.json || {});
  const sameDateAfter = afterSlots.filter((s) => s.dateKey === targetDate && !s.isBooked);
  const laterCountAfter = sameWeekdayLater ? afterSlots.filter((s) => s.dateKey === sameWeekdayLater && !s.isBooked).length : null;
  check('that date lost exactly the deleted slot', sameDateAfter.length === targetSlots.length - 1, `${targetSlots.length} -> ${sameDateAfter.length}`);
  check('other dates of the same weekday untouched', sameWeekdayLater === undefined || laterCountAfter === laterCountBefore, `${laterCountBefore} -> ${laterCountAfter}`);

  const deletedList = await call('/doctors/slots/deleted', { token: doc1.token });
  const isListed = (deletedList.json?.deletedSlots || []).some((d) => d.startTime === victim.startTime && toDateKey(d.date) === targetDate);
  check('deleted slot is listed as deleted', isListed, `${(deletedList.json?.deletedSlots || []).length} entries`);

  const restored = await call('/doctors/slots/restore', {
    method: 'POST', token: doc1.token,
    body: { day: dayNameFor(targetDate), date: targetDate, startTime: victim.startTime },
  });
  const v3 = await weekly(doc1.token);
  const backAgain = allSlots(v3.json || {}).filter((s) => s.dateKey === targetDate && !s.isBooked);
  check('deleted slot can be restored', restored.status === 200 && backAgain.length === targetSlots.length, `HTTP ${restored.status}, ${backAgain.length} free`);

  // Booking flow for the rest of the checks
  // Only slots that are still an hour or more away can be booked.
  const futureSlot = (slot) => {
    const when = new Date(slot.date);
    const [hours, minutes] = String(slot.startTime || '00:00').split(':').map(Number);
    when.setHours(hours, minutes, 0, 0);
    return when.getTime() > Date.now() + 60 * 60 * 1000;
  };
  const bookable = allSlots(v3.json || {}).filter((s) => !s.isBooked && futureSlot(s));
  const bookDate = bookable[0].dateKey;
  const bookDaySlots = bookable.filter((s) => s.dateKey === bookDate).sort((x, y) => x.startTime.localeCompare(y.startTime));

  const past = await call('/appointments', {
    method: 'POST', token: p1,
    body: { doctorId: doc1.doctorId, date: toDateKey(new Date(Date.now() - 3 * 86400000)), startTime: '09:00', endTime: '09:30' },
  });
  check('booking a past date is refused', past.status === 400, `HTTP ${past.status} ${past.json?.message || ''}`);

  const b1 = await call('/appointments', {
    method: 'POST', token: p1,
    body: { doctorId: doc1.doctorId, date: bookDate, startTime: bookDaySlots[0].startTime, endTime: bookDaySlots[0].endTime, reason: 'كشف' },
  });
  check('patient books a slot', b1.status === 201, `HTTP ${b1.status} ${b1.json?.message || ''}`);
  const appt1 = b1.json?.appointment?._id;

  const bookNotifs = await call('/notifications', { token: a1 });
  const gotBooking = (bookNotifs.json?.notifications || []).some((n) => n.title === 'طلب موعد جديد');
  check('assistant is notified of a new request', gotBooking, `${(bookNotifs.json?.notifications || []).length} notifications`);

  const aConfirm = await call(`/appointments/${appt1}/status`, { method: 'PUT', token: a1, body: { status: 'confirmed' } });
  check('assistant confirms the doctor appointment', aConfirm.status === 200 && aConfirm.json?.appointment?.status === 'confirmed', `HTTP ${aConfirm.status}`);

  const a2Confirm = await call(`/appointments/${appt1}/status`, { method: 'PUT', token: a2, body: { status: 'confirmed' } });
  check('another doctor assistant cannot touch it', a2Confirm.status === 403, `HTTP ${a2Confirm.status}`);

  const pConfirm = await call(`/appointments/${appt1}/status`, { method: 'PUT', token: p1, body: { status: 'confirmed' } });
  check('patient cannot confirm their own appointment', pConfirm.status === 403, `HTTP ${pConfirm.status}`);

  const aTreatment = await call(`/appointments/${appt1}/treatment`, { method: 'PUT', token: a1, body: { treatment: 'x' } });
  check('assistant cannot write a treatment', aTreatment.status === 403, `HTTP ${aTreatment.status}`);

  // Delete a booked slot
  const v4 = await weekly(doc1.token);
  const bookedSlot = allSlots(v4.json || {}).find((s) => s.dateKey === bookDate && s.startTime === bookDaySlots[0].startTime);
  const delBooked = await call(`/doctors/slots/${dayNameFor(bookDate)}/${bookedSlot?.slotId}`, { method: 'DELETE', token: doc1.token });
  check('a booked slot cannot be deleted', delBooked.status === 400, `HTTP ${delBooked.status}`);

  // =================== RACE: delete vs book ===================
  let raceOk = 0;
  const raceRounds = 4;
  for (let i = 0; i < raceRounds; i++) {
    const vv = await weekly(doc1.token);
    const free = allSlots(vv.json || {}).filter((s) => !s.isBooked && s.slotId);
    const pick = free[free.length - 1 - i] || free[0];
    const dateKey = pick.dateKey;
    const [delRes, bookRes] = await Promise.all([
      call(`/doctors/slots/${dayNameFor(dateKey)}/${pick.slotId}`, { method: 'DELETE', token: doc1.token }),
      call('/appointments', { method: 'POST', token: p2, body: { doctorId: doc1.doctorId, date: dateKey, startTime: pick.startTime, endTime: pick.endTime } }),
    ]);
    const appt = await apptsCol().findOne({
      doctor: new mongoose.Types.ObjectId(doc1.doctorId),
      startTime: pick.startTime,
      status: { $in: ['pending', 'confirmed', 'completed'] },
      date: { $gte: new Date(new Date(dateKey + 'T00:00:00').getTime() - 12 * 3600000), $lte: new Date(new Date(dateKey + 'T00:00:00').getTime() + 36 * 3600000) },
    });
    const docDoc = await doctorsCol().findOne({ _id: new mongoose.Types.ObjectId(doc1.doctorId) });
    const slotNow = (docDoc.workingHours || [])
      .flatMap((w) => w.slots || [])
      .find((s) => String(s._id) === String(pick.slotId));
    const consistent =
      (!!appt && !!slotNow && slotNow.isBooked === true) ||
      (!appt && (!slotNow || slotNow.isBooked === false));
    const exactlyOne = (delRes.status === 200) !== (bookRes.status === 201);
    if (consistent && exactlyOne) raceOk++;
    else console.log(`   race round ${i}: delete=${delRes.status} book=${bookRes.status} appt=${!!appt} slot=${slotNow ? slotNow.isBooked : 'gone'}`);
  }
  check('delete vs book at the same moment stays consistent', raceOk === raceRounds, `${raceOk}/${raceRounds} rounds`);

  // =================== RACE: two patients, one slot ===================
  const vv5 = await weekly(doc1.token);
  const freeForRace = allSlots(vv5.json || {}).filter((s) => !s.isBooked && futureSlot(s));
  const contested = freeForRace[Math.floor(freeForRace.length / 2)];
  const [r1, r2] = await Promise.all([
    call('/appointments', { method: 'POST', token: p1, body: { doctorId: doc1.doctorId, date: contested.dateKey, startTime: contested.startTime, endTime: contested.endTime } }),
    call('/appointments', { method: 'POST', token: p2, body: { doctorId: doc1.doctorId, date: contested.dateKey, startTime: contested.startTime, endTime: contested.endTime } }),
  ]);
  const winners = [r1, r2].filter((r) => r.status === 201).length;
  check('two patients cannot take the same slot', winners === 1, `statuses ${r1.status}/${r2.status}`);

  // =================== QUEUE ===================
  const vv6 = await weekly(doc1.token);
  const freeDays = {};
  for (const s of allSlots(vv6.json || {})) {
    if (s.isBooked || !futureSlot(s)) continue;
    freeDays[s.dateKey] = freeDays[s.dateKey] || [];
    freeDays[s.dateKey].push(s);
  }
  const queueDate = Object.keys(freeDays).find((d) => freeDays[d].length >= 3);
  let queueAppts = [];
  if (queueDate) {
    const ordered = freeDays[queueDate].sort((a, b) => a.startTime.localeCompare(b.startTime));
    for (const s of ordered.slice(0, 3)) {
      const r = await call('/appointments', { method: 'POST', token: p1, body: { doctorId: doc1.doctorId, date: queueDate, startTime: s.startTime, endTime: s.endTime } });
      if (r.status === 201) queueAppts.push(r.json.appointment);
    }
    const list = await call(`/doctors/appointments/list?date=${queueDate}&limit=50`, { token: doc1.token });
    const dayAppts = (list.json?.appointments || [])
      .filter((a) => a.status !== 'cancelled')
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
    const numbers = dayAppts.map((a) => a.queueNumber);
    const sequential = numbers.every((n, i) => n === i + 1);
    check('queue numbers follow the time of day', queueAppts.length === 3 && sequential, `${numbers.join(',')}`);

    const firstOfQueue = queueAppts[0];
    await call(`/appointments/${firstOfQueue._id}/cancel`, { method: 'PUT', token: p1, body: { reason: 'ظرف' } });
    const list2 = await call(`/doctors/appointments/list?date=${queueDate}&limit=50`, { token: doc1.token });
    const dayAppts2 = (list2.json?.appointments || [])
      .filter((a) => a.status !== 'cancelled')
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
    const renumbered = dayAppts2.every((a, i) => a.queueNumber === i + 1);
    const cancelledGone = !dayAppts2.some((a) => String(a._id) === String(firstOfQueue._id));
    check('queue renumbers after a cancellation',
      renumbered && cancelledGone && dayAppts2.length === dayAppts.length - 1,
      `${dayAppts.length} -> ${dayAppts2.length}, numbers ${dayAppts2.map((a) => a.queueNumber).join(',')}, cancelled row gone=${cancelledGone}`);
  }

  // =================== EARNINGS IDEMPOTENCY ===================
  const beforeDoc = await doctorsCol().findOne({ _id: new mongoose.Types.ObjectId(doc1.doctorId) });
  const earningsBefore = beforeDoc.totalEarnings || 0;
  const target = queueAppts[1] || queueAppts[0];
  const c1 = await call(`/appointments/${target._id}/status`, { method: 'PUT', token: doc1.token, body: { status: 'completed' } });
  const c2 = await call(`/appointments/${target._id}/status`, { method: 'PUT', token: doc1.token, body: { status: 'completed' } });
  const afterDoc = await doctorsCol().findOne({ _id: new mongoose.Types.ObjectId(doc1.doctorId) });
  const delta = (afterDoc.totalEarnings || 0) - earningsBefore;
  check('completing twice counts the visit once', c1.status === 200 && c2.status === 200 && delta === afterDoc.consultationFee, `delta=${delta} fee=${afterDoc.consultationFee}`);

  // concurrent completion of another appointment
  const other = queueAppts[2];
  if (other) {
    const eBefore = (await doctorsCol().findOne({ _id: new mongoose.Types.ObjectId(doc1.doctorId) })).totalEarnings || 0;
    const [x1, x2] = await Promise.all([
      call(`/appointments/${other._id}/status`, { method: 'PUT', token: doc1.token, body: { status: 'completed' } }),
      call(`/appointments/${other._id}/status`, { method: 'PUT', token: a1, body: { status: 'completed' } }),
    ]);
    const eAfter = (await doctorsCol().findOne({ _id: new mongoose.Types.ObjectId(doc1.doctorId) })).totalEarnings || 0;
    const ok = (eAfter - eBefore) === afterDoc.consultationFee;
    check('two people completing at once count it once', ok, `delta=${eAfter - eBefore} statuses=${x1.status}/${x2.status}`);
  }

  const completedCancel = await call(`/appointments/${target._id}/status`, { method: 'PUT', token: doc1.token, body: { status: 'cancelled' } });
  check('a completed appointment cannot be cancelled', completedCancel.status === 400, `HTTP ${completedCancel.status}`);

  // =================== RESCHEDULE ===================
  const vv7 = await weekly(doc1.token);
  const free7 = allSlots(vv7.json || {}).filter((s) => !s.isBooked && futureSlot(s));
  const fromSlot = free7[0];
  const toSlot = free7.find((s) => s.dateKey !== fromSlot.dateKey) || free7[1];
  const madeAppt = await call('/appointments', { method: 'POST', token: p2, body: { doctorId: doc1.doctorId, date: fromSlot.dateKey, startTime: fromSlot.startTime, endTime: fromSlot.endTime } });
  const moved = await call(`/appointments/${madeAppt.json?.appointment?._id}/reschedule`, {
    method: 'PUT', token: p2, body: { date: toSlot.dateKey, startTime: toSlot.startTime },
  });
  check('patient can move an appointment to another slot', moved.status === 200 && toDateKey(moved.json?.appointment?.date) === toSlot.dateKey, `HTTP ${moved.status} ${moved.json?.message || ''}`);

  const vv8 = await weekly(doc1.token);
  const oldSlotNow = allSlots(vv8.json || {}).find((s) => s.slotId && String(s.slotId) === String(fromSlot.slotId));
  const newSlotNow = allSlots(vv8.json || {}).find((s) => String(s.slotId) === String(toSlot.slotId));
  check('the old time is free again after moving', !oldSlotNow || oldSlotNow.isBooked === false, `isBooked=${oldSlotNow?.isBooked}`);
  check('the new time is taken after moving', newSlotNow?.isBooked === true, `isBooked=${newSlotNow?.isBooked}`);

  const ontoTaken = await call(`/appointments/${madeAppt.json?.appointment?._id}/reschedule`, {
    method: 'PUT', token: p2, body: { date: toSlot.dateKey, startTime: toSlot.startTime },
  });
  check('moving onto the same slot is a no-op', ontoTaken.status === 200, `HTTP ${ontoTaken.status}`);

  const staffQueue = await call(`/appointments/queue/${doc1.doctorId}`, { token: a1 });
  check('assistant can read the day queue', staffQueue.status === 200 && Array.isArray(staffQueue.json?.queue?.list), `HTTP ${staffQueue.status}`);
  const otherQueue = await call(`/appointments/queue/${doc2.doctorId}`, { token: a1 });
  check('assistant cannot read another doctor queue', otherQueue.status === 403, `HTTP ${otherQueue.status}`);

  // =================== SCHEDULE CHANGE KEEPS BOOKINGS ===================
  const vv9 = await weekly(doc1.token);
  const bookedNow = allSlots(vv9.json || {}).filter((s) => s.isBooked);
  const bookedIds = new Set(bookedNow.map((s) => String(s.slotId)));
  const days = [...new Set((v1.json?.weeklyView || []).filter((d) => d.isAvailable).map((d) => d.dayName))];
  const dayMap = { 'الأحد': 'sunday', 'الإثنين': 'monday', 'الثلاثاء': 'tuesday', 'الأربعاء': 'wednesday', 'الخميس': 'thursday', 'الجمعة': 'friday', 'السبت': 'saturday' };
  const saveDays = await call('/doctors/working-days', {
    method: 'PUT', token: doc1.token,
    body: { days: days.map((d) => ({ day: dayMap[d], startTime: '09:00', endTime: '17:00', isAvailable: true })), slotDuration: 30 },
  });
  const vv10 = await weekly(doc1.token);
  const stillThere = allSlots(vv10.json || {}).filter((s) => s.isBooked && bookedIds.has(String(s.slotId)));
  check('changing the schedule keeps existing bookings', saveDays.status === 200 && stillThere.length === bookedNow.length, `${stillThere.length}/${bookedNow.length} kept`);

  // addTimeSlots must not rewrite the weekly template
  const tplBefore = (await doctorsCol().findOne({ _id: new mongoose.Types.ObjectId(doc1.doctorId) })).workingHours.find((w) => w.day === 'sunday');
  const someDate = toDateKey(new Date(Date.now() + 9 * 86400000));
  const addSlots = await call('/doctors/slots', { method: 'POST', token: doc1.token, body: { date: someDate, startTime: '19:00', endTime: '21:00', duration: 30 } });
  const tplAfter = (await doctorsCol().findOne({ _id: new mongoose.Types.ObjectId(doc1.doctorId) })).workingHours.find((w) => w.day === 'sunday');
  check('adding slots for one date leaves the weekly template alone', addSlots.status === 201 && tplBefore.startTime === tplAfter.startTime && tplBefore.endTime === tplAfter.endTime, `${tplBefore.startTime}-${tplBefore.endTime} -> ${tplAfter.startTime}-${tplAfter.endTime}`);

  // deleted slot stays deleted across a regeneration triggered by a public page view
  const vv11 = await weekly(doc1.token);
  const victim2 = allSlots(vv11.json || {}).filter((s) => !s.isBooked)[0];
  await call(`/doctors/slots/${dayNameFor(victim2.dateKey)}/${victim2.slotId}`, { method: 'DELETE', token: doc1.token });
  await call(`/doctors/${doc1.doctorId}`); // public page view, triggers the rolling window
  await sleep(200);
  const vv12 = await weekly(doc1.token);
  const cameBack = allSlots(vv12.json || {}).some((s) => String(s.slotId) === String(victim2.slotId));
  check('a deleted slot does not come back by itself', !cameBack, cameBack ? 'returned' : 'stayed deleted');

  // =================== REMOVE ASSISTANT ===================
  const delAssist = await call(`/doctors/assistants/${assist1Id}`, { method: 'DELETE', token: doc1.token });
  const afterDelete = await call('/doctors/weekly-view', { token: a1 });
  check('removing an assistant ends their access', delAssist.status === 200 && afterDelete.status === 401, `HTTP ${delAssist.status}/${afterDelete.status}`);

  const failed = results.filter((r) => !r.ok);
  console.log(`\n===== ${results.length - failed.length}/${results.length} checks passed =====`);
  if (failed.length) console.log('FAILED: ' + failed.map((f) => f.name).join(' | '));
  await mongoose.disconnect();
  process.exit(failed.length ? 1 : 0);
})().catch((e) => {
  console.error('HARNESS ERROR', e);
  process.exit(1);
});
