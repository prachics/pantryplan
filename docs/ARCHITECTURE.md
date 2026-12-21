# PantryPlan architecture

This is how the parts fit together and how data moves through them. The product spec and the
full field list are in [SPEC.md](SPEC.md). Why each choice was made, and what it cost, is in
[DECISIONS.md](DECISIONS.md).

## The parts

```
                         ┌───────────────────────────── Firebase project ─────────────────────────────┐
                         │                                                                             │
 Browser (phone/laptop)  │   Firebase Hosting ── serves the Angular build + /__/firebase/init.json    │
 ┌────────────────────┐  │                                                                             │
 │ Angular 22 app     │──┼──▶ Firebase Auth (email/password, Google) ── ID token on every request     │
 │  signals, zoneless │  │                                                                             │
 │  Firestore SDK     │◀─┼──▶ Cloud Firestore ◀── security rules check every client read and write    │
 │  offline cache     │  │          ▲                                                                  │
 └────────┬───────────┘  │          │ Admin SDK (skips rules), always inside a transaction             │
          │ httpsCallable│   Cloud Functions (2nd gen, Node 22, us-central1) ── verifies the caller    │
          └──────────────┼──▶ households · runs · money · meals                                        │
                         └─────────────────────────────────────────────────────────────────────────────┘
```

- **Web app (`web/`).** Angular 22 with standalone components and signals, and no Zone.js.
  `HouseholdContext` holds "the household on screen": the household doc, its people with
  colours and presence, balances, and helpers like `money()` and `short(uid)` ("You" or a first
  name). Pages read from it, so one listener serves the whole shell.
- **Cloud Functions (`functions/`).** Eleven callable functions, each a plain async function in
  `src/*.ts` that takes `(db, caller, data)`. `src/index.ts` only wires them to `onCall`. That
  makes them easy to test against the emulator without HTTP.
- **Shared code (`functions/src/shared/`).** Pure TypeScript with no Firebase imports: money
  maths, shelf lives, the cook rota and categories. The web app imports it as `@shared/*`, so
  the split preview in the browser is the same code the function runs.
- **Firestore.** One `households/{hid}` doc with subcollections: items, meals, presence, runs,
  ledger, balances, fridge, activity. Plus a top-level `inviteCodes/{code}` that no client can read.

## Two write paths

| | Client writes | Callable functions |
| --- | --- | --- |
| Used for | List items, meals and eating-in answers, presence, fridge status | Households, invite codes, shop runs, checkout, expenses, payments, undo, currency |
| Guarded by | Field-level security rules | Code inside a Firestore transaction |
| Feels | Instant, works offline (optimistic local write) | One network round trip |
| Example rule | You can only tick an item in your own name; only the person who added an item decides who it's for; you can only answer "eating in?" for yourself | Only the shopper can check out; the exact amounts must add up to the total; you can't leave while you owe money |

The rule of thumb: if a mistake or a cheat would move money or let someone into a household,
it goes through a function. Otherwise it's a client write, and the rules keep it honest.

## Main flows

### Adding an item (client write, live everywhere)
1. The app writes `items/{id}` with `addedBy = my uid`, `sharers` ([] = house, [me] = mine).
2. The Firestore SDK applies it to the local cache at once, so the item appears straight away.
3. The rules check membership, field types and lengths, the category, and that sharers are members.
4. Every other device's `onSnapshot` listener gets the change in about a second.

### Shop run (lock in a transaction)
1. `startRun` reads `household.activeRun` in a transaction. If someone else holds it (and it is
   younger than 6 hours), it refuses with their name. Otherwise it writes a `runs/{id}` doc
   and sets `activeRun`.
2. Everyone's shell sees `activeRun` change and shows the "Ben is at the shop" banner.
3. Items added while the run is open get a "Just added" tag on the shopper's phone (compared
   against the run's start time).
4. `cancelRun` frees the lock. A stale lock (over 6 hours old) can be taken over, so a
   forgotten run never blocks the house.

### Checkout (the money core)
`checkoutRun({ householdId, runId, totalCents, prices? })`, all in one transaction:
1. It reads the household, the run, the ledger entry with id = `runId`, the balances and the ticked items.
2. If that ledger entry already exists, it returns the first result. This is what makes a double tap safe.
3. It checks that the run is still open and that the caller is the shopper.
4. `splitBill` runs: priced lines cost their price, the rest of the total is shared evenly
   between unpriced lines, and each line is split evenly between its payers. Every split uses
   `allocate`, which hands out leftover cents one by one, starting at a position that rotates
   with a seed from the run id. The sum always equals the total exactly, or it throws.
5. It writes the ledger entry, applies the deltas to `balances/current`, deletes the ticked
   items, creates fridge docs with a shelf life, ends the run, clears `activeRun` and adds a
   feed line. All of this commits or none of it does.

### Expenses and payments
- `addExpense` takes a title, amount, payer and a split (`equal` with members, or `exact` with
  shares). `splitExpense` checks it, and the ledger entry id `exp_<key>` makes retries safe.
  Anyone in the house can log an expense for whoever paid.
- `recordSettlement` records "A paid B" for any amount up to what the app offers, so partial
  payments use the same function. Only A or B can record it.
- `reverseEntry` writes `rev_<id>` with the opposite deltas. An entry can be undone once, and
  an undo can't be undone.

### Balances and settling up
- `balances/current.cents` maps uid → cents (positive = the house owes you). It always sums to
  zero, because every entry's deltas sum to zero.
- `settleUp` (shared code, run in the browser) turns balances into the fewest payments: the
  biggest debtor pays the biggest creditor, repeatedly. With n people that's at most n − 1 payments.

## Security model
- **Identity:** every callable gets `request.auth` from Firebase Auth. `callerFrom()` refuses
  unauthenticated calls and reads the name from the token.
- **Membership:** `requireMember()` in functions and `isMember()` in rules both check
  `household.memberIds`.
- **Secrets:** invite codes live in `inviteCodes/{code}` and on the household doc. Clients
  can't list or read the codes collection, so you can only join with a code someone gave you.
- **Money is read-only to clients.** The ledger, balances, runs and activity are written only
  by functions. A rules test checks that a client can't fake a bill, an expense or a payment.
- **No keys in the repo.** The production web config comes from Hosting's
  `/__/firebase/init.json` at start-up. Web API keys aren't secret, but the rules and
  functions are the real gate either way.

## Live sync, offline and zoneless
- Each page subscribes with `onSnapshot` and unsubscribes in `DestroyRef.onDestroy`, so there
  are no leaked reads or "ghost" updates after you leave a page.
- Firestore's persistent local cache (`persistentLocalCache` with multi-tab) means the list
  loads in a shop with no signal, and ticks made offline sync when the phone reconnects.
- The app is zoneless: listener callbacks set signals, and signals re-render the view. Times
  like "2 min ago" and presence freshness use a `now` signal that ticks every 10 seconds.
- An empty first snapshot that came from the cache is ignored on the money page, so you never
  see "No bills yet" flash before the server answers.

## Presence
Each open tab writes `presence/{uid}` = `{ view, lastSeen: serverTimestamp() }` every 25
seconds while visible. Readers treat anything older than 60 seconds as away. "At the shop"
comes from the durable run doc, not from presence. See
[decisions/presence.md](decisions/presence.md).

## Environments
| | Local and CI | Production |
| --- | --- | --- |
| Project id | `demo-pantryplan` (a `demo-` id never touches real Google Cloud) | `pantryplan-5f78d` (alias `prod` in `.firebaserc`) |
| Config | `environment.ts` points at the emulators | `environment.prod.ts` has `firebase: null`, loaded from Hosting |
| Functions | Functions emulator | us-central1, max 10 instances, 256 MiB |
| Firestore | Emulator | `nam5` (US multi-region) |

## Testing pyramid
- **Pure logic** (shared code): fast Vitest tests, including randomised money checks.
- **Functions:** called directly against the Firestore emulator, including races fired with
  `Promise.all`.
- **Rules:** `@firebase/rules-unit-testing` with an allowed and a denied case for each rule.
- **End to end:** Playwright with separate browser contexts per roommate against the full
  emulator suite. These test the real UI, real functions and real rules together.
