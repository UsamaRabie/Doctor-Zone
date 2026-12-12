// Signing in as each role, what a session may reach, and that a removed
// assistant is signed out everywhere instead of keeping a live token.
const path = require('path');
const fs = require('fs');
const REPO = process.env.DZ_REPO || path.resolve(__dirname, '..', '..');
const API_PORT = process.env.DZ_API_PORT || '5055';
const MONGO_URI_FILE = process.env.DZ_MONGO_URI_FILE || '/tmp/doctor-zone-mongo-uri.txt';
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

const login = (email, password) => call('/auth/login', { method: 'POST', body: { email, password } });

(async () => {
  await mongoose.connect(fs.readFileSync(MONGO_URI_FILE, 'utf8').trim());

  // ---------- patient ----------
  const patient = await login('patient@test.com', '123456');
  const pToken = patient.json?.token;
  check('patient signs in', patient.status === 200 && patient.json?.user?.role === 'patient' && !!pToken,
    `HTTP ${patient.status} role=${patient.json?.user?.role}`);

  const pMe = await call('/auth/me', { token: pToken });
  check('the patient session reads its own account',
    pMe.status === 200 && pMe.json?.user?.email === 'patient@test.com' && pMe.json?.user?.role === 'patient',
    `HTTP ${pMe.status} email=${pMe.json?.user?.email}`);

  const pDoctorOnly = await call('/doctors/stats/dashboard', { token: pToken });
  check('the patient session is refused a doctor-only endpoint', pDoctorOnly.status === 403, `HTTP ${pDoctorOnly.status}`);

  const wrongPassword = await login('patient@test.com', 'not-the-password');
  check('a wrong password is refused', wrongPassword.status === 401, `HTTP ${wrongPassword.status}`);

  const noSession = await call('/auth/me');
  check('a request with no session is refused', noSession.status === 401, `HTTP ${noSession.status}`);

  // ---------- doctor ----------
  const doctor = await login('ahmed@doctor.com', '123456');
  const dToken = doctor.json?.token;
  check('doctor signs in', doctor.status === 200 && doctor.json?.user?.role === 'doctor' && !!dToken,
    `HTTP ${doctor.status} role=${doctor.json?.user?.role}`);

  const dMe = await call('/auth/me', { token: dToken });
  check('the doctor session carries the doctor profile',
    dMe.status === 200 && dMe.json?.user?.role === 'doctor' && !!dMe.json?.profile,
    `HTTP ${dMe.status} profile=${!!dMe.json?.profile}`);

  const dStats = await call('/doctors/stats/dashboard', { token: dToken });
  check('the doctor session reaches a doctor-only endpoint', dStats.status === 200, `HTTP ${dStats.status}`);

  const dAdmin = await call('/admin/analytics', { token: dToken });
  check('the doctor session is refused the admin area', dAdmin.status === 403, `HTTP ${dAdmin.status}`);

  // ---------- admin ----------
  const admin = await login('admin@test.com', ADMIN_PASSWORD);
  const adminToken = admin.json?.token;
  check('admin signs in', admin.status === 200 && admin.json?.user?.role === 'admin' && !!adminToken,
    `HTTP ${admin.status} role=${admin.json?.user?.role}`);

  // ---------- assistant, and what removal does to their session ----------
  const assistantEmail = `assistant.${Date.now()}@regression.test`;
  const add = await call('/doctors/assistants', {
    method: 'POST',
    token: dToken,
    body: { name: 'مساعد الاختبار', email: assistantEmail, password: 'Assistant2026' },
  });
  const assistantId = add.json?.assistant?._id;
  check('the doctor creates an assistant', add.status === 201 && !!assistantId, `HTTP ${add.status}`);

  const asst = await login(assistantEmail, 'Assistant2026');
  const aToken = asst.json?.token;
  check('the assistant signs in', asst.status === 200 && asst.json?.user?.role === 'assistant' && !!aToken,
    `HTTP ${asst.status} role=${asst.json?.user?.role}`);

  const desk = ['/auth/me', '/doctors/weekly-view', '/doctors/patients', '/doctors/appointments/list'];
  const before = [];
  for (const endpoint of desk) before.push(`${endpoint}=${(await call(endpoint, { token: aToken })).status}`);
  check('the assistant reaches the desk endpoints', before.every((row) => row.endsWith('=200')), before.join(' '));

  const removed = await call(`/doctors/assistants/${assistantId}`, { method: 'DELETE', token: dToken });
  const after = [];
  for (const endpoint of desk) after.push(`${endpoint}=${(await call(endpoint, { token: aToken })).status}`);
  check('removing the assistant ends their session on every endpoint',
    removed.status === 200 && after.every((row) => row.endsWith('=401')),
    `delete=${removed.status} ${after.join(' ')}`);

  const relogin = await login(assistantEmail, 'Assistant2026');
  check('a removed assistant cannot sign in again', relogin.status === 401, `HTTP ${relogin.status}`);

  // ---------- a blocked account ----------
  const patientUserId = pMe.json?.user?._id;
  const block = await call(`/admin/users/${patientUserId}/toggle-status`, { method: 'PUT', token: adminToken });
  const blocked = await call('/auth/me', { token: pToken });
  check('a blocked account is refused even with a valid token',
    block.status === 200 && blocked.status === 403, `toggle=${block.status} me=${blocked.status}`);

  await call(`/admin/users/${patientUserId}/toggle-status`, { method: 'PUT', token: adminToken });
  const unblocked = await call('/auth/me', { token: pToken });
  check('unblocking lets the session back in', unblocked.status === 200, `HTTP ${unblocked.status}`);

  const failed = results.filter((row) => !row.ok);
  console.log(`\nSUMMARY: ${results.length - failed.length}/${results.length} passed`);
  if (failed.length) console.log('FAILED: ' + failed.map((row) => row.name).join(' | '));
  await mongoose.disconnect();
  process.exit(failed.length ? 1 : 0);
})().catch((error) => {
  console.error('HARNESS ERROR', error);
  process.exit(1);
});
