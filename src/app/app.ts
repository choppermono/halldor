import {
  afterNextRender,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, NavigationStart, Router, RouterOutlet } from '@angular/router';
import { Navigationsleiste } from './components/navigationsleiste';

const reihenfolge = ['/', '/produkt', '/scan', '/profil', '/onboarding'];
const nurPfad = (url: string) => url.split(/[?#]/)[0];

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, Navigationsleiste],
  templateUrl: './app.html',
})
export class App {
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly inhalt = viewChild.required<ElementRef<HTMLElement>>('inhalt');
  private letzterPfad: string | null = null;

  readonly ruhe = signal(false);
  readonly navigationHoehe = signal<string | null>(null);

  constructor() {
    const bewegung = matchMedia('(prefers-reduced-motion: reduce)');
    const aktualisieren = () => this.ruhe.set(bewegung.matches);
    aktualisieren();
    bewegung.addEventListener('change', aktualisieren);
    inject(DestroyRef).onDestroy(() => bewegung.removeEventListener('change', aktualisieren));

    this.router.events.pipe(takeUntilDestroyed()).subscribe((ereignis) => {
      if (ereignis instanceof NavigationStart) this.richtungSetzen(ereignis.url);
      if (ereignis instanceof NavigationEnd) this.fokusSetzen(ereignis.urlAfterRedirects);
    });
  }

  private richtungSetzen(url: string) {
    const rueckwaerts =
      reihenfolge.indexOf(nurPfad(url)) < reihenfolge.indexOf(nurPfad(this.router.url));
    document.documentElement.style.setProperty('--seitenrichtung', rueckwaerts ? '-1' : '1');
  }

  // Kein Fokusverlust beim Wechsel per Tastatur; Datumsaenderungen bleiben am Register.
  private fokusSetzen(url: string) {
    const pfad = nurPfad(url);
    if (this.letzterPfad !== null && pfad !== this.letzterPfad)
      afterNextRender(
        () => {
          const titel = document.querySelector<HTMLElement>('main h1');
          titel?.setAttribute('tabindex', '-1');
          titel?.focus({ preventScroll: true });
        },
        { injector: this.injector },
      );
    this.letzterPfad = pfad;
  }

  navigationAnpassen(hoehe: string) {
    this.navigationHoehe.set(hoehe);
    // Auch der Browserfokus muss die feste Leiste als verdeckten Bereich kennen.
    document.documentElement.style.setProperty('--navigation-hoehe', hoehe);
  }

  // Der Sprunglink bleibt ein echter Anker, setzt den Fokus aber selbst.
  // Sonst haengt der Browser #inhalt an die URL und legt einen History-Eintrag
  // an; das naechste Browser-Zurueck fuehrt dann auf dieselbe Seite.
  zumInhalt(ereignis: Event) {
    ereignis.preventDefault();
    this.inhalt().nativeElement.focus();
  }
}
