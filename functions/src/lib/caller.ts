import { HttpsError } from 'firebase-functions/v2/https';

export interface Caller {
  uid: string;
  name: string;
}

interface AuthLike {
  uid: string;
  token: { name?: unknown; email?: unknown };
}

/** Who is calling, with a display name we can show to roommates. */
export function callerFrom(auth: AuthLike | undefined): Caller {
  if (!auth) {
    throw new HttpsError('unauthenticated', 'Sign in first, then try again.');
  }
  const { name, email } = auth.token;
  let display = typeof name === 'string' && name.trim() ? name.trim() : '';
  if (!display && typeof email === 'string') display = email.split('@')[0] ?? '';
  return { uid: auth.uid, name: (display || 'Roommate').slice(0, 60) };
}
