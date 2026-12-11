import {
  afterNextRender,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  output,
  viewChild,
} from '@angular/core';
import { IsActiveMatchOptions, RouterLink, RouterLinkActive } from '@angular/router';

// Die untere Navigation mit den Links zu den Seiten.
@Component({
  selector: 'app-navigationsleiste',
  imports: [RouterLink, RouterLinkActive],
  template: `<nav #leiste class="navigationsleiste" aria-label="Hauptnavigation">
    <div class="navigationsziele">
      @for (ziel of ziele; track ziel.pfad) {
        <a
          class="navigationslink"
          [routerLink]="ziel.pfad"
          routerLinkActive="router-link-exact-active"
          [routerLinkActiveOptions]="aktivWenn"
          ariaCurrentWhenActive="page"
        >
          <svg class="navigationssymbol" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path [attr.d]="ziel.symbol" />
          </svg>
          <span>{{ ziel.name }}</span>
        </a>
      }
    </div>
  </nav>`,
  styles: ':host { display: contents; }',
})
export class Navigationsleiste {
  // output: meldet der Eltern-Komponente die aktuelle Hoehe der Leiste.
  readonly hoehe = output<string>();
  private readonly leiste = viewChild.required<ElementRef<HTMLElement>>('leiste');

  // Heute bleibt aktiv, auch wenn ?datum= in der Adresse steht.
  readonly aktivWenn: IsActiveMatchOptions = {
    paths: 'exact',
    queryParams: 'ignored',
    matrixParams: 'ignored',
    fragment: 'ignored',
  };
  // Die Links der Leiste. symbol ist der Pfad fuer das kleine SVG-Bild.
  readonly ziele = [
    { name: 'Heute', pfad: '/', symbol: 'M3 10 12 3l9 7M5 9v12h5v-7h4v7h5V9' },
    // Eine Hantel: aussen die Scheiben, dazwischen die Stange.
    { name: 'Training', pfad: '/training', symbol: 'M3 10v4M6 7v10M18 7v10M21 10v4M6 12h12' },
    {
      name: 'Scan',
      pfad: '/scan',
      symbol: 'M3 5v14m3-14v14m3-14v14m4-14v14m2-14v14m3-14v14m3-14v14',
    },
    {
      name: 'Profil',
      pfad: '/profil',
      symbol: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a8 8 0 0 1 16 0v2',
    },
  ];

  // Misst die Leiste, sobald sie angezeigt wird, und danach bei jeder Groessenaenderung.
  constructor() {
    const aufraeumen = inject(DestroyRef);
    afterNextRender(() => {
      const element = this.leiste().nativeElement;
      // Die reale Hoehe enthaelt auch umgebrochene Texte und die Safe-Area.
      const beobachter = new ResizeObserver(() => {
        this.hoehe.emit(`${element.getBoundingClientRect().height}px`);
      });
      beobachter.observe(element, { box: 'border-box' });
      aufraeumen.onDestroy(() => beobachter.disconnect());
    });
  }
}
