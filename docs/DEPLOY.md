# Deploying PantryPlan

Local development needs nothing but the emulators. To put the app online you need a Firebase
project on the **Blaze** plan (Cloud Functions need it). Blaze asks for a card, but a small
household stays inside the monthly no-cost usage, so the bill should be ₹0. Set a budget alert
anyway (step 1.5).

The app reads its Firebase settings from Firebase Hosting when it starts
(`/__/firebase/init.json`), so there are no keys to copy into the code. The project id lives in
`.firebaserc` under the alias `prod`.

## 1. In the Firebase console (once, about 5 minutes)
1. Create the project (ours is `pantryplan-5f78d`).
2. **Build → Authentication → Get started**, then turn on **Email/Password**.
   (Optional: **Google** too.)
3. **Build → Firestore Database → Create database.** Pick a location near you
   (in the US, `nam5`; in India, `asia-south1`), and **production mode**. Our rules replace
   the defaults. Cloud Functions run in `us-central1` (set in functions/src/index.ts), which
   suits `nam5`.
4. **Project settings (gear) → General → Your apps → the `</>` (Web) button.** Give it a
   nickname like "PantryPlan web", tick **Also set up Firebase Hosting**, and click
   **Register app**. You can skip the code it shows.
5. **Upgrade to Blaze** (bottom-left "Spark" badge, or Usage and billing). Then in
   Google Cloud **Billing → Budgets & alerts**, create a budget of $1 (or ₹100) with emails
   at 50%, 90% and 100%.

## 2. Deploy from Google Cloud Shell (nothing to install)
Cloud Shell is a free terminal in your browser, already signed in to your Google account.
1. Open <https://shell.cloud.google.com> with the same Google account.
2. Paste these lines and press Enter:
   ```bash
   git clone https://github.com/prachics/pantryplan.git && cd pantryplan
   npm run setup
   npx firebase login --no-localhost
   ```
   The last command prints a link: open it, sign in, copy the code back into Cloud Shell.
3. Then:
   ```bash
   npm run deploy
   ```
   The first deploy takes 5 to 10 minutes while Google turns on Cloud Build, Artifact Registry
   and Cloud Run for you. It ends with **Hosting URL: https://pantryplan-5f78d.web.app**.

To deploy again later: `cd pantryplan && git pull && npm run deploy`.

Each household's currency starts as ₹ (INR). Change it on the Money page (USD, EUR, GBP)
before the first bill.

## Checks after deploying
- Open the Hosting URL, sign up, create a household.
- Open it on your phone in another account, join with the invite code.
- Add an item on one device and watch it appear on the other. Do a shop run and split a bill.
- Firebase console → Functions → Logs should show no errors.

## If something goes wrong
- **"Cloud Functions requires the Blaze plan"**: step 1.5 isn't done yet.
- **"Could not load the Firebase config"** on the site: the web app in step 1.4 is missing.
  Register it, then `npm run deploy` again.
- **Sign-up says the operation isn't allowed**: Email/Password isn't turned on (step 1.2).
- **Permission or API errors on the first deploy**: wait two minutes and run `npm run deploy`
  again; Google sometimes needs a moment after enabling a service.
