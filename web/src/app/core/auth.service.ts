import { computed, inject, Injectable, signal } from '@angular/core';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { FirebaseService } from './firebase';

export interface AppUser {
  uid: string;
  name: string;
  email: string;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly firebase = inject(FirebaseService);

  /** undefined while Firebase is still checking for a saved session. */
  private readonly userState = signal<AppUser | null | undefined>(undefined);
  readonly user = this.userState.asReadonly();
  readonly ready = computed(() => this.userState() !== undefined);
  private readonly firstCheck: Promise<void>;

  constructor() {
    this.firstCheck = new Promise((resolve) => {
      onAuthStateChanged(this.firebase.auth, (user) => {
        this.userState.set(user ? toAppUser(user) : null);
        resolve();
      });
    });
  }

  /** Resolves once we know whether someone is signed in (used by route guards). */
  async whenReady(): Promise<AppUser | null> {
    await this.firstCheck;
    return this.userState() ?? null;
  }

  async signIn(email: string, password: string): Promise<void> {
    await signInWithEmailAndPassword(this.firebase.auth, email.trim(), password);
  }

  async signUp(name: string, email: string, password: string): Promise<void> {
    const { user } = await createUserWithEmailAndPassword(this.firebase.auth, email.trim(), password);
    await updateProfile(user, { displayName: name.trim() });
    // The ID token was minted before the name was set; refresh it so Cloud Functions see the name.
    await user.getIdToken(true);
    this.userState.set(toAppUser(user));
  }

  async signInWithGoogle(): Promise<void> {
    await signInWithPopup(this.firebase.auth, new GoogleAuthProvider());
  }

  async signOut(): Promise<void> {
    await signOut(this.firebase.auth);
  }
}

function toAppUser(user: User): AppUser {
  const email = user.email ?? '';
  return { uid: user.uid, email, name: user.displayName || email.split('@')[0] || 'Roommate' };
}
