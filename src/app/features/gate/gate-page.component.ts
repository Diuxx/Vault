import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon } from '../../shared/icon';
import { ThemeToggle } from '../../shared/theme-toggle';

@Component({
  selector: 'vault-gate-page',
  imports: [RouterLink, Icon, ThemeToggle],
  templateUrl: './gate-page.component.html',
})
export class GatePage {}
