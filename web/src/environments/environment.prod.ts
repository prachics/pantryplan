// Production. The Firebase web config is fetched from Firebase Hosting at start-up
// (/__/firebase/init.json), so the app needs no per-project values in the code: deploy it to
// any Firebase project and it talks to that project. See docs/DEPLOY.md.
export const environment = {
  production: true,
  useEmulators: false,
  firebase: null as null | { apiKey: string; authDomain: string; projectId: string; appId?: string },
};
