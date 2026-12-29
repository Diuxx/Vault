import { Component, input } from '@angular/core';

@Component({
  selector: 'svg[vaultIcon]',
  host: { class: 'nz-icon', 'aria-hidden': 'true' },
  template: `<svg:use [attr.href]="'/nicolabz/icons/icons.svg#' + name()" />`,
})
export class Icon {
  readonly name = input.required<string>({ alias: 'vaultIcon' });
}
