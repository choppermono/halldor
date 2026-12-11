import { Component, computed, input } from '@angular/core';
import { zahl } from '../lib/darstellung';
import { Teilbilanz } from '../lib/lebensmittel';
import { GlyphenText } from './glyphen-text';

// Ein Balken fuer einen Makronaehrstoff: erfasst im Vergleich zum Ziel.
// Als Attribut auf <div>: .staffel > * animiert die direkten Kinder, und ein
// Element mit display: contents liesse sich nicht animieren.
@Component({
  selector: 'div[appMakrobalken]',
  imports: [GlyphenText],
  template: `<div class="makrokopf">
      <span class="makro-name">{{ name() }}</span
      ><span class="messzahl"
        ><strong><app-glyphen-text [wert]="zahl(bilanz().bekannt)" /></strong
        ><span class="makroziel"> / {{ zahl(ziel()) }} g</span></span
      >
    </div>
    <div class="skala" aria-hidden="true">
      <span [style.transform]="skalierung()"></span>
    </div>
    @if (!bilanz().vollstaendig) {
      <span class="klein"
        >Bekannter Anteil, gerundet. {{ bilanz().unbekannt }} Eintrag/Einträge mit unbekanntem
        Wert.</span
      >
    }`,
  host: { class: 'makrozeile' },
})
export class Makrobalken {
  readonly name = input.required<string>();
  readonly bilanz = input.required<Teilbilanz>();
  readonly ziel = input<number | null>(null);

  readonly zahl = zahl;
  // Wie weit der Balken gefuellt ist: 0 = leer, 1 = voll. Mehr als voll geht nicht.
  readonly skalierung = computed(() => {
    const ziel = this.ziel();
    const bekannt = this.bilanz().bekannt;
    let anteil = 0;
    if (ziel !== null && ziel > 0) anteil = Math.min(100, Math.max(0, (bekannt / ziel) * 100));
    else if (ziel === 0 && bekannt > 0) anteil = 100;
    return `scaleX(${anteil / 100})`;
  });
}
