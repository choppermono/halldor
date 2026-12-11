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

// Reihenfolge der Seiten. Daraus ergibt sich die Richtung des Seitenwechsels.
const reihenfolge = ['/', '/produkt', '/training', '/scan', '/profil', '/onboarding'];
// Schneidet alles ab ? oder # ab: aus "/?datum=2026-11-05" wird "/".
const nurPfad = (url: string) => url.split(/[?#]/)[0];

// Hauptkomponente: der Rahmen um jede Seite mit Kopf, Inhalt und Navigation.
// @Component macht aus der Klasse einen Baustein der Oberflaeche.
@Component({
  selector: 'app-root',
  imports: [RouterOutlet, Navigationsleiste],
  templateUrl: './app.html',
})
export class App {
  // inject() holt ein Werkzeug von Angular, hier den Router fuer die Seitenwechsel.
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly inhalt = viewChild.required<ElementRef<HTMLElement>>('inhalt');
  private letzterPfad: string | null = null;

  // Ein signal ist ein Wert: Aendert er sich, aktualisiert Angular die Anzeige.
  // ruhe ist true, wenn im Betriebssystem "weniger Bewegung" eingestellt ist.
  readonly ruhe = signal(false);
  // Hoehe der unteren Leiste, damit der Inhalt nicht dahinter verschwindet.
  readonly navigationHoehe = signal<string | null>(null);
  // Der Bereich oben rechts im Kopf: Training auf der Trainingsseite, sonst Ernaehrung.
  readonly bereich = signal('Ernährung');

  constructor() {
    // Fragt den Browser, ob weniger Bewegung gewuenscht ist, und merkt sich Aenderungen.
    const bewegung = matchMedia('(prefers-reduced-motion: reduce)');
    const aktualisieren = () => this.ruhe.set(bewegung.matches);
    aktualisieren();
    bewegung.addEventListener('change', aktualisieren);
    inject(DestroyRef).onDestroy(() => bewegung.removeEventListener('change', aktualisieren));

    // Hoert auf jeden Seitenwechsel: zu Beginn die Richtung setzen, am Ende den Fokus.
    this.router.events.pipe(takeUntilDestroyed()).subscribe((ereignis) => {
      if (ereignis instanceof NavigationStart) this.richtungSetzen(ereignis.url);
      if (ereignis instanceof NavigationEnd) {
        this.fokusSetzen(ereignis.urlAfterRedirects);
        const pfad = nurPfad(ereignis.urlAfterRedirects);
        this.bereich.set(
          pfad === '/training' ? 'Training' : pfad === '/profil' ? 'Profil' : 'Ernährung',
        );
      }
    });
  }

  // Legt fest, ob die neue Seite vorwaerts oder rueckwaerts hereingleitet.
  private richtungSetzen(url: string) {
    const rueckwaerts =
      reihenfolge.indexOf(nurPfad(url)) < reihenfolge.indexOf(nurPfad(this.router.url));
    document.documentElement.style.setProperty('--seitenrichtung', rueckwaerts ? '-1' : '1');
  }

  // Setzt nach einem Seitenwechsel den Fokus auf den Titel der neuen Seite.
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

  // Wird aufgerufen, wenn die Navigationsleiste ihre Hoehe meldet.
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
