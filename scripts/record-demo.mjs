// Records the demo clip: two phones side by side, one shop run from start to settle-up.
// Run: npm run demo (starts the emulators; needs `npm start --prefix web` running and ffmpeg).
// Writes docs/demo/pantryplan-demo.mp4 and docs/demo/poster.webp. Example data only.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, devices } from '@playwright/test';

const BASE = process.env.BASE_URL ?? 'http://localhost:4200';
const OUT = 'docs/demo';
const run = Date.now();
const phone = devices['iPhone 15'];
const pause = (page, ms) => page.waitForTimeout(ms);

const browser = await chromium.launch();

async function signUp(name) {
  const page = await (await browser.newContext(phone)).newPage();
  await page.goto(`${BASE}/sign-in`);
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Email').fill(`${name.toLowerCase()}-${run}@example.com`);
  await page.getByLabel('Password').fill('pantry-pass-123');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL(/welcome/);
  return page;
}

// Set up off camera: a flat, two roommates, a list.
const setupA = await signUp('Asha');
await setupA.getByLabel('Household name').fill('Flat 4B');
await setupA.getByRole('button', { name: 'Create household' }).click();
await setupA.waitForURL(/\/today$/);
const hid = setupA.url().split('/h/')[1].split('/')[0];
await setupA.goto(`${BASE}/h/${hid}/house`);
const code = (await setupA.getByTestId('invite-code').filter({ hasText: /\w{6}/ }).textContent()).trim();
const setupB = await signUp('Ben');
await setupB.getByLabel('Invite code').fill(code);
await setupB.getByRole('button', { name: 'Join household' }).click();
await setupB.waitForURL(/\/today$/);
await setupA.goto(`${BASE}/h/${hid}/list`);
await setupA.getByTestId('list-summary').filter({ hasText: /Nothing|to buy/ }).waitFor();
for (const item of ['2 L Oat milk', '6 Eggs', 'Sourdough bread', '1 kg Basmati rice', 'Spinach']) {
  await setupA.getByTestId('add-item-name').fill(item);
  await setupA.getByTestId('add-item').click();
  await pause(setupA, 150);
}
await setupA.context().close();
await setupB.context().close();

// On camera: two fresh phones, recording.
const dir = mkdtempSync(join(tmpdir(), 'pp-demo-'));
async function recordedPhone(name, path) {
  const context = await browser.newContext({ ...phone, recordVideo: { dir: join(dir, name), size: phone.viewport } });
  const page = await context.newPage();
  await page.goto(`${BASE}/sign-in`);
  await page.getByLabel('Email').fill(`${name.toLowerCase()}-${run}@example.com`);
  await page.getByLabel('Password').fill('pantry-pass-123');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL(/\/today$/);
  await page.goto(`${BASE}/h/${hid}/${path}`);
  return { page, context };
}
const ben = await recordedPhone('Ben', 'shop');
const asha = await recordedPhone('Asha', 'today');
const start = Date.now();
await ben.page.getByTestId('start-run').waitFor();
await asha.page.getByTestId('today-greeting').filter({ hasText: /\w/ }).waitFor();
await pause(ben.page, 1500);

// 1. Ben heads out; Asha's phone shows it at once.
await ben.page.getByTestId('start-run').click();
await asha.page.getByTestId('run-banner').waitFor();
await pause(asha.page, 1800);

// 2. Asha remembers lemons.
await asha.page.getByTestId('run-banner').click();
await asha.page.getByTestId('watching-note').waitFor();
await asha.page.getByTestId('shop-add').click();
await asha.page.getByTestId('shop-add').pressSequentially('4 Lemons', { delay: 90 });
await asha.page.keyboard.press('Enter');
await ben.page.getByTestId('late-tag').waitFor();
await pause(ben.page, 1500);

// 3. Ben ticks things off; Asha watches the bar fill.
for (const name of ['Lemons', 'Spinach', 'Oat milk', 'Eggs', 'Sourdough bread']) {
  await ben.page.getByRole('button', { name: `Tick off ${name}` }).click();
  await pause(ben.page, 650);
}
await pause(ben.page, 800);

// 4. Checkout: type the total, see the split.
await ben.page.getByTestId('finish-shop').click();
await pause(ben.page, 600);
await ben.page.getByTestId('checkout-total').pressSequentially('840', { delay: 160 });
await pause(ben.page, 1600);
await ben.page.getByTestId('checkout-split').click();
await ben.page.waitForURL(/\/money$/);
await pause(ben.page, 1200);

// 5. Asha pays him back: PAID.
await asha.page.getByRole('link', { name: 'Leave shop mode' }).click();
await asha.page.getByTestId('today-money').filter({ hasText: '₹' }).waitFor();
await pause(asha.page, 1400);
await asha.page.getByTestId('today-money').click();
await asha.page.getByTestId('record-payment').waitFor();
await pause(asha.page, 900);
await asha.page.getByTestId('record-payment').click();
await asha.page.getByTestId('all-square').waitFor();
await pause(asha.page, 2200);
const seconds = (Date.now() - start) / 1000;

const benVideo = ben.page.video();
const ashaVideo = asha.page.video();
await ben.context.close();
await asha.context.close();
await browser.close();

// Trim the sign-in, put the phones side by side with a gap, add names, encode.
const lead = (p) => Math.max(0, p);
const benPath = await benVideo.path();
const ashaPath = await ashaVideo.path();
mkdirSync(OUT, { recursive: true });
const benLead = lead(readLead(benPath, seconds));
const ashaLead = lead(readLead(ashaPath, seconds));
const font = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';
const label = (who) => `drawtext=fontfile=${font}:text='${who}':x=(w-tw)/2:y=h-46:fontsize=26:fontcolor=0x1f2a24`;
execFileSync('ffmpeg', [
  '-y', '-loglevel', 'error',
  '-ss', String(benLead), '-i', benPath,
  '-ss', String(ashaLead), '-i', ashaPath,
  '-filter_complex',
  `[0:v]pad=iw+40:ih+70:20:10:0xf7f1e8,${label('Ben at the shop')}[b];` +
  `[1:v]pad=iw+40:ih+70:20:10:0xf7f1e8,${label('Asha at home')}[a];` +
  `[b][a]hstack=inputs=2,fps=30,format=yuv420p[v]`,
  '-map', '[v]', '-t', String(seconds.toFixed(1)), '-c:v', 'libx264', '-crf', '22', '-preset', 'medium', '-movflags', '+faststart',
  join(OUT, 'pantryplan-demo.mp4'),
]);
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String((seconds * 0.55).toFixed(1)), '-i', join(OUT, 'pantryplan-demo.mp4'), '-frames:v', '1', join(OUT, 'poster.webp')]);
rmSync(dir, { recursive: true, force: true });
console.log(`Demo saved to ${OUT}/pantryplan-demo.mp4 (${seconds.toFixed(1)} s)`);

/** Seconds of sign-in at the start of a recording: its length minus the part we filmed. */
function readLead(path, filmed) {
  const out = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path]).toString();
  return Number(out) - filmed;
}

