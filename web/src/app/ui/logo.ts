import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'app-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex items-center gap-2' },
  template: `
    <img src="favicon.svg" alt="" width="32" height="32" class="rounded-lg" />
    <span class="font-display text-xl font-bold tracking-tight text-ink">PantryPlan</span>
  `,
})
export class Logo {}
