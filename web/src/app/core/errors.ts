import { FirebaseError } from 'firebase/app';

const AUTH_MESSAGES: Record<string, string> = {
  'auth/invalid-credential': 'That email and password don’t match. Check them, or create an account.',
  'auth/invalid-email': 'That doesn’t look like an email address.',
  'auth/email-already-in-use': 'There’s already an account with that email. Sign in instead.',
  'auth/weak-password': 'Use a password of at least 6 characters.',
  'auth/too-many-requests': 'Too many tries. Wait a minute, then try again.',
  'auth/popup-closed-by-user': 'The Google window was closed before you finished signing in.',
  'auth/network-request-failed': 'No connection. Check your internet and try again.',
};

/** Turn any error into one plain sentence that tells the person what to do. */
export function friendlyError(error: unknown): string {
  if (error instanceof FirebaseError) {
    if (AUTH_MESSAGES[error.code]) return AUTH_MESSAGES[error.code];
    // Cloud Functions errors (functions/...) already carry a message written for people.
    if (error.code.startsWith('functions/') && error.message && error.code !== 'functions/internal') {
      // The SDK can append a status like " [404]"; people don't need it.
      return error.message.replace(/\s*\[\d{3}\]$/, '');
    }
    if (error.code === 'permission-denied' || error.code === 'functions/permission-denied') {
      return 'You don’t have access to that. Are you still in this household?';
    }
    if (error.code === 'unavailable' || error.code === 'functions/unavailable') {
      return 'Can’t reach the server. Check your connection and try again.';
    }
  }
  // Unexpected: keep the details in the console for whoever is debugging.
  console.error(error);
  return 'Something went wrong. Please try again.';
}
