// Takes the README screenshots against the emulators with realistic demo data.
// Run: npm run screenshots (starts the emulators; needs `npm start --prefix web` running).
import { chromium, devices } from '@playwright/test';

const BASE = process.env.BASE_URL ?? 'http://localhost:4200';
const OUT = 'docs/screenshots';
const run = Date.now();

async function signUp(browser, name, opts = {}) {
  const context = await browser.newContext({ deviceScaleFactor: 2, viewport: { width: 1280, height: 860 }, ...opts });
  const page = await context.newPage();
  await page.goto(`${BASE}/sign-in`);
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Email').fill(`${name.split(' ')[0].toLowerCase()}-${run}@example.com`);
  await page.getByLabel('Password').fill('pantry-pass-123');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL(/welcome/);
  return page;
}

async function ready(page, testId, text) {
  await page.getByTestId(testId).filter({ hasText: text }).waitFor();
}

async function addItem(page, name, qty = '') {
  await page.getByTestId('add-item-name').fill(qty ? `${qty} ${name}` : name);
  await page.getByTestId('add-item').click();
}

async function tab(page, name, ready) {
  await page.getByRole('link', { name, exact: true }).first().click();
  await page.waitForURL(new RegExp(`/${name.toLowerCase()}$`));
  if (ready) await ready();
}

const browser = await chromium.launch();

// Sign-in page
{
  const ctx = await browser.newContext({ deviceScaleFactor: 2, viewport: { width: 1280, height: 800 } });
  const p = await ctx.newPage();
  await p.goto(`${BASE}/sign-in`);
  await p.getByRole('heading', { name: 'Welcome back' }).waitFor();
  await p.waitForTimeout(600);
  await p.screenshot({ path: `${OUT}/sign-in.png` });
  await ctx.close();
}

const asha = await signUp(browser, 'Asha');
await asha.getByLabel('Household name').fill('Flat 4B');
await asha.getByRole('button', { name: 'Create household' }).click();
await ready(asha, 'today-greeting', /\w/);
await tab(asha, 'House');
await ready(asha, 'invite-code', /\w{6}/);
const code = (await asha.getByTestId('invite-code').textContent()).trim();

const ben = await signUp(browser, 'Ben Okafor');
await ben.getByLabel('Invite code').fill(code);
await ben.getByRole('button', { name: 'Join household' }).click();
await ready(ben, 'today-greeting', /\w/);
await tab(ben, 'List', () => ready(ben, 'list-summary', /Nothing/));
const chen = await signUp(browser, 'Chen');
await chen.getByLabel('Invite code').fill(code);
await chen.getByRole('button', { name: 'Join household' }).click();
await ready(chen, 'today-greeting', /\w/);
await tab(chen, 'List', () => ready(chen, 'list-summary', /Nothing/));

for (const [n, q] of [['Bananas', '6'], ['Spinach', '1 bag'], ['Greek yogurt', '500 g'], ['Sourdough bread', '']]) await addItem(ben, n, q);
for (const [n, q] of [['Oat milk', '2 L'], ['Basmati rice', '1 kg'], ['Dish soap', ''], ['Eggs', '12']]) await addItem(chen, n, q);
// Ben splits his yoghurt with Asha only
{
  const row = ben.getByTestId('item').filter({ hasText: 'Greek yogurt' });
  await row.getByTestId('item-share').click();
  await ben.getByTestId('share-picker').getByRole('button', { name: /Asha/ }).click();
  await ben.getByTestId('share-picker').getByRole('button', { name: /Ben|Me/ }).click();
  await ben.getByTestId('share-picker').getByRole('button', { name: 'Done' }).click();
}
await ready(asha, 'invite-code', /\w{6}/);
await asha.waitForTimeout(500);
await asha.screenshot({ path: `${OUT}/house.png` });

// Meals for this week
await tab(asha, 'Plan');
await ready(asha, 'week-label', /\d/);
const days = await asha.evaluate(() => {
  const d = new Date();
  const monday = new Date(d);
  monday.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => {
    const x = new Date(monday);
    x.setDate(monday.getDate() + i);
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  });
});
const plan = [
  [0, 'dinner', 'Chicken curry', 'Ben Okafor', '500 g chicken thighs\n2 onions\n1 tin coconut milk\nGarlic\nGinger'],
  [1, 'dinner', 'Veggie tacos', 'Chen', 'Tortillas\n1 tin black beans\n2 avocados\nLime'],
  [2, 'breakfast', 'Overnight oats', '', 'Porridge oats\nBerries'],
  [2, 'dinner', 'Pasta night', 'Asha', '500 g pasta\nTomato sauce\nParmesan cheese'],
  [3, 'lunch', 'Leftover curry', '', ''],
  [4, 'dinner', 'Pizza with friends', 'Ben Okafor', 'Pizza dough\nMozzarella\nBasil'],
  [5, 'breakfast', 'Pancakes', 'Chen', 'Flour\nMilk\nEggs\nMaple syrup'],
  [6, 'dinner', 'Roast vegetables', 'Asha', 'Potatoes\nCarrots\nRed onion'],
];
for (const [i, slot, title, cook, ingredients] of plan) {
  await asha.getByTestId(`slot-${days[i]}-${slot}`).click();
  await asha.getByTestId('meal-title').fill(title);
  if (cook) await asha.getByLabel('Who’s cooking?').selectOption({ label: cook === 'Asha' ? 'Asha' : cook });
  await asha.getByTestId('meal-ingredients').fill(ingredients);
  await asha.getByTestId('save-meal').click();
  await asha.getByTestId(`slot-${days[i]}-${slot}`).filter({ hasText: title }).waitFor();
}
await asha.getByTestId(`slot-${days[0]}-dinner`).click();
await asha.getByTestId('meal-to-list').click();
await asha.getByText(/Added \d+ items/).waitFor();
await asha.getByRole('button', { name: 'Dismiss' }).click();
await asha.waitForTimeout(300);
await asha.screenshot({ path: `${OUT}/meals.png` });
await asha.getByTestId(`slot-${days[1]}-dinner`).click();
await asha.waitForTimeout(300);
await asha.screenshot({ path: `${OUT}/meal-editor.png` });
await asha.keyboard.press('Escape');
await asha.getByRole('button', { name: 'Close' }).click().catch(() => {});

// Tick a couple of things in the shop
await ben.getByRole('button', { name: 'Tick off Bananas' }).click();
await chen.getByRole('button', { name: 'Tick off Dish soap' }).click();

await tab(asha, 'List');
await ready(asha, 'list-summary', /to buy/);
await asha.getByTestId('add-item-mine').click();
await addItem(asha, 'Protein bars', '6');
await asha.getByTestId('add-item-mine').click();
await asha.waitForTimeout(3000); // let the "just arrived" highlight fade
await asha.screenshot({ path: `${OUT}/list-desktop.png`, fullPage: true });
await tab(asha, 'Today', () => ready(asha, 'today-greeting', /\w/));
await asha.waitForTimeout(500);
await asha.screenshot({ path: `${OUT}/today-desktop.png` });

// Ben on his phone
const phone = await browser.newContext({ ...devices['iPhone 15'] });
const bp = await phone.newPage();
await bp.goto(`${BASE}/sign-in`);
await bp.getByLabel('Email').fill(`ben-${run}@example.com`);
await bp.getByLabel('Password').fill('pantry-pass-123');
await bp.getByRole('button', { name: 'Sign in' }).click();
await ready(bp, 'today-greeting', /\w/);
await bp.waitForTimeout(600);
await bp.screenshot({ path: `${OUT}/today-phone.png` });
await bp.getByRole('link', { name: 'List', exact: true }).last().click();
await ready(bp, 'list-summary', /to buy/);
await bp.waitForTimeout(600);
await bp.screenshot({ path: `${OUT}/list-phone.png` });
await bp.getByRole('link', { name: 'Shop', exact: true }).click();
await bp.getByTestId('shop-progress').waitFor();
await bp.getByTestId('start-run').click();
await bp.getByTestId('finish-shop').waitFor();
// Asha remembers something while Ben is out
await tab(asha, 'List');
await asha.getByTestId('run-banner').waitFor();
await addItem(asha, 'Lemons', '4');
await bp.getByTestId('late-tag').first().waitFor();
await bp.waitForTimeout(2200);
await bp.screenshot({ path: `${OUT}/shop-phone.png` });
await asha.waitForTimeout(2500);
await asha.screenshot({ path: `${OUT}/run-desktop.png` });

// Ben checks out: types the total and prices the yoghurt he's sharing with Asha
for (const name of ['Greek yogurt', 'Chicken thighs', 'Spinach', 'Onions', 'Garlic', 'Eggs']) {
  await bp.getByRole('button', { name: `Tick off ${name}` }).click();
}
await bp.getByTestId('finish-shop').click();
await bp.getByTestId('checkout-total').fill('1,240');
await bp.getByTestId('checkout-price').first().fill('180');
await bp.waitForTimeout(500);
await bp.screenshot({ path: `${OUT}/checkout-phone.png` });
await bp.getByTestId('checkout-split').click();
await bp.waitForURL(/\/money$/);
await bp.getByTestId('entry').first().waitFor();
await bp.waitForTimeout(800);
await bp.screenshot({ path: `${OUT}/money-phone.png` });
await asha.getByRole('link', { name: 'Money', exact: true }).first().click();
await asha.getByTestId('entry').first().waitFor();
await asha.waitForTimeout(800);
await asha.screenshot({ path: `${OUT}/money-desktop.png` });
await asha.getByRole('link', { name: 'Fridge', exact: true }).first().click();
await asha.getByTestId('fridge-item').first().waitFor();
await asha.getByRole('button', { name: 'Used up Bananas' }).click();
await asha.getByTestId('use-it-up').first().waitFor();
await asha.waitForTimeout(3800);
await asha.screenshot({ path: `${OUT}/fridge-desktop.png` });

// Back on Today: say "I'm in" for tonight, with the live feed filling up
await asha.getByRole('link', { name: 'Today', exact: true }).first().click();
await ready(asha, 'today-greeting', /\w/);
const rsvp = asha.getByTestId('tonight-rsvp');
if (await rsvp.waitFor({ timeout: 5000 }).then(() => true, () => false)) {
  await rsvp.getByRole('button', { name: "I'm in" }).click();
  await rsvp.getByRole('button', { name: "I'm in", pressed: true }).waitFor();
}
await asha.getByTestId('feed-item').first().waitFor();
await asha.waitForTimeout(800);
await asha.screenshot({ path: `${OUT}/today-desktop.png` });
await bp.getByRole('link', { name: 'Plan', exact: true }).last().click();
await ready(bp, 'week-label', /\d/);
await bp.waitForTimeout(600);
await bp.screenshot({ path: `${OUT}/meals-phone.png` });

await browser.close();
console.log('Screenshots saved to', OUT);
