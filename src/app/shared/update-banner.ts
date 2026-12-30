import { Component, inject } from '@angular/core';
import { AppUpdate } from '../core/app-update';

@Component({
  selector: 'vault-update-banner',
  template: `
    <div role="status">
      @if (update.available()) {
        <div class="nz-alert nz-alert-info nz-alert-inline update-banner">
          <span>Nouvelle version disponible. Recharger verrouille le coffre.</span>
          <button class="nz-button nz-button-primary" type="button" (click)="update.apply()">
            Recharger
          </button>
        </div>
      }
    </div>
  `,
})
export class UpdateBanner {
  protected readonly update = inject(AppUpdate);
}
