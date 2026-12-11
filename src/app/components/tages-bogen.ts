import { booleanAttribute, Component, computed, input } from '@angular/core';

// Der runde Fortschrittsbogen auf der Startseite.
@Component({
  selector: 'app-tages-bogen',
  template: `<div class="tagesinstrument" [class.ziel-ueberschritten]="ueberschritten()">
    <svg class="tagesbogen" viewBox="0 0 299 290" aria-hidden="true" focusable="false">
      <path class="bogen-teilung" d="M 50 270 A 141 141 0 1 1 249 270" />
      <path class="bogen-grund" [attr.d]="pfad" pathLength="100" />
      <path
        class="bogen-spur"
        [attr.d]="pfad"
        pathLength="100"
        [attr.stroke-dasharray]="anteil() + ' 100'"
      />
      <circle class="bogen-punkt" [attr.cx]="punkt().x" [attr.cy]="punkt().y" />
    </svg>
    <div class="instrument-inhalt"><ng-content /></div>
  </div>`,
  styles: ':host { display: contents; }',
})
export class TagesBogen {
  // anteil: Fortschritt in Prozent. ueberschritten: true, wenn das Ziel ueberschritten ist.
  readonly anteil = input.required<number>();
  readonly ueberschritten = input(false, { transform: booleanAttribute });

  // 270 Grad, unten offen.
  readonly pfad = 'M 63.23 256.77 A 122 122 0 1 1 235.77 256.77';
  // Rechnet Prozent in einen Winkel um: Der Bogen beginnt bei 135 Grad und ist 270 Grad lang.
  private readonly winkel = computed(
    () => ((135 + (270 * Math.min(100, Math.max(0, this.anteil()))) / 100) * Math.PI) / 180,
  );
  // Position des Punkts am Ende des Bogens, berechnet mit cos und sin.
  readonly punkt = computed(() => ({
    x: 149.5 + 122 * Math.cos(this.winkel()),
    y: 170.5 + 122 * Math.sin(this.winkel()),
  }));
}
