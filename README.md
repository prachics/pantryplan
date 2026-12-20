# PantryPlan

**One grocery list and one weekly meal plan for everyone you live with.**
Add oat milk on your laptop and it’s on your roommate’s phone before they reach the shop.
Plan dinners for the week, then send a meal’s ingredients to the list in one tap.

![The shared grocery list on a laptop](docs/screenshots/list-desktop.png)

<p>
  <img src="docs/screenshots/list-phone.png" alt="The list on a phone" width="260" />
  <img src="docs/screenshots/meals-phone.png" alt="The meal plan on a phone" width="260" />
</p>

## What it does
- **Live sync.** Every change shows up on every device in about a second, no refresh.
- **Households with invite codes.** Start one, share a 6-letter code, roommates join.
- **A list that sorts itself.** Items are filed by shelf (fruit & veg, dairy, pantry…), show
  who added them, and move to “In the basket” when someone ticks them off.
- **Weekly meal plan.** Breakfast, lunch and dinner for 7 days, with who’s cooking.
  “Add ingredients to list” skips anything already on it.
- **Works in the shop.** Firestore’s offline cache keeps the list on the phone; ticks made
  with no signal sync when it comes back.

![The weekly meal plan](docs/screenshots/meals.png)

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

**Why some writes go through functions:** clients can't create households or read invite
codes at all (the rules forbid it), so nobody can add themselves to someone else’s home.
Joining runs in a Firestore transaction on the server. List items and meals are written
straight from the browser, which is what makes them instant and offline-friendly, and the
rules check every field (who added it, valid category, length limits).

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
npm run e2e        # two roommates in two browsers, end to end
npm run lint && npm run typecheck && npm run build
```

## Deploy
See [docs/DEPLOY.md](docs/DEPLOY.md). Product spec: [docs/SPEC.md](docs/SPEC.md).
Build plan: [docs/PLAN.md](docs/PLAN.md).

## License
MIT
