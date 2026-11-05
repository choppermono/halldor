import { booleanAttribute, Component, input, model } from '@angular/core';
import { SystemSymbol } from './system-symbol';

@Component({
  selector: 'app-datum-feld',
  imports: [SystemSymbol],
  template: `<span class="datum-eingabe">
    <input
      #feld
      type="date"
      [value]="wert()"
      [attr.min]="min()"
      [attr.max]="max()"
      [required]="required()"
      (input)="wert.set(feld.value)"
    />
    <svg appSystemSymbol name="kalender"></svg>
  </span>`,
  styles: ':host { display: contents; }',
})
export class DatumFeld {
  readonly wert = model('');
  readonly min = input<string>();
  readonly max = input<string>();
  readonly required = input(false, { transform: booleanAttribute });
}
