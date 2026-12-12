// Opens the built pages in a headless browser as a patient, a doctor, an
// assistant and an admin: every page has to render its content, and none of
// them may log a React hydration error (418/423 and friends) on the way.
const path = require('path');
const fs = require('fs');
const puppeteer = require('puppeteer-core');
const REPO = process.env.DZ_REPO || path.resolve(__dirname, '..', '..');
const API_PORT = process.env.DZ_API_PORT || '5055';
const WEB = process.env.DZ_WEB_URL || 'http://localhost:3000';
const MONGO_URI_FILE = process.env.DZ_MONGO_URI_FILE || '/tmp/doctor-zone-mongo-uri.txt';
const CHROME = process.env.DZ_CHROME || '/usr/bin/google-chrome';
const ADMIN_PASSWORD = process.env.TEST_ADMIN_PASSWORD || 'FirstPass123!';

const API = `http://127.0.0.1:${API_PORT}/api`;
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

// React logs these in the production bundle when the server HTML and the first
// client render disagree.
const HYDRATION = /Minified React error #(418|423|422|425)|Hydration failed|Text content does not match|server rendered HTML/i;

// Where a role's landing page legitimately sends them somewhere else.
const REDIRECTS = { assistant: { '/dashboard': '/appointments' } };

const PAGES = {
  public: ['/', '/about', '/doctors', '/smart-search', '/login', '/register', '/forgot-password'],
  patient: ['/dashboard', '/appointments', '/doctors', '/family', '/medical', '/favorites', '/messages', '/profile'],
  doctor: ['/dashboard', '/appointments', '/schedule', '/patients', '/assistants', '/reviews', '/earnings', '/messages', '/profile'],
  assistant: ['/dashboard', '/appointments', '/patients', '/profile'],
  admin: ['/admin/dashboard', '/admin/doctors', '/admin/patients', '/admin/users', '/admin/analytics', '/admin/reviews', '/admin/settings'],
};

async function openPage(browser, url) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  const problems = [];
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console: ${message.text()}`);
  });
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  await page.goto(url, { waitUntil: 'networkidle2', timeout: 45000 });
  await new Promise((resolve) => setTimeout(resolve, 250));
  const text = await page.evaluate(() => document.body.innerText.trim());
  const pathname = await page.evaluate(() => location.pathname);
  return { page, problems, text, pathname };
}

async function signIn(browser, email, password) {
  const { page, problems, pathname } = await openPage(browser, `${WEB}/login`);
  if (pathname !== '/login') {
    // A session was still in the browser profile: start clean.
    await page.evaluate(() => { localStorage.clear(); document.cookie = 'token=; path=/; max-age=0'; });
    await page.goto(`${WEB}/login`, { waitUntil: 'networkidle2', timeout: 45000 });
  }
  await page.type('input[type="email"]', email);
  await page.type('input[type="password"]', password);
  await Promise.all([
    page.waitForFunction(() => location.pathname !== '/login', { timeout: 30000 }),
    page.evaluate(() => {
      // The role tabs are buttons too, so pick the form's own submit button.
      const button = document.querySelector('form button[type="submit"]')
        || [...document.querySelectorAll('button')].find((element) => element.textContent.trim() === 'تسجيل الدخول');
      if (button) button.click();
    }),
  ]);
  await new Promise((resolve) => setTimeout(resolve, 400));
  return { page, problems, pathname: await page.evaluate(() => location.pathname) };
}

(async () => {
  // An assistant to sign in as: created through the API before the browser opens.
  const doctor = await login('ahmed@doctor.com', '123456');
  const assistantEmail = `ui.${Date.now()}@regression.test`;
  const created = await call('/doctors/assistants', {
    method: 'POST',
    token: doctor.json?.token,
    body: { name: 'مساعد الواجهة', email: assistantEmail, password: 'Assistant2026' },
  });
  check('an assistant account exists for the browser run', created.status === 201, `HTTP ${created.status}`);

  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  });

  try {
    // ---------- the pages a visitor can open ----------
    const publicProblems = [];
    for (const route of PAGES.public) {
      const { problems, text, page } = await openPage(browser, WEB + route);
      const hydration = problems.filter((problem) => HYDRATION.test(problem));
      const crashed = /Application error|Internal Server Error/i.test(text);
      if (hydration.length || crashed || text.length < 40) {
        publicProblems.push(`${route}${hydration.length ? ` hydration(${hydration[0].slice(0, 90)})` : ''}${crashed ? ' crashed' : ''}${text.length < 40 ? ' blank' : ''}`);
      }
      await page.close();
    }
    check(`${PAGES.public.length} public pages render without hydration errors`,
      publicProblems.length === 0, publicProblems.length ? publicProblems.join(' ; ') : 'all clean');

    // ---------- each signed-in role ----------
    const roles = [
      { name: 'patient', email: 'patient@test.com', password: '123456', home: '/dashboard' },
      { name: 'doctor', email: 'ahmed@doctor.com', password: '123456', home: '/dashboard' },
      { name: 'assistant', email: assistantEmail, password: 'Assistant2026', home: '/dashboard' },
      { name: 'admin', email: 'admin@test.com', password: ADMIN_PASSWORD, home: '/admin/dashboard' },
    ];

    for (const role of roles) {
      const { problems: loginProblems, pathname } = await signIn(browser, role.email, role.password);
      const loginHydration = loginProblems.filter((problem) => HYDRATION.test(problem));
      check(`${role.name} signs in through the login form`,
        pathname !== '/login' && loginHydration.length === 0,
        `landed on ${pathname}${loginHydration.length ? ` hydration(${loginHydration[0].slice(0, 90)})` : ''}`);

      const broken = [];
      for (const route of PAGES[role.name]) {
        const { problems, text, pathname: landed, page } = await openPage(browser, WEB + route);
        const hydration = problems.filter((problem) => HYDRATION.test(problem));
        const crashed = /Application error|Internal Server Error/i.test(text);
        const allowedLanding = route === landed || (REDIRECTS[role.name] || {})[route] === landed;
        if (hydration.length || crashed || text.length < 120 || !allowedLanding) {
          broken.push(`${route} -> ${landed}${hydration.length ? ` hydration(${hydration[0].slice(0, 90)})` : ''}${crashed ? ' crashed' : ''}${text.length < 120 ? ` thin(${text.length})` : ''}`);
        }
        await page.close();
      }
      check(`${PAGES[role.name].length} ${role.name} pages load clean`,
        broken.length === 0, broken.length ? broken.join(' ; ') : 'all clean');

      if (role.name === 'assistant') {
        const { pathname: home, page } = await openPage(browser, `${WEB}/dashboard`);
        check('the assistant dashboard sends them to the appointment desk', home === '/appointments', `landed on ${home}`);
        await page.close();
      }
    }

    // ---------- signing out ----------
    const patient = await signIn(browser, 'patient@test.com', '123456');
    const signedIn = patient.pathname !== '/login';
    const opened = await patient.page.evaluate(() => {
      const buttons = [...document.querySelectorAll('header button')];
      const trigger = buttons.find((button) => button.textContent.trim().length > 0 && button.querySelector('svg'));
      if (!trigger) return false;
      trigger.click();
      return true;
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    const clicked = await patient.page.evaluate(() => {
      const button = [...document.querySelectorAll('button')].find((element) => element.textContent.trim() === 'تسجيل خروج');
      if (!button) return false;
      button.click();
      return true;
    });
    await new Promise((resolve) => setTimeout(resolve, 800));
    const afterSignOut = await patient.page.evaluate(() => ({
      pathname: location.pathname,
      token: localStorage.getItem('token'),
      cookie: document.cookie.includes('token='),
    }));
    check('signing out clears the session and returns to the login page',
      signedIn && opened && clicked && afterSignOut.pathname === '/login' && !afterSignOut.token && !afterSignOut.cookie,
      `opened=${opened} clicked=${clicked} path=${afterSignOut.pathname} token=${afterSignOut.token} cookie=${afterSignOut.cookie}`);

    await patient.page.goto(`${WEB}/dashboard`, { waitUntil: 'networkidle2', timeout: 45000 });
    const guarded = await patient.page.evaluate(() => location.pathname);
    check('a signed-out browser is sent back to the login page', guarded === '/login', `landed on ${guarded}`);
    await patient.page.close();
  } finally {
    await browser.close();
  }

  const failed = results.filter((row) => !row.ok);
  console.log(`\nSUMMARY: ${results.length - failed.length}/${results.length} passed`);
  if (failed.length) console.log('FAILED: ' + failed.map((row) => row.name).join(' | '));
  process.exit(failed.length ? 1 : 0);
})().catch((error) => {
  console.error('HARNESS ERROR', error);
  process.exit(1);
});
