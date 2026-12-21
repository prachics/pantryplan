# PantryPlan build plan

One step per branch and pull request. Each step ends with its tests, lint and build green.

## v1
- [x] 1. Repo basics: spec, plan, CLAUDE.md, CONTRIBUTING, MIT license, issue and PR templates
- [x] 2. Firebase setup: firebase.json, emulators (demo project), Firestore rules and 14 rules tests
- [x] 3. Cloud Functions: create, join and leave household, add a meal to the list, with tests on the emulators
- [x] 4. Angular app: sign-in, households and invites, live grocery list, weekly meal plan, mobile layout
- [x] 5. Proof and polish: two-roommate end-to-end test, CI, screenshots, README, deploy guide

## v2: groceries, meals and money in one live loop
Design and the panel that chose it: docs/DESIGN-v2.md
- [x] 6. Redesign: 5 tabs with a centre Shop button, receipt look, roommate colours, live presence, Today page, shop mode
- [x] 7. House, Mine or For-specific items, with field-level rules
- [x] 8. Shop Run: one run at a time (transaction lock), live "at the shop" banner, last-minute adds
- [x] 9. Checkout: split to the cent, append-only ledger, balances, settle-up, reversals
- [x] 10. Fridge fed by checkout, expiry, "use it up"
- [x] 11. Eating in? RSVP, fair cook rota, activity feed, README and demo clip
- [x] 12. Deploy: production config from Hosting, `npm run deploy`, Cloud Shell guide
- [x] 13. Splitwise-style expenses: rent, bills and takeout (equal or exact split), partial payments

## Later
- [ ] Web push notifications, dark mode, monthly "House Wrapped" recap
