# PantryPlan

A shared grocery list and weekly meal planner for roommates. Angular front end,
Node.js Cloud Functions, Firebase Auth and Firestore. Spec: docs/SPEC.md. Plan: docs/PLAN.md.

## Layout
- web/: the Angular app (standalone components, signals, zoneless, Tailwind 4)
- functions/: Cloud Functions (Node 22, TypeScript); logic in src/lib, handlers in src/households.ts etc.
- firestore.rules: who can read and write what; tests in tests/rules/
- e2e/: Playwright tests that run the real app against the emulators

## Commands (from the repo root)
- Install everything: npm run setup
- Run the app locally: npm run dev (emulators + Angular dev server on http://localhost:4200)
- All tests: npm test (web unit tests, then functions and rules tests inside the emulators)
- One functions test: npm run test:functions -- households
- Lint: npm run lint
- Typecheck: npm run typecheck
- Build: npm run build
- End-to-end: npm run e2e

## Things that will bite you
- Clients can never write households/{hid} or inviteCodes: those go through Cloud Functions.
  If a UI action "does nothing", check the rules and the function, not just the component.
- The emulators use the project id demo-pantryplan. A demo- id never touches real Google Cloud.
- The app is zoneless: update state through signals, or the view will not refresh.
- Firestore listeners must be unsubscribed (DestroyRef) or you leak reads and get ghost updates.
- Dates in meals are plain "YYYY-MM-DD" strings in local time, not Timestamps, so a week
  query is a simple string range.

## Conventions
- Conventional Commits (see CONTRIBUTING.md); one PLAN.md step per branch and pull request
- Error messages are plain English and say what to do next
- Every function and every rule has a test

## Boundaries
- Always: run tests, lint and build before saying a step is done
- Ask first: adding a dependency, changing the data model in docs/SPEC.md
- Never: commit real Firebase keys for a private project or any .env file, disable tests
  to make them pass, push straight to main
