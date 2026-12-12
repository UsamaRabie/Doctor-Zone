// Doctor-Zone regression suite. Self-contained: it talks to the API the suite
// started and to the throwaway database through mongoose.
const path = require('path');
const REPO = process.env.DZ_REPO || path.resolve(__dirname, '..', '..');
const API_PORT = process.env.DZ_API_PORT || '5055';
const MONGO_URI_FILE = process.env.DZ_MONGO_URI_FILE || '/tmp/mongo-uri.txt';
const fs = require('fs');
// Verifies the six narration claims that are not obvious from the code.
const API = `http://127.0.0.1:${API_PORT}/api`;
const out = [];
const log = (name, ok, detail) => { out.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'} | ${name} | ${detail}`); };

async function call(path, { method = 'GET', body, token } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null; try { json = await res.json(); } catch {}
  return { status: res.status, json };
}

(async () => {
  const admin = await call('/auth/login', { method: 'POST', body: { email: 'admin@test.com', password: 'FirstPass123!' } });
  const patient = await call('/auth/login', { method: 'POST', body: { email: 'patient@test.com', password: '123456' } });
  const doctor = await call('/auth/login', { method: 'POST', body: { email: 'ahmed@doctor.com', password: '123456' } });
  log('logins', admin.status === 200 && patient.status === 200 && doctor.status === 200, `${admin.status}/${patient.status}/${doctor.status}`);

  // ---- claim: a booked slot disappears for everyone else
  const list = await call('/doctors?limit=50');
  const docs = list.json?.doctors || [];
  const ahmed = docs.find((d) => (d.user?.name || '').includes('أحمد السيد')) || docs[0];
  const docDetail = await call('/doctors/' + ahmed._id);
  const freeBefore = [];
  for (const wh of docDetail.json?.doctor?.workingHours || []) {
    for (const s of wh.slots || []) {
      const when = new Date(s.date);
      const [hh, mm] = String(s.startTime || '00:00').split(':').map(Number);
      when.setHours(hh, mm, 0, 0);
      if (!s.isBooked && !s.isBlocked && when.getTime() > Date.now() + 60 * 60 * 1000) freeBefore.push({ date: s.date, start: s.startTime });
    }
  }
  freeBefore.sort((a, b) => new Date(a.date) - new Date(b.date) || a.start.localeCompare(b.start));
  const target = freeBefore[0];
  if (!target) { log('slot disappears after booking', false, 'no free slot to book'); }
  else {
    const localDay = new Date(target.date);
    const day = `${localDay.getFullYear()}-${String(localDay.getMonth() + 1).padStart(2, '0')}-${String(localDay.getDate()).padStart(2, '0')}`;
    const book = await call('/appointments', { method: 'POST', token: patient.json.token, body: { doctorId: ahmed._id, date: day, startTime: target.start, endTime: target.start, reason: 'اختبار' } });
    const after = await call('/doctors/' + ahmed._id);
    let stillFree = false;
    for (const wh of after.json?.doctor?.workingHours || []) {
      for (const s of wh.slots || []) {
        if (new Date(s.date).toISOString().slice(0, 10) === new Date(target.date).toISOString().slice(0, 10) && s.startTime === target.start && !s.isBooked) stillFree = true;
      }
    }
    log('booked slot disappears for everyone', book.status < 300 && !stillFree, `book=${book.status} day=${day} ${target.start} stillFree=${stillFree}`);
  }

  // ---- claim: the assistant is added by the doctor and lands on the appointment desk
  const add = await call('/doctors/assistants', { method: 'POST', token: doctor.json.token, body: { name: 'سارة محمد', email: 'sara@doctorzone.test', password: 'Sara2026' } });
  const asstLogin = await call('/auth/login', { method: 'POST', body: { email: 'sara@doctorzone.test', password: 'Sara2026' } });
  log('doctor adds assistant, assistant can sign in', add.status < 300 && asstLogin.status === 200, `add=${add.status} login=${asstLogin.status} role=${asstLogin.json?.user?.role}`);

  // ---- claim: the assistant can confirm and reschedule
  const queue = await call('/doctors/appointments/list', { token: asstLogin.json?.token });
  const rows = queue.json?.appointments || [];
  const pending = rows.find((a) => a.status === 'pending');
  const confirm = pending ? await call(`/appointments/${pending._id}/status`, { method: 'PUT', token: asstLogin.json.token, body: { status: 'confirmed' } }) : { status: 0 };
  log('assistant confirms an appointment', confirm.status < 300, `status=${confirm.status}`);
  const resched = pending ? await call(`/appointments/${pending._id}/reschedule`, { method: 'PUT', token: asstLogin.json.token, body: { date: new Date().toISOString().slice(0, 10), startTime: '15:00', endTime: '15:30' } }) : { status: 0 };
  log('assistant reschedules (API only)', resched.status < 300, `status=${resched.status}`);

  // ---- claim: removing the assistant kills the live session
  const asstId = add.json?.assistant?._id || add.json?.assistant?.id || add.json?.user?._id;
  const before = await call('/doctors/appointments/list', { token: asstLogin.json.token });
  const del = asstId ? await call('/doctors/assistants/' + asstId, { method: 'DELETE', token: doctor.json.token }) : { status: 0 };
  const after = await call('/doctors/appointments/list', { token: asstLogin.json.token });
  log('removal kills the live assistant session', before.status === 200 && del.status < 300 && after.status === 401, `before=${before.status} del=${del.status} after=${after.status}`);

  // ---- claim: a new doctor stays hidden until the admin approves
  const reg = await call('/auth/register', { method: 'POST', body: { name: 'د. هدى تجربة', email: 'newdoc@doctorzone.test', password: 'Doc2026!', role: 'doctor', phone: '01000000000' } });
  const pubBefore = await call('/doctors?limit=100');
  const visibleBefore = (pubBefore.json?.doctors || []).some((d) => (d.user?.email || '') === 'newdoc@doctorzone.test');
  log('unapproved doctor is hidden from the public list', reg.status < 300 && !visibleBefore, `register=${reg.status} visible=${visibleBefore} pending=${pubBefore.json?.pendingApproval ?? 'n/a'}`);

  // ---- claim: a patient token is refused on a doctor-only endpoint
  const refused = await call('/doctors/stats/dashboard', { token: patient.json.token });
  log('patient token refused on a doctor-only endpoint', refused.status === 403 || refused.status === 401, `status=${refused.status}`);

  const pass = out.filter((r) => r.ok).length;
  console.log(`\nSUMMARY: ${pass}/${out.length} passed`);
  process.exit(0);
})().catch((e) => { console.error('VERIFY ERROR', e); process.exit(1); });
