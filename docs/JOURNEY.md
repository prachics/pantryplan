# How PantryPlan was built

The story of the project: where it started, what changed and why, and what each step taught
us. The technical choices are in [DECISIONS.md](DECISIONS.md).

## How we worked
Every change followed the same loop:
1. **Spec first.** [SPEC.md](SPEC.md) says who it's for, what it does and what's out of
   scope, before any code.
2. **Plan as a checklist.** [PLAN.md](PLAN.md) breaks the work into small steps.
3. **One step, one branch, one pull request.** Each PR is stacked on the previous one, so
   every diff is small enough to read.
4. **Green before done.** Tests, lint, typecheck and build pass locally, then CI runs them again.
5. **Conventional Commits** (`feat:`, `fix:`, `test:`, `docs:`) so the history reads as a changelog.

The project was built with an AI coding agent (Claude) doing the implementation, against a
`CLAUDE.md` that sets the rules: always run the tests, ask before adding a dependency or
changing the data model, never disable a test or commit keys.

## v1: a shared list and a meal plan (PRs #1–#5)
**The problem we started with:** roommates double-buy, forget things, and plan dinners in a
group chat that scrolls away.

**What we built:**
- Sign-in (email/password and Google).
- Households with a 6-letter invite code. Codes use an alphabet without look-alike
  characters (no O/0 or I/1), and clients can never read the code collection.
- A live grocery list, grouped by category, with who added what.
- A weekly meal plan whose ingredients go to the list in one tap, skipping duplicates.
- A two-browser end-to-end test proving live sync, and CI.

**What we learned:** a list app alone is a crowded market (AnyList, OurGroceries, Bring!,
Google Keep). It worked, but it wasn't something anyone would switch to.

## v2: one live loop (PRs #6–#11)
We asked for something genuinely different and ran a panel of four AI agents, each with a
role: one researched rival apps, one did product, one design, one engineering. They argued
it out, and the panel's write-up is linked from [DESIGN-v2.md](DESIGN-v2.md).

**The insight they landed on:** flats already use two apps, a list and Splitwise, and
retype the receipt from one into the other. Nobody joins *what was bought* to *who paid*.

**What we built, one step per PR:**
- **#6 Redesign.** The "kitchen-table receipt" look, 5 tabs, roommate colours, live presence
  and the Today page.
- **#7 House, Mine or For-specific items**, with field-level rules so only the adder decides
  who an item is for.
- **#8 Shop run.** A one-at-a-time lock in a transaction, a live "at the shop" banner, and
  last-minute items flagged on the shopper's phone.
- **#9 Checkout.** Split to the cent, an append-only ledger, balances, settle-up in the
  fewest payments, and undo.
- **#10 Fridge.** Fed by checkout, with shelf lives and "use it up" meal suggestions.
- **#11 Eating in?** RSVPs, a fair cook rota, the live feed, the README and a demo clip.

**Bugs worth remembering from this phase:**
- Personal items couldn't be cleared after ticking, because the delete rule was too strict.
  Fixed by allowing deletion once an item is checked.
- An autofocus `setTimeout` at checkout stole focus while the shopper was typing. Fixed with
  Angular's `afterNextRender`.
- Two end-to-end tests reused the same sign-up emails and collided. Each test now uses its own names.

## Going live (PR #12)
- The production build loads its Firebase config from Hosting (`/__/firebase/init.json`),
  so no project details are committed. A single `npm run deploy` deploys rules, functions
  and Hosting.
- A beginner deploy guide uses Google Cloud Shell, so nothing needs installing and no key file
  is ever created.
- The Firebase project went on the Blaze plan (required for Cloud Functions), with Firestore
  in `nam5` and functions in `us-central1`.

**The first real user found a real problem:** after creating a household, the invite code was
only on the House tab, and the Today page didn't show it. Now Today shows a big invite card
until a roommate joins.

## Testing it against Splitwise (PR #12)
We wrote a three-roommate end-to-end scenario to check the money the way a Splitwise user would:
- Ben buys $100 of groceries, including his own $10 shampoo and $30 of wine for the other two.
  The app split it $30 / $35 / $35, which is correct.
- A $10 bread run splits $3.34 / $3.33 / $3.33. Balances always sum to zero.
- Settle-up suggests 2 payments, both to Ben. Undo restores balances exactly. Leaving while
  in debt is blocked. After paying, everyone is square.

It also found a small bug: the money history could flash "No bills yet" while loading, because
an empty first answer from the local cache was treated as final. Now it waits for the server.

**The honest verdict:** great for groceries, but rent, bills and takeout had nowhere to go.
That was the biggest gap next to Splitwise.

## Splitwise-style expenses (PR #13)
- **Add expense:** title, amount, who paid, and an equal split (tick people) or exact amounts.
  If the amounts don't add up, the sheet says by how much (for example "$5 less than the total").
- **Partial payments:** a "Part" button in settle-up, refusing more than what's owed.
- It uses the same ledger, the same balances and the same undo. The idempotency key is per
  open sheet, so a double tap adds it once.

## Where it stands
- 28 web unit tests, 103 function tests on the emulator, 29 security-rule tests and 5
  end-to-end tests, all green in CI on every pull request.
- Live at https://pantryplan-5f78d.web.app.

## What we'd do next
- Push notifications ("Ben is at the shop: need anything?")
- Recurring expenses, and splits by percentage or shares
- Receipt photos
- Deploy from CI on merge, using Workload Identity Federation instead of a key file
- Dark mode and a monthly "House Wrapped" recap
