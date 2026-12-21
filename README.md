# PantryPlan

**Your flat’s groceries, meals and money in one live loop.**
Plan dinners and who’s eating in. The list fills itself. One roommate goes shopping while the
others watch live and add last-minute things. At the till they type the total, and the bill is
split to the paisa between the people each item was for. The food lands in a shared fridge
that tells you what to eat first.

[![Two phones: one roommate shops while the other adds lemons, then the bill is split and paid back (23 s)](docs/demo/poster.webp)](docs/demo/pantryplan-demo.mp4)

*Click to watch the 23-second demo: two phones, one shop run, split and settled.*

<p>
  <img src="docs/screenshots/shop-phone.png" alt="Shop mode on a phone, with a last-minute item flagged" width="250" />
  <img src="docs/screenshots/checkout-phone.png" alt="Splitting the bill at checkout" width="250" />
  <img src="docs/screenshots/list-phone.png" alt="The shared list on a phone" width="250" />
</p>

## The loop
1. **Plan** the week’s meals. Say if you’re eating in; the app suggests whose turn it is to cook
   (whoever cooked least in the last four weeks).
2. **List.** A meal’s ingredients go to the list in one tap. Every item is for the **House**,
   **Mine**, or named roommates.
3. **Shop run.** “I’m at the shop” tells everyone (a live banner and a cart on your avatar).
   Anything they add while you’re out shows up on your phone as “Just added”.
4. **Checkout.** Type the receipt total, optionally price the personal things, and a Cloud
   Function splits it into a running balance. Rent, bills and takeout go in with Add expense
   (split equally or by exact amounts). Settle up in the fewest payments, in full or in part.
5. **Fridge.** Bought food arrives with a rough shelf life. “Use it up” suggests meals you’ve
   cooked before that use what’s about to go off, and a monthly score shows eaten vs binned.

Plus: live presence (“here now”), a live feed of what happened, offline ticking in the shop,
and every list change on every device in about a second.

![Today on a laptop: tonight’s dinner, the live feed, the fridge and money](docs/screenshots/today-desktop.png)

| | |
| --- | --- |
| ![House money: balances, settle up and history](docs/screenshots/money-desktop.png) | ![The fridge, sorted by what to eat first](docs/screenshots/fridge-desktop.png) |

## Why it’s different
Most flats use a list app and a separate bill splitter. PantryPlan joins *what was bought* to
*who paid*, so the split comes from the receipt itself, and it keeps going after the shop with
the fridge. The look is a kitchen-table receipt: perforated edges, dotted leaders, a highlighter
stroke when you tick something off, and one colour per roommate. The design and the four-agent
panel that chose it are in [docs/DESIGN-v2.md](docs/DESIGN-v2.md).

## How it’s built

```
 Angular 22 app ──── reads & simple writes (live onSnapshot) ────▶ Cloud Firestore
 (signals, zoneless,                                                  ▲   ▲
  Tailwind 4)    ──── trusted writes (callable functions) ─▶ Cloud Functions (Node 22, GCP)
       │                                                               │
       └────────────── sign in ──────────────▶ Firebase Auth ◀─────────┘ verifies caller
```

| Part | Tech | Where |
| --- | --- | --- |
| Front end | Angular 22, TypeScript (strict), Tailwind CSS 4 | `web/` |
| Back end | Node.js 22 Cloud Functions (2nd gen) on GCP | `functions/` |
| Data | Cloud Firestore with security rules | `firestore.rules` |
| Identity | Firebase Auth (email/password, Google) | |
| Tests | Vitest, Firebase rules unit testing, Playwright, all on the Firebase emulators | `functions/src`, `tests/rules`, `e2e/` |

**What runs where.** List items, meals, eating-in answers, presence and fridge status are
written straight from the browser, which is what makes them instant and offline-friendly; the
security rules check every field (you can only tick in your own name, only the adder decides
who an item is for, you can only answer for yourself). Everything that needs trust runs in
Cloud Functions inside Firestore transactions:

- **Households and invite codes.** Clients can’t create households or read codes at all.
- **One shop run at a time.** `startRun` takes a lock on the household in a transaction, so two
  people pressing “I’m at the shop” at once can’t both win.
- **Money.** Only computed in functions, in whole cents. The ledger is append-only (mistakes
  get an opposite entry, never an edit) and a bill’s id is its run id, so a double tap at
  checkout charges once. A test replays the ledger and checks it matches the cached balances;
  another splits 2,000 random bills and checks each adds up exactly.
- **The live feed** is written in the same transaction as the change it describes.

## Run it locally
Needs Node 22+ and Java 21+. No Google account: everything runs on the Firebase emulators.

```bash
npm run setup
npm run dev        # app on http://localhost:4200, emulator UI on http://localhost:4000
```
Open two different browsers (or one normal and one private window), sign up as two
people, and share the invite code to see live sync.

## Tests
```bash
npm test           # web unit tests + Cloud Functions + security rules (on the emulators)
npm run e2e        # roommates in separate browsers: list, plan, shop run, split, expenses, settle, fridge
npm run lint && npm run typecheck && npm run build
```

Screenshots and the demo clip are made from the real app on the emulators:
`npm run screenshots` and `npm run demo` (with `npm start --prefix web` running; the demo needs ffmpeg).

## Deploy
See [docs/DEPLOY.md](docs/DEPLOY.md). Product spec: [docs/SPEC.md](docs/SPEC.md).
Build plan: [docs/PLAN.md](docs/PLAN.md).

## License
MIT
