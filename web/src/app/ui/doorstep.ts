import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { HouseholdContext } from '../core/household-context';
import { Avatar } from './avatar';

/** The strip of roommate avatars: who's here, who's away, who's at the shop. */
@Component({
  selector: 'app-doorstep',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Avatar],
  template: `
    <ul class="flex items-center" [class]="showNames() ? 'flex-wrap gap-3' : 'gap-1'" aria-label="Roommates" data-testid="doorstep">
      @for (r of ctx.roommates(); track r.uid) {
        <li class="flex items-center gap-2" [attr.title]="r.name + (r.isMe ? ' (you)' : '') + ' · ' + label(r.uid, r.online)">
          <app-avatar [name]="r.name" [color]="r.color" [size]="size()" [state]="stateOf(r.uid, r.online)"  />
          @if (showNames()) {
            <span class="text-sm"><span class="font-medium">{{ r.isMe ? 'You' : r.name }}</span>
              <span class="block text-xs text-muted">{{ label(r.uid, r.online) }}</span></span>
          }
          <span class="sr-only">{{ r.name }}: {{ label(r.uid, r.online) }}</span>
        </li>
      }
    </ul>
  `,
})
export class Doorstep {
  protected readonly ctx = inject(HouseholdContext);
  readonly size = input(28);
  readonly showNames = input(false);
  /** uid of whoever is on a shop run right now, if anyone. */
  readonly shopperId = input<string | null>(null);

  protected stateOf(uid: string, online: boolean) {
    if (uid === this.shopperId()) return 'shop' as const;
    return online ? ('home' as const) : ('away' as const);
  }

  protected label(uid: string, online: boolean): string {
    if (uid === this.shopperId()) return 'at the shop';
    return online ? 'here now' : 'away';
  }
}
