import { Component, computed, input } from '@angular/core';

// Zeigt einen Wert an. Ab 6 Zeichen wird er markiert, damit das CSS die Schrift verkleinert.
@Component({
  selector: 'app-glyphen-text',
  template: `<span class="glyphen-text">
    <span class="glyphen-endwert" [attr.data-lang]="lang() ? '' : null">{{ wert() }}</span>
  </span>`,
  styles: ':host { display: contents; }',
})
export class GlyphenText {
  readonly wert = input.required<string | number>();
  readonly lang = computed(() => String(this.wert()).length > 5);
}
