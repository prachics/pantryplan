import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { AuthService } from './auth.service';
import { roommateColor } from './colors';
import { HouseholdsService } from './households.service';
import type { Household } from './models';
import { isOnline, type Presence, PresenceService } from './presence.service';
import { MoneyService } from './money.service';
import { type Currency, DEFAULT_CURRENCY, formatMoney } from '@shared/money';

export interface Roommate {
  uid: string;
  name: string;
  color: string;
  isMe: boolean;
  online: boolean;
  view: string;
}

/**
 * Everything about "the household on screen", shared by the shell and its pages:
 * the household, its people with colours and presence, and helpers to name them.
 * Provided by the household shell, so it lives exactly as long as that page.
 */
@Injectable()
export class HouseholdContext {
  private readonly households = inject(HouseholdsService);
  private readonly auth = inject(AuthService);
  private readonly presence = inject(PresenceService);
  private readonly router = inject(Router);
  private readonly moneyService = inject(MoneyService);

  readonly id = signal<string>('');
  readonly household = computed<Household | undefined>(() => this.households.households().find((h) => h.id === this.id()));
  private readonly beats = signal<Presence[]>([]);
  private readonly section = signal('today');

  /** A clock that ticks every few seconds, for "5 min ago" labels. */
  readonly now = computed(() => this.presence.now());
  readonly currency = computed<Currency>(() => this.household()?.currency ?? DEFAULT_CURRENCY);
  /** Live balances in cents. Positive = the house owes you. */
  readonly balances = signal<Record<string, number>>({});
  readonly myBalance = computed(() => this.balances()[this.auth.user()?.uid ?? ''] ?? 0);

  /** The shop run in progress, if anyone is at the shop. */
  readonly activeRun = computed(() => this.household()?.activeRun ?? null);
  readonly iAmShopping = computed(() => {
    const run = this.activeRun();
    return Boolean(run && run.shopperId === this.auth.user()?.uid);
  });

  readonly roommates = computed<Roommate[]>(() => {
    const h = this.household();
    if (!h) return [];
    const me = this.auth.user()?.uid;
    const now = this.presence.now();
    return h.memberIds
      .filter((uid) => h.members[uid])
      .map((uid) => {
        const beat = this.beats().find((b) => b.uid === uid);
        return {
          uid,
          name: h.members[uid].name,
          color: roommateColor(uid, h.memberIds),
          isMe: uid === me,
          online: uid === me || (beat ? isOnline(beat.lastSeen, now) : false),
          view: beat?.view ?? '',
        };
      });
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    const sub = this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => {
      this.section.set(this.router.url.split('/')[3]?.split('?')[0] ?? 'today');
    });
    destroyRef.onDestroy(() => sub.unsubscribe());

    let stops: (() => void)[] = [];
    destroyRef.onDestroy(() => stops.forEach((s) => s()));
    effect(() => {
      const id = this.id();
      const uid = this.auth.user()?.uid;
      const ready = Boolean(this.household());
      untracked(() => {
        stops.forEach((s) => s());
        stops = [];
        if (!id || !uid || !ready) return;
        stops.push(this.presence.watch(id, (list) => this.beats.set(list)));
        stops.push(this.presence.announce(id, uid, () => this.section()));
        stops.push(this.moneyService.watchBalances(id, (cents) => this.balances.set(cents)));
      });
    });
  }

  person(uid: string | null | undefined): Roommate | undefined {
    return this.roommates().find((r) => r.uid === uid);
  }

  nameOf(uid: string | null | undefined, fallback = 'A roommate'): string {
    const r = this.person(uid);
    if (!r) return fallback;
    return r.isMe ? 'You' : r.name;
  }

  /** The person's own name, never "You" (for avatars). */
  realName(uid: string | null | undefined, fallback = '?'): string {
    return this.person(uid)?.name ?? fallback;
  }

  money(cents: number): string {
    return formatMoney(cents, this.currency());
  }

  /** First name only, or "You". */
  short(uid: string | null | undefined): string {
    const r = this.person(uid);
    if (!r) return 'Someone';
    return r.isMe ? 'You' : r.name.split(' ')[0] ?? r.name;
  }

  colorOf(uid: string | null | undefined): string {
    return this.person(uid)?.color ?? '#5f6f66';
  }
}
