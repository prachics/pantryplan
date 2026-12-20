import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { friendlyError } from '../../core/errors';
import { Icon } from '../../ui/icon';
import { Logo } from '../../ui/logo';

type Mode = 'sign-in' | 'sign-up';

@Component({
  selector: 'app-sign-in',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Logo, Icon],
  template: `
    <div class="grid min-h-dvh lg:grid-cols-2">
      <!-- Brand panel (desktop) -->
      <section class="relative hidden overflow-hidden bg-basil-700 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div class="flex items-center gap-2">
          <img src="favicon.svg" alt="" width="32" height="32" class="rounded-lg ring-2 ring-white/20" />
          <span class="font-display text-xl font-bold">PantryPlan</span>
        </div>
        <div class="max-w-md">
          <h2 class="font-display text-5xl leading-tight font-bold">One list for the whole flat.</h2>
          <p class="mt-4 text-lg text-white/80">
            Add milk on your laptop, and it’s on your roommate’s phone before they reach the shop.
            Plan the week’s dinners and send the ingredients to the list in one tap.
          </p>
        </div>
        <div class="card max-w-sm rotate-[-2deg] p-4 text-ink shadow-2xl" aria-hidden="true">
          <p class="eyebrow">Fruit & veg</p>
          <ul class="mt-2 space-y-2 text-sm">
            <li class="flex items-center gap-3"><span class="size-5 rounded-md border-2 border-line"></span>Tomatoes <span class="ml-auto text-muted">Ben</span></li>
            <li class="flex items-center gap-3"><span class="grid size-5 place-items-center rounded-md bg-basil-500 text-white"><app-icon name="check" [size]="14" [stroke]="3" /></span><span class="text-muted line-through">Onions</span><span class="ml-auto text-muted">Asha</span></li>
            <li class="flex items-center gap-3"><span class="size-5 rounded-md border-2 border-line"></span>Coriander <span class="ml-auto text-muted">Chen</span></li>
          </ul>
        </div>
        <div class="pointer-events-none absolute -right-24 -bottom-24 size-96 rounded-full bg-tomato-500/20 blur-3xl"></div>
      </section>

      <!-- Form -->
      <main class="flex items-center justify-center px-5 py-10">
        <div class="w-full max-w-sm">
          <app-logo class="mb-8 lg:hidden" />
          <h1 class="font-display text-3xl font-bold">{{ mode() === 'sign-in' ? 'Welcome back' : 'Create your account' }}</h1>
          <p class="mt-2 text-muted">
            {{ mode() === 'sign-in' ? 'Sign in to see your household’s list.' : 'It takes a minute. Then invite your roommates.' }}
          </p>

          <button type="button" class="btn-secondary mt-8 w-full" (click)="google()" [disabled]="busy()">
            <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
            Continue with Google
          </button>

          <div class="my-6 flex items-center gap-3 text-xs text-muted">
            <span class="h-px flex-1 bg-line"></span>or with email<span class="h-px flex-1 bg-line"></span>
          </div>

          <form class="space-y-4" (ngSubmit)="submit()" #f="ngForm">
            @if (mode() === 'sign-up') {
              <div>
                <label class="label" for="name">Your name</label>
                <input id="name" name="name" class="field" autocomplete="given-name" required maxlength="40"
                  placeholder="What your roommates call you" [(ngModel)]="name" />
              </div>
            }
            <div>
              <label class="label" for="email">Email</label>
              <input id="email" name="email" type="email" class="field" autocomplete="email" required [(ngModel)]="email" />
            </div>
            <div>
              <label class="label" for="password">Password</label>
              <input id="password" name="password" type="password" class="field" required minlength="6"
                [attr.autocomplete]="mode() === 'sign-in' ? 'current-password' : 'new-password'" [(ngModel)]="password" />
              @if (mode() === 'sign-up') {
                <p class="mt-1.5 text-xs text-muted">At least 6 characters.</p>
              }
            </div>

            @if (error()) {
              <p class="rounded-xl bg-tomato-50 px-3.5 py-2.5 text-sm text-tomato-600" role="alert">{{ error() }}</p>
            }

            <button type="submit" class="btn-primary w-full" [disabled]="busy() || !f.valid">
              {{ busy() ? 'One moment…' : mode() === 'sign-in' ? 'Sign in' : 'Create account' }}
            </button>
          </form>

          <p class="mt-6 text-center text-sm text-muted">
            @if (mode() === 'sign-in') {
              New here? <button type="button" class="font-semibold text-basil-600 hover:underline" (click)="switchTo('sign-up')">Create an account</button>
            } @else {
              Already have an account? <button type="button" class="font-semibold text-basil-600 hover:underline" (click)="switchTo('sign-in')">Sign in</button>
            }
          </p>
        </div>
      </main>
    </div>
  `,
})
export class SignInPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly mode = signal<Mode>('sign-in');
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected name = '';
  protected email = '';
  protected password = '';

  protected switchTo(mode: Mode): void {
    this.mode.set(mode);
    this.error.set('');
  }

  protected submit(): Promise<void> {
    return this.run(() =>
      this.mode() === 'sign-in'
        ? this.auth.signIn(this.email, this.password)
        : this.auth.signUp(this.name, this.email, this.password),
    );
  }

  protected google(): Promise<void> {
    return this.run(() => this.auth.signInWithGoogle());
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      await action();
      await this.router.navigateByUrl('/');
    } catch (e) {
      this.error.set(friendlyError(e));
    } finally {
      this.busy.set(false);
    }
  }
}
