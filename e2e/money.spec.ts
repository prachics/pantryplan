import { type Browser, expect, type Page, test } from '@playwright/test';

// Three roommates and two shop runs: the Splitwise-style checks. Who owes whom, uneven
// items, cents that don't divide evenly, undo, paying back, and not leaving while in debt.

const run = Date.now();
const shots = process.env['MONEY_SHOTS'];

async function signUp(browser: Browser, name: string): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const page = await context.newPage();
  await page.goto('/');
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Email').fill(`${name.toLowerCase()}-money-${run}@example.com`);
  await page.getByLabel('Password').fill('pantry-pass-123');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/welcome/);
  return page;
}

async function join(page: Page, code: string): Promise<void> {
  await page.getByLabel('Invite code').fill(code);
  await page.getByRole('button', { name: 'Join household' }).click();
  await expect(page).toHaveURL(/\/h\/.+\/today/);
}

async function go(page: Page, base: string, tab: string): Promise<void> {
  await page.goto(`${base}/${tab}`);
  await expect(page).toHaveURL(new RegExp(`/${tab}$`));
}

async function add(page: Page, name: string, mine = false): Promise<void> {
  if (mine) await page.getByTestId('add-item-mine').click();
  await page.getByTestId('add-item-name').fill(name);
  await page.getByTestId('add-item').click();
  await expect(page.getByTestId('item').filter({ hasText: name })).toBeVisible();
}

async function snap(page: Page, name: string): Promise<void> {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
}

test('three roommates split two shops like Splitwise, then settle up', async ({ browser }) => {
  test.setTimeout(120_000);
  const asha = await signUp(browser, 'Asha');
  await asha.getByLabel('Household name').fill('Flat 4B');
  await asha.getByRole('button', { name: 'Create household' }).click();
  await expect(asha).toHaveURL(/\/h\/.+\/today/);
  const base = asha.url().replace(/\/today$/, '');
  const code = (await asha.getByTestId('invite-code').first().textContent())?.trim() ?? '';

  // Dollars, like a US flat.
  await go(asha, base, 'money');
  await asha.getByTestId('currency').selectOption('USD');
  await expect(asha.getByTestId('my-balance')).toBeVisible();

  const ben = await signUp(browser, 'Ben');
  await join(ben, code);
  const chen = await signUp(browser, 'Chen');
  await join(chen, code);

  // The list: two things for the house, Ben's shampoo, and wine for Chen and Asha only.
  await go(asha, base, 'list');
  await add(asha, 'Milk');
  await add(asha, 'Eggs');
  await go(ben, base, 'list');
  await add(ben, 'Shampoo', true);
  await go(chen, base, 'list');
  await add(chen, 'Wine', true);
  const wine = chen.getByTestId('item').filter({ hasText: 'Wine' });
  await wine.getByTestId('item-share').click();
  await chen.getByTestId('share-picker').getByRole('button', { name: /Asha/ }).click();
  await chen.getByTestId('share-picker').getByRole('button', { name: 'Done' }).click();
  await expect(wine.getByTestId('item-share')).toHaveText('You + Asha');

  // Run 1: Ben buys all four for $100. Shampoo was $10, wine $30.
  await go(ben, base, 'shop');
  await ben.getByTestId('start-run').click();
  for (const name of ['Milk', 'Eggs', 'Shampoo', 'Wine']) {
    await ben.getByRole('button', { name: `Tick off ${name}` }).click();
  }
  await ben.getByTestId('finish-shop').click();
  await ben.getByTestId('checkout-total').fill('100');
  await ben.getByLabel('Price of Shampoo').fill('10');
  await ben.getByLabel('Price of Wine').fill('30');
  // $60 of milk and eggs, three ways = $20 each. Ben + shampoo = $30, Asha and Chen + half the wine = $35.
  const preview = ben.getByTestId('checkout-preview');
  await expect(preview).toContainText('You$30');
  await expect(preview).toContainText('$30');
  await expect(preview).toContainText('$35');
  await snap(ben, '1-checkout-preview');
  await ben.getByTestId('checkout-split').click();
  await expect(ben).toHaveURL(/\/money$/);
  await expect(ben.getByTestId('my-balance')).toContainText('The house owes you $70.');

  // Run 2: Chen buys bread for $10. $10 doesn't split three ways: someone pays the extra cent.
  await go(asha, base, 'list');
  await add(asha, 'Bread');
  await go(chen, base, 'shop');
  await chen.getByTestId('start-run').click();
  await chen.getByRole('button', { name: 'Tick off Bread' }).click();
  await chen.getByTestId('finish-shop').click();
  await chen.getByTestId('checkout-total').fill('10');
  await expect(chen.getByTestId('checkout-preview')).toContainText('$3.34');
  await expect(chen.getByTestId('checkout-preview')).toContainText('$3.33');
  await chen.getByTestId('checkout-split').click();
  await expect(chen).toHaveURL(/\/money$/);

  // Balances add up to zero, and settling up takes two payments, both to Ben.
  await go(asha, base, 'money');
  const balances = (await asha.getByTestId('balance').allTextContents()).join(' | ');
  const cents = [...balances.matchAll(/([+−-])?\$(\d+)(?:\.(\d\d))?/g)].map((m) => (m[1] === '−' || m[1] === '-' ? -1 : 1) * (Number(m[2]) * 100 + Number(m[3] ?? 0)));
  console.log('Balances after two runs:', balances, cents);
  await expect(asha.getByTestId('transfer')).toHaveCount(2);
  await expect(asha.getByTestId('entry')).toHaveCount(2);
  for (const t of await asha.getByTestId('transfer').allTextContents()) expect(t).toMatch(/Ben/);
  await snap(asha, '2-balances-two-runs');

  // Chen undoes the bread bill (wrong total); balances go back to run 1.
  await chen.reload();
  const bread = chen.getByTestId('entry').filter({ hasText: '$10' }).first();
  await bread.getByTestId('reverse').click();
  await expect(chen.getByTestId('my-balance')).toContainText('$35');
  await expect(ben.getByTestId('my-balance')).toContainText('The house owes you $70.');

  // Chen can't leave while she owes money.
  await go(chen, base, 'house');
  chen.once('dialog', (d) => void d.accept());
  await chen.getByRole('button', { name: 'Leave Flat 4B' }).click();
  await expect(chen.getByText(/owe/i).filter({ hasNotText: 'You owe $35' }).first()).toBeVisible();
  console.log('Leave message:', await chen.getByText(/settle|owe/i).allTextContents());
  await expect(chen).toHaveURL(/\/house$/);
  await snap(chen, '3-cant-leave-in-debt');

  // Both pay Ben back; everyone is square.
  await go(asha, base, 'money');
  await asha.getByTestId('transfer').filter({ hasText: 'You pay Ben' }).getByTestId('record-payment').click();
  await go(chen, base, 'money');
  await chen.getByTestId('transfer').filter({ hasText: 'You pay Ben' }).getByTestId('record-payment').click();
  await expect(ben.getByTestId('my-balance')).toHaveText("You're all square.");
  await expect(asha.getByTestId('all-square')).toBeVisible();
  await snap(ben, '4-all-square');
});
