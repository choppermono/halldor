import { afterNextRender, Component, ElementRef, input, output, viewChild } from '@angular/core';
import { zahl } from '../lib/darstellung';

// Was eine abgeschlossene Einheit geschafft hat.
export interface EinheitBilanz {
  name: string;
  saetze: number;
  gesamtlastKg: number;
  minuten: number | null;
  bestwerte: { name: string; text: string }[];
}

// Das Ende einer Einheit als eigener Moment: was geschafft wurde.
// Gefeiert wird Arbeit und Kraft, nicht Kalorien.
// <dialog> mit showModal(): liegt ueber der Seite, Escape schliesst, der Fokus bleibt darin.
@Component({
  selector: 'app-einheit-abschluss',
  template: `<dialog
    #dialog
    class="einheit-fertig"
    aria-labelledby="fertig-titel"
    (cancel)="$event.preventDefault(); weiter.emit()"
  >
    <p class="system-label">Einheit abgeschlossen</p>
    <h2 id="fertig-titel">{{ bilanz().name }}.</h2>
    <dl class="fertig-werte">
      <div class="fertig-gross">
        <dt>Bewegte Last</dt>
        <dd>{{ zahl(bilanz().gesamtlastKg) }}<small>kg</small></dd>
      </div>
      <div>
        <dt>Sätze</dt>
        <dd>{{ bilanz().saetze }}</dd>
      </div>
      @if (bilanz().minuten !== null) {
        <div>
          <dt>Minuten</dt>
          <dd>{{ bilanz().minuten }}</dd>
        </div>
      }
      <div>
        <dt>Bestwerte</dt>
        <dd>{{ bilanz().bestwerte.length }}</dd>
      </div>
    </dl>
    @if (bilanz().bestwerte.length) {
      <ul class="fertig-bestwerte" aria-label="Neue Bestwerte">
        @for (eintrag of bilanz().bestwerte; track eintrag.name) {
          <li>
            <span>{{ eintrag.name }}</span
            ><strong>{{ eintrag.text }}</strong>
          </li>
        }
      </ul>
    }
    <button type="button" class="primaer" autofocus (click)="weiter.emit()">Fertig</button>
  </dialog>`,
  styles: ':host { display: contents; }',
})
export class EinheitAbschluss {
  readonly bilanz = input.required<EinheitBilanz>();
  readonly weiter = output<void>();
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  readonly zahl = zahl;

  constructor() {
    // Erst nach dem Zeichnen existiert das <dialog>-Element.
    afterNextRender(() => {
      this.dialog().nativeElement.showModal();
      // Kurzes Vibrieren am Handy. Das ? verhindert einen Fehler, wo es das nicht gibt.
      navigator.vibrate?.([40, 50, 40]);
    });
  }
}
