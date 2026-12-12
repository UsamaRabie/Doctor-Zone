// Doctor-Zone regression suite. Self-contained: it talks to the API the suite
// started and to the throwaway database through mongoose.
const path = require('path');
const REPO = process.env.DZ_REPO || path.resolve(__dirname, '..', '..');
const API_PORT = process.env.DZ_API_PORT || '5055';
const MONGO_URI_FILE = process.env.DZ_MONGO_URI_FILE || '/tmp/mongo-uri.txt';
const fs = require('fs');
const mongoose = require(path.join(REPO, 'backend', 'node_modules', 'mongoose'));

const API = `http://127.0.0.1:${API_PORT}/api`;
const results = [];
const check = (name, ok, detail) => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'} | ${name} | ${detail}`); };

async function call(pathname, { method = 'GET', body, token } = {}) {
  const res = await fetch(API + pathname, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null; try { json = await res.json(); } catch {}
  return { status: res.status, json };
}
const toDateKey = (d) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };

(async () => {
  const uri = fs.readFileSync(MONGO_URI_FILE, 'utf8').trim();
  await mongoose.connect(uri);
  const db = mongoose.connection.db;

  const admin = await call('/auth/login', { method: 'POST', body: { email: 'admin@test.com', password: process.env.TEST_ADMIN_PASSWORD } });
  const adminToken = admin.json.token;

  await call('/auth/register', { method: 'POST', body: { name: 'د. ليلى', email: 'doc3@test.com', password: 'secret123', role: 'doctor' } });
  const userDoc = await db.collection('users').findOne({ email: 'doc3@test.com' });
  const doctorDoc = await db.collection('doctors').findOne({ user: userDoc._id });
  await call(`/admin/doctors/${doctorDoc._id}/verify`, { method: 'PUT', token: adminToken });
  const login = await call('/auth/login', { method: 'POST', body: { email: 'doc3@test.com', password: 'secret123' } });
  const dtoken = login.json.token;

  const assist = await call('/doctors/assistants', { method: 'POST', token: dtoken, body: { name: 'منى', email: 'assist3@test.com', password: 'assist123' } });
  const alogin = await call('/auth/login', { method: 'POST', body: { email: 'assist3@test.com', password: 'assist123' } });
  const atoken = alogin.json.token;

  const me = await call('/auth/me', { token: atoken });
  const prof = me.json?.profile;
  check('assistant profile carries the doctor, not the money',
    me.status === 200 && prof && prof.specialty !== undefined && prof.totalEarnings === undefined && prof.totalRevenue === undefined,
    `keys: ${prof ? Object.keys(prof).join(',') : 'none'}`);

  // slots added by hand must be individually deletable
  const someDate = toDateKey(new Date(Date.now() + 3 * 86400000));
  const added = await call('/doctors/slots', { method: 'POST', token: dtoken, body: { date: someDate, startTime: '20:00', endTime: '22:00', duration: 30 } });
  check('doctor can add slots for a single date', added.status === 201, `HTTP ${added.status}`);

  const view = await call('/doctors/weekly-view', { token: dtoken });
  const daySlots = [];
  for (const day of view.json.weeklyView || []) {
    for (const s of day.slots || []) if (toDateKey(day.date) === someDate && s.startTime >= '20:00') daySlots.push(s);
  }
  check('hand-added slots carry an id', daySlots.length === 4 && daySlots.every((s) => !!s.slotId), `${daySlots.length} slots, ids=${daySlots.map((s) => !!s.slotId).join(',')}`);

  const dayName = new Date(someDate + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'long' }).toLowerCase();
  const del = await call(`/doctors/slots/${dayName}/${daySlots[0]?.slotId}`, { method: 'DELETE', token: dtoken });
  const view2 = await call('/doctors/weekly-view', { token: dtoken });
  let remaining = 0;
  for (const day of view2.json.weeklyView || []) {
    for (const s of day.slots || []) if (toDateKey(day.date) === someDate && s.startTime >= '20:00') remaining++;
  }
  check('one hand-added slot can be deleted alone', del.status === 200 && remaining === 3, `HTTP ${del.status}, remaining ${remaining}`);

  const restore = await call('/doctors/slots/restore', { method: 'POST', token: dtoken, body: { day: dayName, date: someDate, startTime: daySlots[0].startTime } });
  const view3 = await call('/doctors/weekly-view', { token: dtoken });
  let after = 0;
  for (const day of view3.json.weeklyView || []) {
    for (const s of day.slots || []) if (toDateKey(day.date) === someDate && s.startTime >= '20:00') after++;
  }
  check('that slot can be restored', restore.status === 200 && after === 4, `HTTP ${restore.status}, slots ${after}`);

  const failed = results.filter((r) => !r.ok);
  console.log(`\n===== ${results.length - failed.length}/${results.length} checks passed =====`);
  await mongoose.disconnect();
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error('HARNESS ERROR', e); process.exit(1); });
