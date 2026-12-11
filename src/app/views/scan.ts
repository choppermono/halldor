import { Component, computed, inject, isDevMode } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { ProduktBestaetigen } from './produkt-bestaetigen';

// Die Scan-Seite ist die Produktseite mit eingeschaltetem Scanner.
// Diese Fehleransichten lassen sich im Entwicklungsserver ueber die Adresse testen.
const pruefzustaende = ['erlaubnis', 'keine_kamera'];

// Die Prueffenster gibt es nur im Entwicklungsserver: Ohne Kamera laesst sich der
// Scanner sonst nicht testen. Im Produktionsbuild bleiben sie wirkungslos.
@Component({
  selector: 'app-scan',
  imports: [ProduktBestaetigen],
  template: `<app-produkt-bestaetigen
    scanner
    [scannerPruefzustand]="pruefzustand()"
    [scannerPruefcode]="pruefcode()"
  />`,
  styles: ':host { display: contents; }',
})
export class Scan {
  private readonly route = inject(ActivatedRoute);
  private readonly abfrage = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });

  readonly pruefzustand = computed(() => {
    const wert = this.abfrage().get('pruefzustand');
    return isDevMode() && wert && pruefzustaende.includes(wert) ? wert : '';
  });
  readonly pruefcode = computed(() => (isDevMode() && this.abfrage().get('pruefcode')) || '');
}
