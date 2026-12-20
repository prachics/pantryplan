# Deploying PantryPlan

Local development needs nothing but the emulators. To put the app online you need a
Firebase project. Cloud Functions require the **Blaze (pay as you go)** plan; a small
household stays inside the free tier, and you can set a budget alert to be sure.

## 1. Create the Firebase project
1. Go to the [Firebase console](https://console.firebase.google.com) and click **Add project**.
2. **Build → Authentication → Get started.** Turn on **Email/Password** and **Google**.
3. **Build → Firestore Database → Create database.** Pick a region near your users
   (production mode; our rules replace the defaults on deploy).
4. **Project settings → General → Your apps → Web app (</>).** Register an app and copy
   its config into `web/src/environments/environment.prod.ts`. These values are safe to commit.
5. Upgrade to **Blaze** (Usage and billing) and add a budget alert, e.g. $5/month.

## 2. Point the CLI at it
```bash
npx firebase login
npx firebase use --add        # choose your project, alias it "prod"
```

## 3. Deploy
```bash
npm run build                 # builds functions and the Angular app
npx firebase deploy --project prod --only firestore:rules,functions,hosting
```
The first functions deploy can take a few minutes while Google enables Cloud Build and
Artifact Registry.

## 4. Allow your domain for Google sign-in
Authentication → Settings → **Authorized domains**: `<project>.web.app` is there already.
Add your custom domain if you connect one in Hosting.

## Checks after deploying
- Sign up, create a household, open the app on your phone, join with the code.
- Add an item on one device and watch it appear on the other.
- Firebase console → Functions → Logs should show no errors.
