import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { initials } from '../core/colors';

export type AvatarState = 'home' | 'away' | 'shop';

/** A roommate's initials on a slightly wobbly blob in their colour. */
@Component({
  selector: 'app-avatar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'relative inline-grid shrink-0 place-items-center', '[style.width.px]': 'size()', '[style.height.px]': 'size()' },
  template: `
    @if (state() === 'shop') {
      <span class="absolute inset-[-3px] animate-ping rounded-full opacity-40" [style.background]="color()"></span>
    }
    <svg [attr.width]="size()" [attr.height]="size()" viewBox="0 0 40 40" class="absolute inset-0 transition-opacity"
      [class.opacity-40]="state() === 'away'" aria-hidden="true">
      <path [attr.fill]="color()" d="M20 1.5c8.8 0 17 5.9 18.2 14.6 1.3 9.6-5 20.6-16.4 22.3C10.6 40 1.6 32.3 1.6 21.2 1.6 10.2 9.7 1.5 20 1.5z" />
    </svg>
    <span class="relative font-bold text-white" [style.font-size.px]="size() * 0.4" [class.opacity-60]="state() === 'away'">{{ letters() }}</span>
    @if (state() === 'shop') {
      <span class="absolute -right-1 -bottom-1 grid size-4 place-items-center rounded-full bg-tomato-500 text-white ring-2 ring-paper" aria-hidden="true">
        <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h9.2a1 1 0 0 0 1-.8L21 8H6.2" /></svg>
      </span>
    }
  `,
})
export class Avatar {
  readonly name = input.required<string>();
  readonly color = input.required<string>();
  readonly size = input(28);
  readonly state = input<AvatarState>('home');
  protected readonly letters = computed(() => initials(this.name()));
}
