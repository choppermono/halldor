import { Component, input } from '@angular/core';
import { kalorien, zahl } from '../lib/darstellung';
import { REGELN } from '../lib/ernaehrung';
import { ZielErgebnis } from '../lib/typen';

// Zeigt das berechnete Ziel und den Rechenweg dazu.
@Component({
  selector: 'app-ziel-herleitung',
  templateUrl: './ziel-herleitung.html',
  styles: ':host { display: contents; }',
})
export class ZielHerleitung {
  // Das Ergebnis aus zielBerechnen. required heisst: Die Eltern-Seite muss es mitgeben.
  readonly ergebnis = input.required<ZielErgebnis>();

  readonly regeln = REGELN;
  readonly zahl = zahl;
  readonly kalorien = kalorien;
}
