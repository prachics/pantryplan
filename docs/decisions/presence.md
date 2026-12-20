# Decision: presence on Firestore heartbeats, not the Realtime Database

**Date:** 2026-12-20 · **Status:** accepted

## Context
The app shows who is "here now" (has PantryPlan open) and who is at the shop. The textbook
Firebase answer is the Realtime Database with `onDisconnect()`, which flips a flag the moment a
connection drops.

## Decision
Each open tab writes `households/{hid}/presence/{uid}` = `{ view, lastSeen: serverTimestamp() }`
every 25 seconds while the page is visible, and again on `visibilitychange`. It deletes the doc
on `pagehide` (best effort). Readers treat a `lastSeen` older than 60 seconds as away, using a
`now` signal that ticks every 10 seconds (the app is zoneless, so nothing else would re-render).

"At the shop" does not come from presence at all: it comes from the durable shop-run document.
Ephemeral state (open tabs) and durable state (who is shopping) stay separate.

## Why
- One database, one rules language and one emulator instead of two. Households have at most 12
  people, so a heartbeat costs at most ~2 writes a minute per open tab.
- The rules test that a user can only write their own heartbeat and that `lastSeen` must equal
  `request.time`, so nobody can fake being home.
- The trade-off: "away" shows up to 60 seconds late after a phone loses signal. For a household
  that is fine; for a chat app it would not be.

## Revisit if
We add typing indicators or anything that needs sub-second presence.
