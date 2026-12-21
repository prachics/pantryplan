# PantryPlan

**Your flat’s groceries, meals and money in one live loop.**

PantryPlan is a full-stack web app for people who share a home. You plan dinners and say who's
eating in, and the shopping list fills itself. One roommate goes shopping while the others watch
live and add last-minute things. At the till, they type the total and the bill is split to the
cent between the people each item was for. The food then lands in a shared fridge that tells
you what to eat first. Rent, bills and takeout go into the same balance, Splitwise-style.

**Live:** https://pantryplan-5f78d.web.app ·
**Stack:** Angular 22 + TypeScript, Node.js Cloud Functions on GCP, Firebase Auth, Cloud Firestore

[![Two phones: one roommate shops while the other adds lemons, then the bill is split and paid back (23 s)](docs/demo/poster.webp)](docs/demo/pantryplan-demo.mp4)

*Click to watch the 23-second demo: two phones, one shop run, split and settled.*

<p>
  <img src="docs/screenshots/shop-phone.png" alt="Shop mode on a phone, with a last-minute item flagged" width="250" />
  <img src="docs/screenshots/checkout-phone.png" alt="Splitting the bill at checkout" width="250" />
  <img src="docs/screenshots/list-phone.png" alt="The shared list on a phone" width="250" />
</p>

---

## Contents
- [The problem](#the-problem)
- [What it does](#what-it-does)
- [How it's built](#how-its-built)
- [Key decisions and trade-offs](#key-decisions-and-trade-offs)
- [Quality: how it's tested](#quality-how-its-tested)
- [Run it locally](#run-it-locally)
- [Deploy](#deploy)
- [Project layout](#project-layout)
- [Documentation](#documentation)
- [What's next](#whats-next)

## The problem

Roommates share a fridge but not a shopping list, and the money side is even messier:

- **Double buys and gaps.** Two people buy milk, nobody buys rice. The "what's for dinner"
  plan lives in a group chat that scrolls away.
- **Two apps that don't talk.** Most flats pair a list app (AnyList, OurGroceries, Google
  Keep) with a bill splitter (Splitwise). After every shop, someone retypes the receipt into
  the splitter and works out which items were whose. That step is boring, so it gets skipped,
  and small debts turn into arguments.
- **Personal items break even splits.** Your shampoo and my protein bars are on the same
  receipt as the shared rice. An even three-way split is wrong, and itemising by hand is tedious.
- **Food gets wasted.** Nobody knows what's in the fridge or what's about to go off.
- **Splitwise's free tier now limits how many expenses you can add each day**, and the full
  version is a paid subscription.

**The insight:** a shared list already knows *what* was bought and *who each thing was for*.
If the same app knows *who paid*, the split falls out of the receipt with no retyping. If it
keeps going after the shop, the fridge can tell you what to eat first.

## What it does

### The loop
1. **Plan** the week's meals. Everyone says if they're eating in, and the app suggests whose
   turn it is to cook (whoever cooked least in the last four weeks).
2. **List.** A meal's ingredients go to the list in one tap, skipping anything already on it.
   Every item is for the **House**, **Mine**, or named roommates.
3. **Shop run.** "I'm at the shop" tells everyone with a live banner. Anything they add while
   you're out shows up on your phone flagged "Just added". Only one person can shop at a time.
4. **Checkout.** Type the receipt total and, if you like, the price of the personal things. A
   Cloud Function splits it to the cent: priced items go to their people, and the rest is
   shared evenly between the people each item was for.
5. **Fridge.** Bought food arrives with a rough shelf life (meat 3 days, dairy 7, pantry 180).
   "Use it up" suggests meals you've cooked before that use what's about to go off. A monthly
   score shows how much was eaten vs binned.

### Money, Splitwise-style
- **Add expense** for things that aren't a shop run, like rent, electricity or takeout. Pick
  who paid, then split it equally between the people ticked, or by exact amounts. If the exact
  amounts don't add up, the sheet tells you by how much before you can save.
- **Settle up** in the fewest payments (debts are simplified, like Splitwise). Record a payment
  **in full** with one tap, or **in part** with "Part".
- **Undo** any bill, expense or payment. The original stays in the history, struck through.
- **No silent exits.** You can't leave a household while you owe money or are owed it.
- **Currencies:** INR, USD, EUR, GBP, one per household. It can only change while everyone is square.

### Around the loop
- **Today** page: tonight's dinner and who's in, the fridge's most urgent items, your balance,
  and a live feed of what happened.
- **Live everywhere.** Every change shows on every device in about a second, without a refresh.
- **Presence:** "here now" on each roommate, and a cart on whoever is at the shop.
- **Works in a shop with bad signal.** Ticking items works offline and syncs later.
- **Invites:** a 6-letter code (no look-alike letters like O/0 or I/1) to copy or share.

![Today on a laptop: tonight's dinner, the live feed, the fridge and money](docs/screenshots/today-desktop.png)

| | |
| --- | --- |
| ![House money: balances, settle up and history](docs/screenshots/money-desktop.png) | ![The fridge, sorted by what to eat first](docs/screenshots/fridge-desktop.png) |

### The look
The design is a kitchen-table receipt: perforated card edges, dotted price leaders, a
highlighter stroke when you tick something off, a "PAID" stamp when you settle, and one fixed
colour per roommate. Phones get 5 tabs with a raised Shop button, and desktops get a left rail.
A panel of four AI agents (rival research, product, design and engineering) proposed and argued
over the concept. Their write-up is in [docs/DESIGN-v2.md](docs/DESIGN-v2.md).

## How it's built

```
 Angular 22 app ──── reads & simple writes (live onSnapshot) ────▶ Cloud Firestore
 (signals, zoneless,                                                  ▲   ▲
  Tailwind 4)    ──── trusted writes (callable functions) ─▶ Cloud Functions (Node 22, GCP)
       │                                                               │
       └────────────── sign in ──────────────▶ Firebase Auth ◀─────────┘ verifies caller
```

| Part | Tech | Where |
| --- | --- | --- |
| Front end | Angular 22 (standalone components, signals, zoneless), TypeScript strict, Tailwind CSS 4 | `web/` |
| Back end | Node.js 22 Cloud Functions (2nd gen) on GCP, region us-central1 | `functions/` |
| Data | Cloud Firestore with field-level security rules | `firestore.rules` |
| Identity | Firebase Auth (email/password and Google) | |
| Shared logic | Pure TypeScript used by both the app and the functions (money maths, fridge, cook rota) | `functions/src/shared/` |
| Tests | Vitest, Firebase rules unit testing, Playwright, all on the Firebase emulators | `functions/src`, `tests/rules`, `e2e/` |
| Hosting & CI | Firebase Hosting; GitHub Actions runs 3 jobs on every pull request | `.github/workflows/` |

**Two kinds of write.** Writes that need to feel instant go straight from the browser to
Firestore, and the security rules check every field: list items, meals, eating-in answers,
presence and fridge status. Writes that need trust go through Cloud Functions inside Firestore
transactions: households and invite codes, the shop-run lock, and all money. The full tour,
with each flow step by step, is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Key decisions and trade-offs

Each of these is written up with the alternatives and their costs in
[docs/DECISIONS.md](docs/DECISIONS.md).

| Decision | What we gave up |
| --- | --- |
| Firebase (Firestore + Functions) instead of a custom API and SQL database | Joins and SQL reports; some vendor lock-in |
| Client writes for list and meals, callable functions for money and households | Two write paths to understand; rules carry real logic |
| Money only in functions, in **integer cents**, in one transaction | Every money action needs the network (no offline checkout) |
| **Append-only ledger** with reversals, balances as a cached sum | Can't edit an entry, only undo and redo it |
| Idempotency keys (run id, `pay_<key>`, `exp_<key>`) | The app has to make and keep a key per action |
| Leftover cents rotate between people | A split isn't the same every time, though it's always exact |
| Presence by Firestore heartbeat, not Realtime Database | "Away" shows up to 60 s late |
| Eating-in answers as a map on the meal | One more rule to restrict each person to their own key |
| Zoneless Angular with signals | Every state change must go through a signal |
| Hosting serves the Firebase config (`/__/firebase/init.json`) | One extra request before the app starts |
| Emulators with a `demo-` project for all dev and tests | Java needed locally; emulator ≠ production in small ways |

## Quality: how it's tested

| Layer | What | Count |
| --- | --- | --- |
| Web unit tests | Sharing labels, fridge view, activity times, config loading (Vitest via `ng test`) | 28 |
| Functions on the emulator | Every callable against a real Firestore emulator, including races (two checkouts at once) | 103 |
| Security rules | Every rule, allowed and denied cases (`@firebase/rules-unit-testing`) | 29 |
| End-to-end | Playwright, roommates in separate browsers against the full emulator suite | 5 |

Some of the tests worth calling out:
- **Money maths:** thousands of random bills are split, and each must add up to the exact
  total. Another test replays the ledger and checks it matches the cached balances.
- **Races:** two "Split the bill" presses at once charge once. Two "I'm at the shop" presses
  at once give one shopper.
- **Splitwise scenario (e2e):** 3 roommates and two shops with a personal item, a two-person
  item and an odd-cent total, an undo, a blocked leave, and everyone settling to zero. A second
  test covers rent split equally, takeout split by exact amounts (with a mismatch message), a
  refused overpayment and a partial payment.

CI runs lint, typecheck, unit tests and build, then the functions and rules tests on the
emulators, then the end-to-end tests. All three jobs must pass on every pull request.

## Run it locally
Needs Node 22+ and Java 21+. No Google account is needed: everything runs on the Firebase emulators.

```bash
npm run setup
npm run dev        # app on http://localhost:4200, emulator UI on http://localhost:4000
```
Open two different browsers (or one normal and one private window), sign up as two people,
and share the invite code to see live sync.

```bash
npm test           # web unit tests + Cloud Functions + security rules (on the emulators)
npm run e2e        # roommates in separate browsers: list, plan, shop run, split, expenses, settle, fridge
npm run lint && npm run typecheck && npm run build
```

Screenshots and the demo clip are made from the real app on the emulators:
`npm run screenshots` and `npm run demo` (with `npm start --prefix web` running; the demo needs ffmpeg).

## Deploy
One command, `npm run deploy`, builds everything and deploys the Firestore rules and
indexes, the Cloud Functions and Hosting. It needs a Firebase project on the Blaze plan
(Cloud Functions require it; a small household stays inside the free usage). No keys are
committed: the app reads its config from Firebase Hosting at start-up. See the beginner-friendly
guide in [docs/DEPLOY.md](docs/DEPLOY.md), which uses Google Cloud Shell so nothing needs installing.

## Project layout
```
web/                      Angular app
  src/app/core/           services: auth, Firebase, household context, money, meals, fridge
  src/app/pages/          sign-in, welcome, and the household pages (today, list, shop, plan, fridge, money, house)
  src/app/ui/             shared pieces: avatar, icons, invite card, expense sheet, toasts
functions/                Cloud Functions (Node 22, TypeScript, ESM)
  src/households.ts       create, join, leave
  src/runs.ts             the shop-run lock
  src/money.ts            checkout, expenses, settlements, undo, currency
  src/meals.ts            meal to list
  src/shared/             pure logic shared with the web app (money, fridge, rota, categories)
  src/lib/                invite codes, activity feed, caller identity
firestore.rules           who can read and write what
tests/rules/              security rules tests
e2e/                      Playwright tests (roommates, money)
scripts/                  screenshot and demo-clip recorders
docs/                     spec, plan, architecture, decisions, design, deploy guide
```

## Documentation
| Doc | What's in it |
| --- | --- |
| [docs/SPEC.md](docs/SPEC.md) | The product spec: users, features, data model, every Cloud Function |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the parts fit, each main flow step by step, the security model, live sync |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Every trade-off we made, the alternatives and what each cost |
| [docs/JOURNEY.md](docs/JOURNEY.md) | How the project grew from a list app to this, and what we learned |
| [docs/DESIGN-v2.md](docs/DESIGN-v2.md) | The v2 concept and look, chosen by a four-agent panel |
| [docs/PLAN.md](docs/PLAN.md) | The step-by-step build plan, one pull request per step |
| [docs/DEPLOY.md](docs/DEPLOY.md) | Deploying to your own Firebase project |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Branches, Conventional Commits, how to open a pull request |

## What's next
- Push notifications ("Ben is at the shop: need anything?")
- Recurring expenses (rent every month) and split by percentage or shares
- Receipt photo on a bill
- Dark mode, and a monthly "House Wrapped" recap

## License
MIT
