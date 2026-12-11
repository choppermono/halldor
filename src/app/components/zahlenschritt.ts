import { Component, ElementRef, input, model, signal, viewChild } from '@angular/core';

// Eine Zahl mit Minus- und Plus-Knopf, z. B. Gewicht in Schritten von 2.5 kg.
// Ein Tipp auf die Zahl macht daraus ein Eingabefeld, fuer grosse Spruenge.
@Component({
  selector: 'app-zahlenschritt',
  template: `<div class="zahlenschritt">
    <button type="button" [attr.aria-label]="name() + ' verringern'" (click)="aendern(-1)">
      −
    </button>
    @if (bearbeiten()) {
      <input
        #eingabe
        type="number"
        [value]="wert()"
        [attr.inputmode]="eingabemodus()"
        [min]="min()"
        [max]="max()"
        [step]="schritt()"
        [attr.aria-label]="name() + ' in ' + einheit()"
        (change)="uebernehmen($event)"
        (blur)="uebernehmen($event)"
        (keydown.enter)="uebernehmen($event); $event.preventDefault()"
        (keydown.escape)="bearbeiten.set(false); $event.preventDefault()"
      />
    } @else {
      <button
        type="button"
        class="zahlenwert"
        [attr.aria-label]="
          name() + ': ' + formatieren(wert()) + ' ' + einheit() + '. Wert eintippen'
        "
        (click)="direktBearbeiten()"
      >
        <span>{{ formatieren(wert()) }}</span
        ><small>{{ einheit() }}</small>
      </button>
    }
    <button type="button" [attr.aria-label]="name() + ' erhöhen'" (click)="aendern(1)">+</button>
  </div>`,
  styles: ':host { display: contents; }',
})
export class Zahlenschritt {
  // model: ein Wert, den die Eltern-Seite hineingibt UND zurueckbekommt: [(wert)]="...".
  // '' heisst: noch kein Wert gewaehlt.
  readonly wert = model<number | ''>('');
  readonly name = input.required<string>();
  readonly einheit = input.required<string>();
  readonly schritt = input.required<number>();
  readonly min = input.required<number>();
  readonly max = input.required<number>();
  readonly eingabemodus = input<'decimal' | 'numeric'>('decimal');

  readonly bearbeiten = signal(false);
  private readonly eingabe = viewChild<ElementRef<HTMLInputElement>>('eingabe');

  // Haelt den Wert zwischen min und max. Runden auf 3 Stellen gegen 0.1 + 0.2 = 0.30000000000000004.
  private begrenzen(wert: number): number | '' {
    if (!Number.isFinite(wert)) return '';
    return Math.min(this.max(), Math.max(this.min(), Math.round(wert * 1000) / 1000));
  }

  // richtung ist -1 (Minus) oder 1 (Plus).
  aendern(richtung: number) {
    const basis = this.wert();
    // Ein leeres Feld beginnt beim ersten Druck an der Untergrenze, nicht einen
    // Schritt darueber.
    if (basis === '') {
      this.wert.set(this.begrenzen(this.min()));
      return;
    }
    this.wert.set(this.begrenzen(basis + richtung * this.schritt()));
  }

  direktBearbeiten() {
    this.bearbeiten.set(true);
    // Das Eingabefeld gibt es erst nach dem naechsten Zeichnen; dann Fokus setzen.
    setTimeout(() => {
      this.eingabe()?.nativeElement.focus();
      this.eingabe()?.nativeElement.select();
    });
  }

  uebernehmen(ereignis: Event) {
    // change und blur kommen oft beide: nur das erste uebernimmt.
    if (!this.bearbeiten()) return;
    const text = (ereignis.target as HTMLInputElement).value;
    this.wert.set(text === '' ? '' : this.begrenzen(Number(text)));
    this.bearbeiten.set(false);
  }

  formatieren(wert: number | '') {
    return wert === '' ? '–' : wert.toLocaleString('de-CH');
  }
}
