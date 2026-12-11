import {
  afterNextRender,
  booleanAttribute,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  OnDestroy,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { GlyphenText } from '../components/glyphen-text';
import { KameraScanner } from '../components/kamera-scanner';
import { SystemSymbol } from '../components/system-symbol';
import { kalorien, lokalesDatum, zahl } from '../lib/darstellung';
import { datumPruefen } from '../lib/ernaehrung';
import { Naehrwert, NAEHRWERTE, PRODUKT_GRENZEN, produktPruefen } from '../lib/lebensmittel';
import { produktLaden } from '../lib/openfoodfacts';
import { NaehrwertKey, Naehrwerte, ProduktEingabe } from '../lib/typen';
import { TagebuchService } from '../services/tagebuch.service';

// Erzeugt alle Naehrwerte mit null, also "unbekannt".
const leereNaehrwerte = () =>
  Object.fromEntries(NAEHRWERTE.map((feld) => [feld.key, null])) as Record<
    NaehrwertKey,
    number | null
  >;

// Produkt erfassen in zwei Schritten: 1. Produkt finden oder eintippen, 2. Menge angeben.
@Component({
  selector: 'app-produkt-bestaetigen',
  imports: [FormsModule, RouterLink, GlyphenText, KameraScanner, SystemSymbol],
  templateUrl: './produkt-bestaetigen.html',
  styles: ':host { display: contents; }',
})
export class ProduktBestaetigen implements OnDestroy {
  // input(): Werte, die von der Eltern-Komponente hereinkommen (hier von Scan).
  readonly scanner = input(false, { transform: booleanAttribute });
  readonly scannerPruefzustand = input('');
  readonly scannerPruefcode = input('');

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly tagebuch = inject(TagebuchService);
  private readonly titel = viewChild.required<ElementRef<HTMLElement>>('titel');
  private readonly abfrage = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });

  readonly naehrwerte = NAEHRWERTE;
  readonly hauptwerte = NAEHRWERTE.slice(0, 4);
  readonly grenzen = PRODUKT_GRENZEN;

  // Fuer welchen Tag wird erfasst? Das steht in der Adresse, sonst gilt heute.
  readonly datum = computed(() => {
    const wert = this.abfrage().get('datum');
    return wert !== null && datumPruefen(wert).status === 'ok' && wert <= lokalesDatum()
      ? wert
      : lokalesDatum();
  });
  // Der Zustand der Seite. Jede Aenderung aktualisiert automatisch die Anzeige.
  readonly barcode = signal('');
  readonly laden = signal(false);
  readonly suchmeldung = signal('');
  readonly suchfehler = signal(false);
  readonly scannerAbfrageStatus = signal('bereit');
  readonly ergebnisBarcode = signal<string | null>(null);
  readonly quelle = signal(false);
  readonly mengeG = signal<number | null>(null);
  readonly meldung = signal('');
  readonly schritt = signal<'produkt' | 'menge'>('produkt');
  readonly name = signal('');
  readonly marke = signal('');
  readonly pro100g = signal(leereNaehrwerte());

  // Spaet eintreffende Antworten erkennen: Nur die neueste Anfrage darf das
  // Formular noch fuellen.
  private anfrageNummer = 0;

  // Fasst alle Formularfelder zu einem Produkt zusammen.
  private readonly normalisiert = computed<ProduktEingabe>(() => ({
    name: this.name(),
    marke: this.marke() || null,
    barcode: this.ergebnisBarcode(),
    pro100g: this.pro100g(),
  }));

  // Laeuft beim Verlassen der Seite: Eine spaete Antwort wird damit ignoriert.
  ngOnDestroy() {
    ++this.anfrageNummer;
  }

  private titelFokussieren() {
    afterNextRender(() => this.titel().nativeElement.focus({ preventScroll: true }), {
      injector: this.injector,
    });
  }

  // Aendert einen Naehrwert und laesst die anderen gleich.
  naehrwertSetzen(key: NaehrwertKey, wert: number | null) {
    this.pro100g.update((bisher) => ({ ...bisher, [key]: wert }));
  }

  angabenBearbeiten() {
    this.schritt.set('produkt');
    this.titelFokussieren();
  }

  private produktLeeren() {
    this.name.set('');
    this.marke.set('');
    this.pro100g.set(leereNaehrwerte());
    this.mengeG.set(null);
  }

  // Sucht den Barcode bei Open Food Facts und fuellt damit das Formular.
  private async suchen() {
    const nummer = ++this.anfrageNummer;
    const gesucht = this.barcode().trim();
    this.laden.set(true);
    this.suchmeldung.set('');
    this.suchfehler.set(false);
    // Ein voriger Treffer darf nie mit dem neu eingegebenen Barcode gespeichert werden.
    this.ergebnisBarcode.set(null);
    this.quelle.set(false);
    // await: warten, bis die API geantwortet hat.
    const antwort = await produktLaden(gesucht);
    // Wurde inzwischen neu gesucht? Dann ist diese Antwort veraltet.
    if (nummer !== this.anfrageNummer) return null;
    this.laden.set(false);
    if (antwort.status !== 'gefunden') {
      this.produktLeeren();
      this.suchmeldung.set(antwort.meldung);
      this.suchfehler.set(antwort.status !== 'unbekannt');
      return antwort.status;
    }
    const produkt = antwort.produkt;
    this.name.set(produkt.name);
    this.marke.set(produkt.marke ?? '');
    const werte: Naehrwerte = produkt.pro100g;
    this.pro100g.set({ ...leereNaehrwerte(), ...werte });
    this.ergebnisBarcode.set(produkt.barcode);
    this.quelle.set(true);
    this.mengeG.set(produkt.portionG);
    this.suchmeldung.set(
      produkt.volumenbasis
        ? 'Produkt gefunden. Angaben pro 100 ml sind ohne Dichte nicht in Gramm umrechenbar; Nährwerte bleiben unbekannt.'
        : 'Produkt gefunden. Nährwerte prüfen und Menge bestätigen.',
    );
    return antwort.status;
  }

  // Der Scanner hat einen Barcode gelesen: jetzt das Produkt dazu suchen.
  async scannerErkannt(code: string) {
    this.barcode.set(code);
    this.scannerAbfrageStatus.set('laedt');
    const status = await this.suchen();
    if (status === 'gefunden') this.scannerAbfrageStatus.set('treffer');
    else if (status === 'unbekannt') this.scannerAbfrageStatus.set('unbekannt');
    else if (status) this.scannerAbfrageStatus.set('abfragefehler');
  }

  // Der Barcode wurde von Hand eingetippt und abgeschickt.
  eingabeSuchen() {
    this.scannerAbfrageStatus.set('manuell');
    this.suchen();
  }

  // "Von Hand eintragen": laufende Suche ignorieren und Formular leeren.
  manuell() {
    ++this.anfrageNummer;
    this.laden.set(false);
    this.ergebnisBarcode.set(null);
    this.quelle.set(false);
    this.suchmeldung.set('');
    this.scannerAbfrageStatus.set('manuell');
    this.produktLeeren();
  }

  // Schritt 1 fertig: Produkt pruefen, dann weiter zur Menge.
  weiter() {
    const pruefung = produktPruefen(this.normalisiert());
    if (pruefung.status !== 'ok') {
      this.meldung.set(pruefung.meldung);
      return;
    }
    this.meldung.set('');
    this.schritt.set('menge');
    window.scrollTo({ top: 0 });
    this.titelFokussieren();
  }

  // Schritt 2 fertig: Eintrag speichern und zurueck zur Startseite.
  bestaetigen() {
    const ergebnis = this.tagebuch.eintragHinzufuegen(
      this.datum(),
      this.normalisiert(),
      this.mengeG(),
      lokalesDatum(),
    );
    if (ergebnis.status !== 'ok') {
      this.meldung.set(ergebnis.meldung ?? '');
      return;
    }
    this.router.navigate(['/'], { queryParams: { datum: this.datum() } });
  }

  // Rechnet einen Naehrwert auf die gewaehlte Menge um: Wert x Menge / 100.
  portionText(feld: Naehrwert) {
    const wert = this.pro100g()[feld.key];
    const menge = this.mengeG();
    if (wert === null || menge === null || !Number.isFinite(menge)) return 'unbekannt';
    const anteil = (wert * menge) / 100;
    return feld.key === 'kcal' ? kalorien(anteil) : zahl(anteil);
  }
}
