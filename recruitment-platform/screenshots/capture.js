/**
 * Playwright screenshot capture script
 * Usage: node capture.js
 * Requires: npm install playwright
 * Captures all 13 screens of the RecruitAI dashboard
 */
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const BASE = 'http://localhost:5174';
const OUT  = path.join(__dirname);

const SCREENS = [
  { name: '01-login',               url: '/login',              wait: 500 },
  { name: '02-dashboard',           url: '/',                   wait: 1500, auth: true },
  { name: '03-candidates',          url: '/candidates',         wait: 1200, auth: true },
  { name: '04-candidate-detail',    url: '/candidates/FIRST',   wait: 1200, auth: true, dynamic: 'candidate' },
  { name: '05-jobs',                url: '/jobs',               wait: 1200, auth: true },
  { name: '06-job-detail',          url: '/jobs/FIRST',         wait: 1200, auth: true, dynamic: 'job' },
  { name: '07-applications',        url: '/applications',       wait: 1200, auth: true },
  { name: '08-application-detail',  url: '/applications/FIRST', wait: 1200, auth: true, dynamic: 'application' },
  { name: '09-interviews',          url: '/interviews',         wait: 1200, auth: true },
  { name: '10-ai-tasks',            url: '/ai-tasks',           wait: 1200, auth: true },
  { name: '11-organizations',       url: '/organizations',      wait: 1200, auth: true },
  { name: '12-users',               url: '/users',              wait: 1200, auth: true },
  { name: '13-audit-logs',          url: '/audit-logs',         wait: 1200, auth: true },
];

async function login(page) {
  await page.goto(`${BASE}/login`);
  await page.fill('input[type="email"]',    'admin@recruitai.com');
  await page.fill('input[type="password"]', 'password');
  await page.click('button[type="submit"]');
  await page.waitForURL(`${BASE}/`, { timeout: 8000 });
  console.log('  ✓ Logged in');
}

async function getFirstId(page, resource) {
  const res = await page.evaluate(async (r) => {
    const token = localStorage.getItem('token');
    const resp  = await fetch(`/api/v1/${r}?per_page=1`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }
    });
    const data = await resp.json();
    return data?.data?.[0]?.id || null;
  }, resource);
  return res;
}

(async () => {
  console.log('\n🚀 RecruitAI Screenshot Capture\n');
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 }
  });
  const page = await context.newPage();

  // Login once
  await login(page);

  for (const screen of SCREENS) {
    try {
      let url = screen.url;

      if (screen.dynamic) {
        const resourceMap = {
          candidate:   'candidates',
          job:         'jobs',
          application: 'applications',
        };
        const id = await getFirstId(page, resourceMap[screen.dynamic]);
        if (id) url = url.replace('FIRST', id);
        else { console.log(`  ⚠ Skipping ${screen.name} — no records`); continue; }
      }

      if (screen.auth) {
        await page.goto(`${BASE}${url}`);
      } else {
        await page.goto(`${BASE}${url}`);
      }

      await page.waitForTimeout(screen.wait);
      const file = path.join(OUT, `${screen.name}.png`);
      await page.screenshot({ path: file, fullPage: true });
      console.log(`  ✓ ${screen.name}.png`);
    } catch (err) {
      console.error(`  ✗ ${screen.name}: ${err.message}`);
    }
  }

  // Modal screenshots
  console.log('\n  📸 Capturing modal states...');

  // Candidate create modal
  await page.goto(`${BASE}/candidates`);
  await page.waitForTimeout(1000);
  await page.click('button:has-text("Add Candidate")');
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, '14-candidate-create-modal.png'), fullPage: true });
  console.log('  ✓ 14-candidate-create-modal.png');

  // Job create modal
  await page.goto(`${BASE}/jobs`);
  await page.waitForTimeout(1000);
  await page.click('button:has-text("Post Job")');
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, '15-job-create-modal.png'), fullPage: true });
  console.log('  ✓ 15-job-create-modal.png');

  // AI Task review modal
  await page.goto(`${BASE}/ai-tasks`);
  await page.waitForTimeout(1200);
  const reviewBtn = page.locator('button:has-text("Review")').first();
  if (await reviewBtn.isVisible()) {
    await reviewBtn.click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(OUT, '16-ai-review-modal.png'), fullPage: true });
    console.log('  ✓ 16-ai-review-modal.png');
  }

  await browser.close();
  console.log('\n✅ All screenshots saved to:', OUT, '\n');
})();
