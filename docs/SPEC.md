# PantryPlan spec

## The problem
Roommates share a fridge but not a shopping list. Someone buys milk twice, nobody buys
rice, and the "what's for dinner" plan lives in a group chat that scrolls away.

## Who it is for
2 to 6 people who share a home and shop for some things together. They use phones
in the shop and laptops at home.

## What it does (v1)
1. **Sign in** with email and password or Google (Firebase Auth).
2. **Households.** A user creates a household ("Flat 4B") and gets a 6-letter invite
   code. Roommates join with the code. A user can be in more than one household and
   switch between them. Anyone can leave; the last one out deletes the household.
3. **Shared grocery list.** Add an item with an optional quantity and a category
   (produce, dairy, meat, bakery, pantry, frozen, household, other). Tick it off in
   the shop, untick it, delete it, or clear all ticked items at once. Items are grouped
   by category and show who added them. Changes appear on every device within a
   second, without a refresh.
4. **Weekly meal plan.** A 7-day grid with breakfast, lunch and dinner. Add a meal with
   a title, an optional cook and a list of ingredients. One tap sends the meal's
   ingredients to the grocery list; an ingredient that is already on the list (not
   ticked) is not added twice.
5. **Works on a phone.** Mobile-first layout, big tap targets, and the list still loads
   in a shop with bad signal (Firestore offline cache).

## Out of scope for v1
Prices and budgets, recipe import, push notifications, barcode scanning, native apps.

## Architecture
- **Front end:** Angular 22 (standalone components, signals, zoneless), TypeScript strict,
  Tailwind CSS 4. Talks to Firestore directly for reads and simple writes, so updates are
  live through `onSnapshot` listeners.
- **Back end:** Node.js 22 Cloud Functions (2nd gen, on GCP) for the writes that need
  trust: creating and joining households (invite codes are secret), leaving, and
  turning a meal into list items.
- **Data:** Cloud Firestore. Firebase Auth for identity. Security rules decide who can
  read and write each document; the rules have their own tests.
- **Local dev:** the Firebase Emulator Suite with a `demo-` project, so the whole app
  runs with no Google Cloud account.

## Data model (Firestore)
v2 added runs, money, the fridge, eating-in answers and the live feed. Money is whole cents.

| Path | Fields | Who writes |
| --- | --- | --- |
| `households/{hid}` | name, ownerId, memberIds[], members{uid: {name}}, inviteCode, currency (INR, USD, EUR, GBP), activeRun {id, shopperId, shopperName, startedAt} or null, createdAt | Functions only |
| `households/{hid}/items/{itemId}` | name, quantity, category, checked, checkedBy, addedBy, addedByName, sharers[] ([] = whole house, [addedBy] = personal), mealId?, createdAt | Members (only the adder changes sharers) |
| `households/{hid}/meals/{mealId}` | date (YYYY-MM-DD), slot, title, cookId?, ingredients[{name, quantity}], rsvps{uid: in or out}, createdBy, createdAt | Members (rsvps: only your own answer) |
| `households/{hid}/presence/{uid}` | view, lastSeen (server time) | That user |
| `households/{hid}/runs/{runId}` | shopperId, shopperName, status (shopping, cancelled, done), startedAt, endedAt, totalCents?, ledgerId? | Functions only |
| `households/{hid}/ledger/{entryId}` | kind (bill, expense, settlement, reversal), totalCents, currency, deltas{uid: cents}, owed?, lines?, title?, splitMode? (equal, exact), paidBy?, paidByName?, from?, to?, reverses?, createdBy, createdAt. Append-only; a bill's id is its run id, an expense's is `exp_<key>` | Functions only |
| `households/{hid}/balances/current` | cents{uid: n} (positive = the house owes you; sums to 0), updatedAt | Functions only |
| `households/{hid}/fridge/{itemId}` | name, quantity, category, shelfDays, sharers, boughtBy, runId, boughtAt, status (in, used, binned), statusBy, statusAt | Checkout fills it; members change only status |
| `households/{hid}/activity/{id}` | kind, by, byName, text, at | Functions only |
| `inviteCodes/{code}` | householdId | Functions only (clients can't read it) |

## Cloud Functions (callable)
| Name | Input | Does |
| --- | --- | --- |
| `createHousehold` | `{ name }` | Makes the household and a unique invite code, adds the caller |
| `joinHousehold` | `{ code }` | Finds the household by code, adds the caller |
| `leaveHousehold` | `{ householdId }` | Removes the caller (refused while they owe or are owed money); deletes the household when empty |
| `addMealToList` | `{ householdId, mealId }` | Adds the meal's ingredients to the list, skipping ones already there |
| `startRun` / `cancelRun` | `{ householdId[, runId] }` | Takes or frees the one-run-at-a-time lock (`activeRun`) in a transaction; stale after 6 hours |
| `checkoutRun` | `{ householdId, runId, totalCents, prices? }` | Splits the bill to the cent, writes the ledger entry and balances, moves food to the fridge, ends the run. Idempotent |
| `addExpense` | `{ householdId, title, totalCents, paidBy, split: { mode: 'equal', members } or { mode: 'exact', shares }, key }` | Adds a non-grocery expense (rent, bills, takeout) for whoever paid, split equally or by exact amounts. Idempotent by key |
| `recordSettlement` | `{ householdId, from, to, cents, key }` | Records a payment between two roommates, in full or in part. Idempotent by key |
| `reverseEntry` | `{ householdId, entryId }` | Undoes an entry by adding its opposite |
| `setCurrency` | `{ householdId, currency }` | Changes the currency while everyone is square |

## Quality bar
- Every function and every security rule has a test that runs against the emulators.
- An end-to-end test signs in two roommates in two browsers and checks that an item one
  adds shows up for the other.
- Lint, typecheck, unit tests and build run in CI on every pull request.
