import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { ToastService } from '../core/toast.service';
import { Icon } from './icon';

/** The household's invite code, big, with Copy and Share. Used on Today and House. */
@Component({
  selector: 'app-invite-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <section class="card overflow-hidden" aria-label="Invite code" data-testid="invite-card">
      <div class="bg-basil-700 p-6 text-white">
        <p class="text-sm font-semibold text-white/70">{{ heading() }}</p>
        <p class="mt-1 font-mono text-4xl font-bold tracking-[0.25em]" data-testid="invite-code">{{ code() }}</p>
        <p class="mt-2 text-sm text-white/80">Send this to your roommates. They sign up, choose “Join your roommates” and type it in.</p>
      </div>
      <div class="flex flex-wrap gap-2 p-4">
        <button type="button" class="btn-secondary" (click)="copy(code())"><app-icon name="copy" [size]="18" /> Copy code</button>
        <button type="button" class="btn-secondary" (click)="share()"><app-icon name="share" [size]="18" /> Share invite</button>
      </div>
    </section>
  `,
})
export class InviteCard {
  private readonly toast = inject(ToastService);
  readonly code = input.required<string>();
  readonly name = input.required<string>();
  readonly heading = input('Invite code');

  protected async copy(text: string, done = 'Invite code copied.'): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.toast.show(done);
    } catch {
      this.toast.error('Couldn’t copy. Select the code and copy it yourself.');
    }
  }

  protected async share(): Promise<void> {
    const text = `Join "${this.name()}" on PantryPlan so we share one grocery list. Sign up at ${location.origin} and use the invite code ${this.code()}.`;
    if (navigator.share) {
      await navigator.share({ title: 'Join our PantryPlan', text }).catch(() => undefined);
    } else {
      await this.copy(text, 'Invite message copied. Paste it to your roommates.');
    }
  }
}
