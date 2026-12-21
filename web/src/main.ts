import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { loadFirebaseConfig } from './app/core/firebase-config';

loadFirebaseConfig()
  .then(() => bootstrapApplication(App, appConfig))
  .catch((err) => {
    console.error(err);
    document.body.textContent = 'PantryPlan could not start. Please refresh the page.';
  });
