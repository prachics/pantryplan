import { inject } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { HouseholdsService } from './households.service';

// Note: inject() only works before the first await in a guard, so grab services up front.

/** Signed-in users only; everyone else goes to the sign-in page. */
export const signedInGuard: CanActivateFn = async () => {
  const router = inject(Router);
  const user = await inject(AuthService).whenReady();
  return user ? true : router.parseUrl('/sign-in');
};

/** The sign-in page is for signed-out users; signed-in users go home. */
export const signedOutGuard: CanActivateFn = async () => {
  const router = inject(Router);
  const user = await inject(AuthService).whenReady();
  return user ? router.parseUrl('/') : true;
};

/** "/" sends you to your last household, or to the welcome page if you have none. */
export const homeRedirectGuard: CanActivateFn = async () => {
  const router = inject(Router);
  const households = inject(HouseholdsService);
  const user = await inject(AuthService).whenReady();
  if (!user) return router.parseUrl('/sign-in');
  const list = await households.whenLoaded();
  if (list.length === 0) return router.parseUrl('/welcome');
  const last = households.lastHouseholdId();
  const target = list.find((h) => h.id === last) ?? list[0];
  return router.parseUrl(`/h/${target.id}/today`);
};
