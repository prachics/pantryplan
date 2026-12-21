import { FirebaseError } from 'firebase/app';
import { friendlyError } from './errors';

describe('friendlyError', () => {
  it('rewrites Firebase Auth codes as plain sentences', () => {
    expect(friendlyError(new FirebaseError('auth/invalid-credential', 'x'))).toBe(
      'That email and password don’t match. Check them, or create an account.',
    );
  });

  it('passes through the messages our Cloud Functions write', () => {
    const e = new FirebaseError('functions/not-found', "That invite code doesn't match a household. Check it with your roommate.");
    expect(friendlyError(e)).toBe("That invite code doesn't match a household. Check it with your roommate.");
  });

  it('hides internal errors behind a generic message', () => {
    expect(friendlyError(new FirebaseError('functions/internal', 'stack trace…'))).toBe('Something went wrong. Please try again.');
    expect(friendlyError(new Error('boom'))).toBe('Something went wrong. Please try again.');
  });
});

describe('friendlyError status codes', () => {
  it('drops the HTTP status the SDK appends', () => {
    expect(friendlyError(new FirebaseError('functions/not-found', 'No such code. [404]'))).toBe('No such code.');
  });
});
