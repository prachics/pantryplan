import { type Browser, expect, type Page, test } from '@playwright/test';

// Two roommates, two separate browsers (like two phones), one shared list.

const run = Date.now();

async function signUp(browser: Browser, name: string): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('/');
  await expect(page).toHaveURL(/sign-in/);
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Email').fill(`${name.toLowerCase()}-${run}@example.com`);
  await page.getByLabel('Password').fill('pantry-pass-123');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/welcome/);
  return page;
}

/**
 * Click a section tab and wait until the page has rendered its data. Angular renders the
 * DOM a moment before it wires up form bindings, so typing too early can be lost.
 */
async function openTab(page: Page, name: 'Today' | 'List' | 'Plan' | 'House'): Promise<void> {
  const path = name.toLowerCase();
  // Retry the click: right after sign-up the shell may still be swapping in.
  await expect(async () => {
    await page.getByRole('link', { name, exact: true }).first().click();
    await expect(page).toHaveURL(new RegExp(`/${path}$`), { timeout: 2000 });
  }).toPass({ timeout: 15_000 });
  const ready = {
    List: page.getByTestId('list-summary').filter({ hasText: /to buy|Nothing/ }),
    Today: page.getByTestId('today-greeting').filter({ hasText: /\w/ }),
    Plan: page.getByTestId('week-label').filter({ hasText: /\d/ }),
    House: page.getByTestId('invite-code').filter({ hasText: /\w{6}/ }),
  }[name];
  await expect(ready).toBeVisible();
}

test('roommates share a live grocery list and meal plan', async ({ browser }) => {
  // Asha starts a household.
  const asha = await signUp(browser, 'Asha');
  await asha.getByLabel('Household name').fill('Flat 4B');
  await asha.getByRole('button', { name: 'Create household' }).click();
  await expect(asha).toHaveURL(/\/h\/.+\/today/);
  // While she's alone, Today shows the invite code straight away.
  await expect(asha.getByTestId('invite-code')).toHaveText(/^\s*[A-Z2-9]{6}\s*$/);

  await openTab(asha, 'House');
  const code = (await asha.getByTestId('invite-code').textContent())?.trim() ?? '';
  expect(code).toMatch(/^[A-Z2-9]{6}$/);

  // Ben joins with the code (typed in lower case, with a dash).
  const ben = await signUp(browser, 'Ben');
  await ben.getByLabel('Invite code').fill(`${code.slice(0, 3).toLowerCase()}-${code.slice(3)}`);
  await ben.getByRole('button', { name: 'Join household' }).click();
  await expect(ben).toHaveURL(/\/h\/.+\/today/);

  // Asha sees Ben arrive in the member list without reloading.
  await expect(asha.getByTestId('member')).toHaveCount(2);
  // ...and that he's here right now (presence heartbeat).
  await expect(asha.getByTestId('member').filter({ hasText: 'Ben' })).toContainText('here now');
  await openTab(ben, 'List');

  // Asha adds milk on her laptop...
  await openTab(asha, 'List');
  await asha.getByTestId('add-item-name').fill('2 L Oat milk');
  await expect(asha.getByText('quantity 2 L')).toBeVisible();
  await asha.getByTestId('add-item').click();

  // ...and it shows up on Ben's phone, filed under Dairy, with who added it.
  const benMilk = ben.getByTestId('item').filter({ hasText: 'Oat milk' });
  await expect(benMilk).toBeVisible();
  await expect(benMilk).toContainText('2 L');
  await expect(benMilk.getByTitle('Added by Asha')).toBeVisible();
  await expect(ben.getByRole('region', { name: 'Dairy & eggs' })).toContainText('Oat milk');

  // Ben ticks it off in the shop; Asha sees it move to the basket.
  await ben.getByRole('button', { name: 'Tick off Oat milk' }).click();
  await expect(asha.getByTestId('done-item').filter({ hasText: 'Oat milk' })).toContainText('by Ben');
  await expect(asha.getByText('Nothing needed. Suspicious.').first()).toBeVisible();

  // Asha adds something just for her; Ben sees whose it is.
  await asha.getByTestId('add-item-mine').click();
  await asha.getByTestId('add-item-name').fill('Protein yoghurt');
  await asha.getByTestId('add-item').click();
  const ashaYoghurt = asha.getByTestId('item').filter({ hasText: 'Protein yoghurt' });
  await expect(ashaYoghurt.getByTestId('item-share')).toHaveText('Mine');
  await expect(ben.getByTestId('item').filter({ hasText: 'Protein yoghurt' }).getByTestId('item-share')).toHaveText("Asha's");

  // She changes her mind and shares it with Ben.
  await ashaYoghurt.getByTestId('item-share').click();
  await asha.getByTestId('share-picker').getByRole('button', { name: /Ben/ }).click();
  await asha.getByTestId('share-picker').getByRole('button', { name: 'Done' }).click();
  await expect(ben.getByTestId('item').filter({ hasText: 'Protein yoghurt' }).getByTestId('item-share')).toHaveText('You + Asha');
  await asha.getByRole('button', { name: 'Delete Protein yoghurt' }).click();
  await expect(asha.getByText('Nothing needed. Suspicious.').first()).toBeVisible();

  // Ben plans tonight's dinner and sends its ingredients to the list.
  await openTab(ben, 'Plan');
  const today = await ben.evaluate(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  await ben.getByTestId(`slot-${today}-dinner`).click();
  await ben.getByTestId('meal-title').fill('Chicken curry');
  await ben.getByTestId('meal-ingredients').fill('500 g chicken thighs\n2 onions\n1 tin coconut milk');
  await ben.getByTestId('save-meal').click();
  await expect(ben.getByTestId(`slot-${today}-dinner`)).toContainText('Chicken curry');

  await ben.getByTestId(`slot-${today}-dinner`).click();
  await ben.getByTestId('meal-to-list').click();
  await expect(ben.getByText('Added 3 items to the list.')).toBeVisible();

  // Asha sees the dinner on her plan and its ingredients on her list.
  await openTab(asha, 'Plan');
  await expect(asha.getByTestId(`slot-${today}-dinner`)).toContainText('Chicken curry');

  // She's eating in; Ben sees the headcount, and the fair-turn hint.
  await asha.getByTestId(`slot-${today}-dinner`).click();
  await asha.getByTestId('rsvp-in').click();
  await expect(asha.getByTestId('rsvp-in')).toHaveAttribute('aria-pressed', 'true');
  await expect(asha.getByTestId('whose-turn')).toContainText('Fair turn:');
  await asha.getByRole('button', { name: 'Close' }).click();
  await expect(ben.getByTestId(`slot-${today}-dinner`).getByTestId('meal-in-count')).toHaveText('1 in');
  await openTab(asha, 'List');
  await expect(asha.getByRole('region', { name: 'Meat & fish' })).toContainText('Chicken thighs');
  await expect(asha.getByTestId('list-summary')).toHaveText(/3 things to buy/);

  // Sending the same meal again doesn't double up.
  await ben.getByTestId(`slot-${today}-dinner`).click();
  await ben.getByTestId('meal-to-list').click();
  await expect(ben.getByText(/Added 0 items to the list\. Already on it:/)).toBeVisible();
});

test('a wrong invite code gets a clear message', async ({ browser }) => {
  const chen = await signUp(browser, 'Chen');
  await chen.getByLabel('Invite code').fill('ZZZZZZ');
  await chen.getByRole('button', { name: 'Join household' }).click();
  await expect(chen.getByRole('alert')).toHaveText("That invite code doesn't match a household. Check it with your roommate.");
});

test('one roommate goes shopping and the other adds a last-minute item', async ({ browser }) => {
  const asha = await signUp(browser, 'Maya');
  await asha.getByLabel('Household name').fill('Flat 9');
  await asha.getByRole('button', { name: 'Create household' }).click();
  await expect(asha).toHaveURL(/\/h\/.+\/today/);
  await openTab(asha, 'House');
  const code = (await asha.getByTestId('invite-code').textContent())?.trim() ?? '';
  const ben = await signUp(browser, 'Ravi');
  await ben.getByLabel('Invite code').fill(code);
  await ben.getByRole('button', { name: 'Join household' }).click();
  await expect(ben).toHaveURL(/\/h\/.+\/today/);

  await openTab(asha, 'List');
  await asha.getByTestId('add-item-name').fill('Bread');
  await asha.getByTestId('add-item').click();

  // Ben heads out.
  await ben.getByRole('link', { name: /^Shop/ }).filter({ visible: true }).first().click();
  await expect(ben).toHaveURL(/\/shop$/);
  await ben.getByTestId('start-run').click();
  await expect(ben.getByTestId('finish-shop')).toBeVisible();

  // Asha sees he's at the shop, and can't start a second run.
  await expect(asha.getByTestId('run-banner')).toContainText('Ravi is at the shop.');
  await asha.getByTestId('add-item-name').fill('Lemons');
  await asha.getByTestId('add-item').click();

  // The late item shows up on Ben's phone, flagged.
  const lemons = ben.getByTestId('shop-item').filter({ hasText: 'Lemons' });
  await expect(lemons.getByTestId('late-tag')).toHaveText('Just added');
  await expect(ben.getByTestId('shop-item').filter({ hasText: 'Bread' }).getByTestId('late-tag')).toHaveCount(0);

  await asha.getByTestId('run-banner').click();
  await expect(asha.getByTestId('watching-note')).toBeVisible();
  await expect(asha.getByTestId('shop-who')).toContainText('Ravi is shopping');

  // Ben ticks both, Asha watches the progress, then he's done and the banner goes.
  await ben.getByRole('button', { name: 'Tick off Bread' }).click();
  await ben.getByRole('button', { name: 'Tick off Lemons' }).click();
  await expect(asha.getByTestId('shop-progress')).toHaveText('2 of 2 in the basket');
  // He types the total; the app previews the split, the Cloud Function does it for real.
  await ben.getByTestId('finish-shop').click();
  await ben.getByTestId('checkout-total').fill('250');
  await expect(ben.getByTestId('checkout-preview')).toContainText('₹125');
  await ben.getByTestId('checkout-split').click();
  await expect(ben).toHaveURL(/\/money$/);
  await expect(ben.getByTestId('my-balance')).toContainText('The house owes you ₹125.');

  // The run is over for Maya too, and she owes her half.
  await expect(asha.getByTestId('start-run')).toBeVisible();
  await asha.getByRole('link', { name: 'Leave shop mode' }).click();
  await expect(asha.getByTestId('run-banner')).toHaveCount(0);
  await expect(asha.getByTestId('today-money')).toContainText('₹125');
  await expect(asha.getByTestId('feed')).toContainText('Ravi bought 2 things for ₹250');

  // She pays him back and records it; both are square.
  await asha.getByTestId('today-money').click();
  await expect(asha.getByTestId('transfer')).toContainText('You pay Ravi');
  await asha.getByTestId('record-payment').click();
  await expect(asha.getByTestId('all-square')).toBeVisible();
  await expect(ben.getByTestId('my-balance')).toHaveText("You're all square.");
  await expect(ben.getByTestId('entry')).toHaveCount(2);

  // What he bought is now in the fridge, with a shelf life. Maya eats the bread.
  await ben.getByRole('link', { name: 'Fridge', exact: true }).first().click();
  const bread = ben.getByTestId('fridge-item').filter({ hasText: 'Bread' });
  await expect(bread.getByTestId('fridge-left')).toHaveText('4 days left');
  await expect(ben.getByTestId('fridge-item')).toHaveCount(2);
  await asha.getByRole('link', { name: 'Fridge', exact: true }).first().click();
  await asha.getByRole('button', { name: 'Used up Bread' }).click();
  await expect(ben.getByTestId('fridge-item')).toHaveCount(1);
  await expect(ben.getByTestId('fridge-score')).toContainText('1 eaten');
});
