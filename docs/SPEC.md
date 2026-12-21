# PantryPlan spec

## The problem
Roommates share a fridge but not a shopping list. Someone buys milk twice, nobody buys
rice, and the "what's for dinner" plan lives in a group chat that scrolls away.

## Who it is for
2 to 6 people who share a home and shop for some things together. They use phones
in the shop and laptops at home.

## What it does (v1)
1. **Sign in** with email and password or Google (Firebase Auth).
2. **Households.** A user creates a household ("Flat 4B") and gets a 6-letter invite
   code. Roommates join with the code. A user can be in more than one household and
   switch between them. Anyone can leave; the last one out deletes the household.
3. **Shared grocery list.** Add an item with an optional quantity and a category
   (produce, dairy, meat, bakery, pantry, frozen, household, other). Tick it off in
   the shop, untick it, delete it, or clear all ticked items at once. Items are grouped
   by category and show who added them. Changes appear on every device within a
   second, without a refresh.
4. **Weekly meal plan.** A 7-day grid with breakfast, lunch and dinner. Add a meal with
   a title, an optional cook and a list of ingredients. One tap sends the meal's
   ingredients to the grocery list; an ingredient that is already on the list (not
   ticked) is not added twice.
5. **Works on a phone.** Mobile-first layout, big tap targets, and the list still loads
   in a shop with bad signal (Firestore offline cache).

## Out of scope for v1
Prices and budgets, recipe import, push notifications, barcode scanning, native apps.

## Architecture
- **Front end:** Angular 22 (standalone components, signals, zoneless), TypeScript strict,
  Tailwind CSS 4. Talks to Firestore directly for reads and simple writes, so updates are
  live through `onSnapshot` listeners.
- **Back end:** Node.js 22 Cloud Functions (2nd gen, on GCP) for the writes that need
  trust: creating and joining households (invite codes are secret), leaving, and
  turning a meal into list items.
- **Data:** Cloud Firestore. Firebase Auth for identity. Security rules decide who can
  read and write each document; the rules have their own tests.
- **Local dev:** the Firebase Emulator Suite with a `demo-` project, so the whole app
  runs with no Google Cloud account.

## Data model (Firestore)
| Path | Fields | Who writes |
| --- | --- | --- |
| `households/{hid}` | name, ownerId, memberIds[], members{uid: {name}}, inviteCode, createdAt | Functions only |
| `households/{hid}/items/{itemId}` | name, quantity, category, checked, addedBy, addedByName, createdAt, checkedBy, mealId? | Members |
| `households/{hid}/meals/{mealId}` | date (YYYY-MM-DD), slot, title, cookId?, ingredients[{name, quantity}], createdBy, createdAt | Members |
| `inviteCodes/{code}` | householdId | Functions only (clients can't read it) |

## Cloud Functions (callable)
| Name | Input | Does |
| --- | --- | --- |
| `createHousehold` | `{ name }` | Makes the household and a unique invite code, adds the caller |
| `joinHousehold` | `{ code }` | Finds the household by code, adds the caller |
| `leaveHousehold` | `{ householdId }` | Removes the caller; deletes the household when empty |
| `addMealToList` | `{ householdId, mealId }` | Adds the meal's ingredients to the list, skipping ones already there |

## Quality bar
- Every function and every security rule has a test that runs against the emulators.
- An end-to-end test signs in two roommates in two browsers and checks that an item one
  adds shows up for the other.
- Lint, typecheck, unit tests and build run in CI on every pull request.
