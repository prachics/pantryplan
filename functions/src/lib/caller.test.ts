import { callerFrom } from './caller.js';

describe('callerFrom', () => {
  it('refuses calls with no signed-in user', () => {
    expect(() => callerFrom(undefined)).toThrow('Sign in first, then try again.');
  });

  it('uses the display name, then the email, then a fallback', () => {
    expect(callerFrom({ uid: 'a', token: { name: 'Asha', email: 'asha@x.com' } }).name).toBe('Asha');
    expect(callerFrom({ uid: 'a', token: { email: 'ben@x.com' } }).name).toBe('ben');
    expect(callerFrom({ uid: 'a', token: {} }).name).toBe('Roommate');
  });
});
