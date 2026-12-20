// Local development: talks to the Firebase Emulator Suite (npm run dev).
// The "demo-" project id means nothing here can reach a real Google Cloud project.
export const environment = {
  production: false,
  useEmulators: true,
  firebase: {
    apiKey: 'demo-api-key',
    authDomain: 'demo-pantryplan.firebaseapp.com',
    projectId: 'demo-pantryplan',
    appId: 'demo-app-id',
  } as null | { apiKey: string; authDomain: string; projectId: string; appId?: string },
};
