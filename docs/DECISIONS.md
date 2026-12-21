# Decisions and trade-offs

Every choice here had a real alternative. For each one: what we chose, what else we could
have done, why we picked it, and what it cost us. The newest decisions are at the bottom.
Presence has its own longer write-up in [decisions/presence.md](decisions/presence.md).

---

## 1. Firebase instead of a custom API and SQL database
**Chose:** Cloud Firestore + Cloud Functions + Firebase Auth + Hosting.
**Instead of:** an Express or Nest API on Cloud Run with PostgreSQL, plus WebSockets for live updates.
**Why:** the core feature is "a change shows on everyone's phone in a second, even after a
bad signal". Firestore gives live listeners, an offline cache and conflict handling out of the
box, and Auth plugs straight into the security rules. A custom stack would have meant
building and testing all of that ourselves before the first feature.
**Cost:** no joins and no SQL. Reports like "spend per month" have to be computed from the
ledger rather than queried. We're tied to Google's pricing and APIs. Cloud Functions need the
Blaze (pay-as-you-go) plan, though a household stays well inside the free usage.

## 2. Two write paths: client writes and callable functions
**Chose:** list items, meals, eating-in answers, presence and fridge status are written by
the browser and checked by security rules. Everything that touches trust (households, invite
codes, the shop-run lock, money) goes through callable functions.
**Instead of:** all writes through functions (simple, but slow and no offline), or all writes
from the client (fast, but money would rely on rules alone).
**Why:** ticking milk in a shop with one bar of signal must feel instant and work offline. A
bill split must never be fakeable.
**Cost:** two models to learn. The rules hold real logic (only the adder changes who an item
is for, you can only answer for yourself), so the rules have their own test suite.

## 3. Money only in Cloud Functions, in integer cents, in one transaction
**Chose:** every amount is an integer number of cents (paise for INR). Splitting, balances
and the ledger are written only by functions, each inside one Firestore transaction.
**Instead of:** floating-point amounts, or computing the split in the browser and saving it.
**Why:** `0.1 + 0.2 !== 0.3`. A split that's off by a cent never balances. Doing it in a
transaction means the ledger, the balances, the fridge and the end of the run all commit
together or not at all.
**Cost:** checkout and expenses need the network, so you can't split a bill offline. The
shopper can keep ticking offline and split when back online.

## 4. Append-only ledger, balances as a cache
**Chose:** `ledger/{id}` entries are never edited or deleted. A mistake gets an opposite
"reversal" entry. `balances/current` is a cached sum that each function updates in the same
transaction, and a test rebuilds it from the ledger to prove they match.
**Instead of:** editable bills, or computing balances by summing the ledger on every read.
**Why:** a money history people can trust is one nobody can quietly rewrite. A cache means
the balance shows with one read instead of reading every entry.
**Cost:** there's no "edit". You undo and add it again. The history grows with every undo.
The cache could drift if a bug skipped it, which is why the replay test exists.

## 5. Idempotency keys on every money write
**Chose:** a bill's ledger id is its run id, a payment's is `pay_<key>` and an expense's is
`exp_<key>`, where the app makes one key per press. If the entry already exists, the function
returns the first result.
**Instead of:** disabling the button and hoping.
**Why:** phones double-tap, and networks retry. A test fires two checkouts at the same
moment and checks that only one is charged.
**Cost:** the app has to create and keep a key per action (one per open expense sheet, one
per "Paid" press).

## 6. Leftover cents rotate between people
**Chose:** `allocate(total, n, seed)` gives every person `floor(total / n)` and hands the
leftover cents one at a time, starting at a position chosen by a seed from the run or expense id.
**Instead of:** always giving the extra cent to the payer or to the first person.
**Why:** over many shops nobody always pays the odd cent, and the sum is always exactly right.
**Cost:** the same amount can split slightly differently on two bills ($3.34 / $3.33 /
$3.33 vs $3.33 / $3.34 / $3.33), which can surprise people comparing them.

## 7. Split rule at checkout: priced lines first, the rest evenly
**Chose:** the shopper types the total and, optionally, prices for personal or shared items.
Priced lines go to their people. The rest of the total is shared evenly across the unpriced
lines, and each line is split between the people it's for.
**Instead of:** asking for every item's price (accurate but nobody does it at the till), or
one even split (fast but wrong for personal items).
**Why:** you only need to price what's not for everyone, usually one or two things.
**Cost:** unpriced lines are treated as equal in cost, so a pricey shared item and a cheap one
count the same. Price it if it matters.

## 8. One shop run at a time, with a stale-lock timeout
**Chose:** `household.activeRun` is a lock taken in a transaction by `startRun`. A run older
than 6 hours can be taken over.
**Instead of:** allowing parallel runs, or no runs at all (just ticking).
**Why:** the run decides who paid at checkout and who sees "Just added" items. Two people
shopping at once would double-buy and double-charge. The timeout means a forgotten run
never locks the house.
**Cost:** two people really can't split a big shop between two stores in one run.

## 9. Fewest payments for settling up (greedy)
**Chose:** the biggest debtor pays the biggest creditor, again and again (at most n − 1 payments).
**Instead of:** everyone paying everyone they owe per bill.
**Why:** that's what people know from Splitwise's "simplify debts", and with up to 12 people
greedy is fast and nearly always optimal.
**Cost:** you might pay someone you never shared a bill with. That's correct overall but can
look odd at first.

## 10. You can't leave a household while you owe or are owed money
**Chose:** `leaveHousehold` refuses with "Settle up first: you owe the house ₹350."
**Instead of:** letting people leave and keeping their balance as a ghost.
**Why:** balances must always sum to zero across current members.
**Cost:** someone who moves out must settle first, even for a few cents.

## 11. Currency per household, changeable only while everyone is square
**Chose:** INR, USD, EUR or GBP on the household. `setCurrency` refuses while anyone owes anything.
**Instead of:** a currency per entry, with conversion.
**Why:** a household shares one currency, and converting old debts would change what people owe.
**Cost:** no mixed-currency trips. The default is INR, so US households switch once on the Money page.

## 12. Presence by Firestore heartbeat, not the Realtime Database
See [decisions/presence.md](decisions/presence.md).
**Cost:** "away" shows up to 60 seconds late. That's fine for "who's home", not for a chat app.

## 13. Eating-in answers as a map on the meal
**Chose:** `meals/{id}.rsvps = { uid: 'in' | 'out' }`.
**Instead of:** a subcollection `meals/{id}/rsvps/{uid}`.
**Why:** the week view needs one listener for all meals and their answers, not one per meal.
**Cost:** a careful rule (`isOwnRsvp`) that only lets you change your own key in the map.

## 14. The activity feed is written by the functions, not by triggers
**Chose:** each function writes its feed line in the same transaction as the change.
**Instead of:** Firestore triggers that watch collections and write the feed afterwards.
**Why:** the feed can never say something happened that didn't, or miss something that did.
It's also simpler to test (no trigger emulator timing).
**Cost:** each new function has to remember to log. Client-side changes like adding a list
item don't appear in the feed.

## 15. Zoneless Angular with signals
**Chose:** Angular 22 without Zone.js. All state is signals, and listeners set signals.
**Instead of:** classic zone-based change detection, or RxJS stores.
**Why:** less magic and a smaller bundle. Firestore callbacks fire outside Angular anyway, and
signals make "this changed, redraw" explicit.
**Cost:** anything that isn't a signal doesn't redraw. Clocks like "2 min ago" need a ticking
`now` signal. Every listener must be unsubscribed on destroy.

## 16. Shared pure code for the browser and the functions
**Chose:** money maths, fridge shelf lives and the cook rota live in `functions/src/shared`
with no Firebase imports, and the web app imports them as `@shared/*`.
**Instead of:** two copies, or calling a function for every preview.
**Why:** the split preview at checkout, and in the expense sheet, is the same code the server
runs, so what you see is what gets saved.
**Cost:** the web build reaches into the functions folder, and that code must stay free of
Node-only APIs.

## 17. Emulators and a `demo-` project for all development and tests
**Chose:** local dev, unit tests, rules tests and end-to-end tests all run on the Firebase
emulators with project id `demo-pantryplan`.
**Instead of:** a shared dev Firebase project.
**Why:** no Google account is needed to run or contribute, nothing can touch production, and
CI is free and repeatable.
**Cost:** Java is needed locally. The emulator differs from production in small ways
(transaction retry timing, for example, made one race test need a longer timeout on CI).

## 18. Production config served by Firebase Hosting
**Chose:** `environment.prod.ts` has `firebase: null`. At start-up the app fetches
`/__/firebase/init.json`, which Hosting serves for the project it's deployed to.
**Instead of:** committing the web config, or injecting it at build time.
**Why:** the same build deploys to any Firebase project, and no project details sit in the repo.
**Cost:** one extra request before the app starts, and the production build only runs on
Firebase Hosting (or with that file faked).

## 19. Deploy from Google Cloud Shell
**Chose:** the deploy guide uses Cloud Shell: clone, `npm run setup`,
`firebase login --no-localhost`, `npm run deploy`.
**Instead of:** a GitHub Actions deploy with a service-account key.
**Why:** no key to create, store or leak, and nothing to install on your own computer.
**Cost:** deploys are manual. A CI deploy on merge to main is a good next step once the project
is settled (use Workload Identity Federation, not a key file).

## 20. Splitwise-style expenses inside the same ledger
**Chose:** `addExpense` writes a `kind: 'expense'` entry to the same ledger, with an equal
split (people ticked) or exact amounts that must add up. Partial payments reuse
`recordSettlement`, which already took any amount.
**Instead of:** a separate "bills" feature with its own balances, or leaving money outside groceries.
**Why:** testing against Splitwise showed the one big gap: rent and bills had nowhere to go.
One ledger means one balance and one settle-up for everything.
**Cost:** no percentage or shares splits yet, and no recurring expenses. Both fit the same
`split` shape later.

## 21. Native `confirm()` before leaving a household
**Chose:** the browser's own confirm dialog.
**Instead of:** a custom modal.
**Why:** it's accessible, can't be missed, and costs no code for a rare action.
**Cost:** it looks out of place in the receipt design, and end-to-end tests must accept the dialog explicitly.
