import { booleanAttribute, Component, input, model } from '@angular/core';
import { SystemSymbol } from './system-symbol';

// Ein Datumsfeld mit Kalender-Symbol.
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
  // model(): ein Wert, den Eltern-Komponente und Feld gemeinsam lesen und aendern koennen.
  readonly wert = model('');
  readonly min = input<string>();
  readonly max = input<string>();
  readonly required = input(false, { transform: booleanAttribute });
}
