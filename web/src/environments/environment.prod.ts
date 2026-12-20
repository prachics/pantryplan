// Production: your real Firebase project. These values are not secrets (they ship to
// every browser); security comes from Auth and firestore.rules. See docs/DEPLOY.md.
export const environment = {
  production: true,
  useEmulators: false,
  firebase: {
    apiKey: 'REPLACE_WITH_YOUR_API_KEY',
    authDomain: 'REPLACE_WITH_YOUR_PROJECT.firebaseapp.com',
    projectId: 'REPLACE_WITH_YOUR_PROJECT',
    appId: 'REPLACE_WITH_YOUR_APP_ID',
  },
};
