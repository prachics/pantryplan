# PantryPlan v2 design

**Tagline:** your flat's groceries, meals and money in one live loop.

Chosen by a four-agent panel (rivals check, product, design, engineering); the full write-up,
including where the agents disagreed, is in the
[design doc](https://claude.ai/artifact/A2go2aCvbLiRmyNdoYdJES).

## The loop
1. **Plan** dinners, with who's eating in and whose turn it is to cook
2. **List** fills from the plan; each item is House, Mine or For specific people
3. **Shop Run**: one roommate shops live, the others watch progress and add last-minute items
4. **Checkout**: the shopper types the total and a Cloud Function splits it to the cent into a running balance
5. **Fridge**: bought food lands there with a shelf life; "use it up" suggests meals, back to 1

## Why this and not another list app
People pair a list app (AnyList, OurGroceries) with Splitwise, and Splitwise's free tier now caps
entries per day. No rival joins *what was bought* to *who paid*, or tracks a shared fridge.

## Look: the kitchen-table receipt
Receipt-tape cards with perforated edges and dotted leaders, a saffron highlighter stroke on tick,
a fixed colour per roommate, a "doorstep" strip of who's home, 5 tabs on phones with a raised Shop
button, a left rail on desktop.

## Engineering rules
- Money is only computed in Cloud Functions, in integer cents, inside one transaction.
- The ledger is append-only (mistakes are reversed, never edited); balances are a cache that a
  test rebuilds from the ledger.
- Checkout is idempotent: the ledger entry's id is the run id.
- Presence uses Firestore heartbeats: see decisions/presence.md.
- Eating-in answers are a map on the meal (`rsvps.{uid}`) rather than a subcollection, so the
  week view needs one listener; the rules let you change only your own key.
- The live feed is written by the functions in the same transaction as each change.
