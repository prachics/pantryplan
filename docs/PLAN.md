# PantryPlan build plan

One step per branch and pull request. Each step ends with its tests, lint and build green.

## v1
- [x] 1. Repo basics: spec, plan, CLAUDE.md, CONTRIBUTING, MIT license, issue and PR templates
- [x] 2. Firebase setup: firebase.json, emulators (demo project), Firestore rules and 14 rules tests
- [x] 3. Cloud Functions: create, join and leave household, add a meal to the list, with tests on the emulators
- [x] 4. Angular app: sign-in, households and invites, live grocery list, weekly meal plan, mobile layout
- [x] 5. Proof and polish: two-roommate end-to-end test, CI, screenshots, README, deploy guide

## Next
- [ ] 6. Deploy to a real Firebase project (needs the Blaze plan) and add the live link to the README
- [ ] 7. Edit an item's name or quantity in place
- [ ] 8. PWA: install to home screen, app icon, offline start
