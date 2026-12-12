// The numbers behind the two dashboards and the admin specialty chart: each one
// is compared with the same figure computed straight from the database.
const path = require('path');
const fs = require('fs');
const REPO = process.env.DZ_REPO || path.resolve(__dirname, '..', '..');
const API_PORT = process.env.DZ_API_PORT || '5055';
const MONGO_URI_FILE = process.env.DZ_MONGO_URI_FILE || '/tmp/doctor-zone-mongo-uri.txt';
const mongoose = require(path.join(REPO, 'backend', 'node_modules', 'mongoose'));

const API = `http://127.0.0.1:${API_PORT}/api`;
const ADMIN_PASSWORD = process.env.TEST_ADMIN_PASSWORD || 'FirstPass123!';
const results = [];
let db;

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
const dayKey = (value) => {
  const date = new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
const monthOf = (value) => {
  const date = new Date(value);
  return date.getMonth() + 1;
};

function freeSlots(view) {
  const out = [];
  for (const day of view.weeklyView || []) {
    for (const slot of day.slots || []) {
      if (!slot.isBooked && !slot.isBlocked) out.push({ ...slot, dateKey: dayKey(day.date) });
    }
  }
  return out;
}

(async () => {
  await mongoose.connect(fs.readFileSync(MONGO_URI_FILE, 'utf8').trim());
  db = mongoose.connection.db;

  const admin = await login('admin@test.com', ADMIN_PASSWORD);
  const adminToken = admin.json?.token;
  check('admin signs in', !!adminToken, `HTTP ${admin.status}`);

  const patient = await login('patient@test.com', '123456');
  const patientToken = patient.json?.token;
  check('patient signs in', !!patientToken, `HTTP ${patient.status}`);

  const doctorLogin = await login('ahmed@doctor.com', '123456');
  const doctorToken = doctorLogin.json?.token;

  // Two specialties with different booking counts, so the chart has something
  // to draw and an identical-bar bug would show.
  const list = await call('/doctors?limit=50');
  const doctors = list.json?.doctors || [];
  const bySpecialty = new Map();
  for (const doc of doctors) {
    if (!bySpecialty.has(doc.specialty)) bySpecialty.set(doc.specialty, doc);
  }
  const picks = [...bySpecialty.values()].slice(0, 2);
  check('the seed offers two specialties to book into', picks.length === 2,
    [...bySpecialty.keys()].slice(0, 3).join(' / '));

  // Slots live behind the doctor's own weekly view, so each doctor signs in.
  const booked = [];
  const doctorTokens = new Map();
  const plan = [[picks[0], 2], [picks[1], 1]];
  const week = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  for (const [doc, count] of plan) {
    const ownerLogin = await login(doc.user?.email, '123456');
    doctorTokens.set(String(doc._id), ownerLogin.json?.token);
    // Seeded doctors start with an empty schedule, so give them one before
    // booking into it.
    await call('/doctors/working-days', {
      method: 'PUT',
      token: ownerLogin.json?.token,
      body: { days: week.map((day) => ({ day, startTime: '09:00', endTime: '17:00', isAvailable: true })), slotDuration: 30 },
    });
    const view = await call('/doctors/weekly-view', { token: ownerLogin.json?.token });
    const slots = freeSlots(view.json || {});
    for (let i = 0; i < count && i < slots.length; i += 1) {
      const slot = slots[i];
      const booking = await call('/appointments', {
        method: 'POST',
        token: patientToken,
        body: { doctorId: doc._id, date: slot.dateKey, startTime: slot.startTime, endTime: slot.endTime, reason: 'اختبار التقارير' },
      });
      if (booking.status === 201) booked.push({ appointmentId: booking.json?.appointment?._id, doctorId: String(doc._id) });
    }
  }
  check('bookings for the charts land', booked.length === 3, `${booked.length} of 3`);

  // One visit through to completed, so revenue has a real number behind it.
  const first = booked[0];
  if (first?.appointmentId) {
    const ownerToken = doctorTokens.get(first.doctorId);
    await call(`/appointments/${first.appointmentId}/status`, { method: 'PUT', token: ownerToken, body: { status: 'confirmed' } });
    const done = await call(`/appointments/${first.appointmentId}/status`, { method: 'PUT', token: ownerToken, body: { status: 'completed' } });
    check('one booking is completed so the revenue is real', done.status === 200, `HTTP ${done.status}`);
  }

  // ---------- what the database says ----------
  const appointments = await db.collection('appointments').find({}).toArray();
  const doctorDocs = await db.collection('doctors').find({}).toArray();
  const userDocs = await db.collection('users').find({}).toArray();
  const patientCount = await db.collection('patients').countDocuments();
  const specialtyOfDoctor = new Map(doctorDocs.map((doc) => [String(doc._id), doc.specialty]));

  const byStatus = new Map();
  for (const appointment of appointments) {
    const row = byStatus.get(appointment.status) || { count: 0, revenue: 0 };
    row.count += 1;
    row.revenue += appointment.amount || 0;
    byStatus.set(appointment.status, row);
  }
  const revenueTotal = appointments
    .filter((appointment) => appointment.status === 'completed')
    .reduce((sum, appointment) => sum + (appointment.amount || 0), 0);

  const doctorsPerSpecialty = new Map();
  for (const doc of doctorDocs) doctorsPerSpecialty.set(doc.specialty, (doctorsPerSpecialty.get(doc.specialty) || 0) + 1);

  const bookingsPerSpecialty = new Map();
  for (const appointment of appointments) {
    if (appointment.status === 'cancelled') continue;
    const specialty = specialtyOfDoctor.get(String(appointment.doctor));
    if (!specialty) continue;
    bookingsPerSpecialty.set(specialty, (bookingsPerSpecialty.get(specialty) || 0) + 1);
  }

  // ---------- admin dashboard ----------
  const dashboard = await call('/admin/dashboard', { token: adminToken });
  const stats = dashboard.json?.stats || {};
  check('admin dashboard totals are the database totals',
    dashboard.status === 200 &&
      stats.totalUsers === userDocs.length &&
      stats.totalDoctors === doctorDocs.length &&
      stats.totalPatients === patientCount &&
      stats.totalAppointments === appointments.length,
    `users ${stats.totalUsers}/${userDocs.length} doctors ${stats.totalDoctors}/${doctorDocs.length} patients ${stats.totalPatients}/${patientCount} appointments ${stats.totalAppointments}/${appointments.length}`);

  check('admin dashboard revenue is the sum of completed visits',
    stats.totalRevenue === revenueTotal, `api=${stats.totalRevenue} db=${revenueTotal}`);

  const monthly = stats.monthlyAppointments || [];
  const monthlySum = monthly.reduce((sum, row) => sum + row.count, 0);
  check('admin dashboard monthly chart covers every appointment',
    monthly.length <= 12 && monthlySum === appointments.length,
    `${monthly.length} buckets, sum=${monthlySum} of ${appointments.length}`);

  const thisMonthDb = appointments.filter((appointment) => monthOf(appointment.date) === new Date().getMonth() + 1).length;
  const thisMonthApi = monthly.find((row) => row._id === new Date().getMonth() + 1)?.count || 0;
  check('admin dashboard groups the current month in the clinic timezone',
    thisMonthApi === thisMonthDb, `api=${thisMonthApi} db=${thisMonthDb}`);

  const popular = new Map((stats.popularSpecialties || []).map((row) => [row._id, row.count]));
  check('admin dashboard specialty counts match the database',
    [...doctorsPerSpecialty].every(([specialty, count]) => popular.get(specialty) === count),
    `${popular.size} specialties`);

  // ---------- admin analytics ----------
  const analytics = await call('/admin/analytics', { token: adminToken });
  const data = analytics.json?.analytics || {};

  const statusRows = new Map((data.appointmentStats || []).map((row) => [row._id, row]));
  const statusesMatch = [...byStatus].every(([status, expected]) =>
    statusRows.get(status)?.count === expected.count && statusRows.get(status)?.revenue === expected.revenue);
  check('admin analytics groups appointments by status with their money',
    analytics.status === 200 && statusesMatch,
    [...byStatus].map(([status, row]) => `${status}:${row.count}/${row.revenue}`).join(' '));

  const doctorRows = new Map((data.doctorStats || []).map((row) => [row._id, row]));
  const doctorsMatch = [...doctorsPerSpecialty].every(([specialty, count]) => doctorRows.get(specialty)?.count === count);
  const feeMatch = doctorDocs.every((doc) => Math.round(doctorRows.get(doc.specialty)?.avgFee || 0) === Math.round(doc.consultationFee || 0));
  check('admin analytics counts the doctors in each specialty',
    doctorsMatch && feeMatch, `${doctorRows.size} specialties`);

  const signupRows = data.userStats || [];
  const signupSum = signupRows.reduce((sum, row) => sum + row.count, 0);
  check('admin analytics groups signups by month',
    signupRows.length <= 12 && signupSum === userDocs.length, `${signupRows.length} months, sum=${signupSum} of ${userDocs.length}`);

  // ---------- the specialty chart ----------
  const specialtyRows = new Map((data.specialtyStats || []).map((row) => [row._id, row.count]));
  const specialtyMatch = [...bookingsPerSpecialty].every(([specialty, count]) => specialtyRows.get(specialty) === count);
  check('the specialty chart counts real bookings, not one per specialty',
    specialtyMatch && (data.specialtyStats || []).length > 0,
    [...bookingsPerSpecialty].map(([specialty, count]) => `${specialty}:${count}`).join(' '));

  const chartPoints = (data.doctorStats || []).map((row) => ({
    specialty: row._id,
    doctors: row.count,
    appointments: specialtyRows.get(row._id) || 0,
  }));
  const appointmentValues = chartPoints.map((point) => point.appointments);
  const nonCancelled = appointments.filter((appointment) => appointment.status !== 'cancelled').length;
  check('every specialty on the chart carries both doctors and appointments',
    chartPoints.length > 0 &&
      chartPoints.every((point) => point.doctors >= 1) &&
      chartPoints.reduce((sum, point) => sum + point.appointments, 0) === nonCancelled,
    `${chartPoints.length} points, appointments sum=${chartPoints.reduce((sum, point) => sum + point.appointments, 0)} of ${nonCancelled}`);

  check('the chart is not the same bar for every specialty',
    new Set(appointmentValues).size > 1 && Math.max(...appointmentValues) >= 2,
    `values ${appointmentValues.join(',')}`);

  // ---------- doctor dashboard ----------
  const doctorDash = await call('/doctors/stats/dashboard', { token: doctorToken });
  const doctorStats = doctorDash.json?.stats || doctorDash.json || {};
  const mine = await db.collection('doctors').findOne({ user: new mongoose.Types.ObjectId(doctorLogin.json?.user?._id) });
  const mineAppointments = appointments.filter((appointment) => String(appointment.doctor) === String(mine?._id));
  const mineNonCancelled = mineAppointments.filter((appointment) => appointment.status !== 'cancelled');
  const doctorMonthly = doctorStats.monthlyAppointments || [];
  check('doctor dashboard counts match the doctor\'s own appointments',
    doctorDash.status === 200 &&
      doctorStats.totalAppointments === mineAppointments.length &&
      (doctorStats.completedAppointments || 0) === mineAppointments.filter((a) => a.status === 'completed').length &&
      (doctorStats.cancelledAppointments || 0) === mineAppointments.filter((a) => a.status === 'cancelled').length,
    `total ${doctorStats.totalAppointments}/${mineAppointments.length}`);

  check('doctor dashboard chart counts every non-cancelled booking',
    doctorMonthly.reduce((sum, row) => sum + row.count, 0) === mineNonCancelled.length,
    `chart=${doctorMonthly.reduce((sum, row) => sum + row.count, 0)} db=${mineNonCancelled.length}`);

  // ---------- who may read the reports ----------
  const assistantEmail = `reports.${Date.now()}@regression.test`;
  const assistant = await call('/doctors/assistants', {
    method: 'POST',
    token: doctorToken,
    body: { name: 'مساعد التقارير', email: assistantEmail, password: 'Assistant2026' },
  });
  const aToken = assistant.status === 201 ? (await login(assistantEmail, 'Assistant2026')).json?.token : null;

  const patientAnalytics = await call('/admin/analytics', { token: patientToken });
  const doctorAnalytics = await call('/admin/analytics', { token: doctorToken });
  check('only an admin reads the admin analytics',
    patientAnalytics.status === 403 && doctorAnalytics.status === 403,
    `patient=${patientAnalytics.status} doctor=${doctorAnalytics.status}`);

  const patientDashboard = await call('/admin/dashboard', { token: patientToken });
  check('only an admin reads the admin dashboard', patientDashboard.status === 403, `HTTP ${patientDashboard.status}`);

  const assistantDoctorStats = aToken
    ? await call('/doctors/stats/dashboard', { token: aToken })
    : { status: 0 };
  check('the assistant cannot read the doctor dashboard numbers',
    assistantDoctorStats.status === 403, `HTTP ${assistantDoctorStats.status}`);

  const failed = results.filter((row) => !row.ok);
  console.log(`\nSUMMARY: ${results.length - failed.length}/${results.length} passed`);
  if (failed.length) console.log('FAILED: ' + failed.map((row) => row.name).join(' | '));
  await mongoose.disconnect();
  process.exit(failed.length ? 1 : 0);
})().catch((error) => {
  console.error('HARNESS ERROR', error);
  process.exit(1);
});
