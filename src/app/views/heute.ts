import { Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DatumFeld } from '../components/datum-feld';
import { GlyphenText } from '../components/glyphen-text';
import { Makrobalken } from '../components/makrobalken';
import { SystemSymbol } from '../components/system-symbol';
import { TagesBogen } from '../components/tages-bogen';
import { ZielHerleitung } from '../components/ziel-herleitung';
import { kalorien, lokalesDatum, tagVerschieben, zahl } from '../lib/darstellung';
import { REGELN, datumPruefen, zielBerechnen } from '../lib/ernaehrung';
import { bilanzBerechnen } from '../lib/lebensmittel';
import { Eintrag, Tag, ZielErgebnis, ZielWert } from '../lib/typen';
import { ProfilService } from '../services/profil.service';
import { TagebuchService } from '../services/tagebuch.service';

// Die Startseite: zeigt fuer einen Tag das Ziel, die Bilanz und alle Eintraege.
@Component({
  selector: 'app-heute',
  imports: [
    RouterLink,
    DatumFeld,
    GlyphenText,
    Makrobalken,
    SystemSymbol,
    TagesBogen,
    ZielHerleitung,
  ],
  templateUrl: './heute.html',
  styles: ':host { display: contents; }',
})
export class Heute {
  // inject() holt Werkzeuge von Angular und unsere Services.
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly profil = inject(ProfilService);
  readonly tagebuch = inject(TagebuchService);
  // Liest den Teil hinter dem ? in der Adresse und macht daraus ein Signal.
  private readonly abfrage = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  private readonly datumRegister = viewChild<ElementRef<HTMLDetailsElement>>('datumRegister');

  readonly regeln = REGELN;
  readonly zahl = zahl;
  readonly kalorien = kalorien;
  readonly makros = [
    { key: 'proteinG', name: 'Protein' },
    { key: 'fettG', name: 'Fett' },
    { key: 'kohlenhydrateG', name: 'Kohlenhydrate' },
  ] as const;

  // signal: ein Wert. Aendert er sich, aktualisiert Angular die Anzeige.
  readonly heute = signal(lokalesDatum());
  // computed: ein Wert, der aus anderen Signals berechnet wird und sich selbst aktualisiert.
  // Das Datum steht in der Adresse, damit Neuladen und Zurueck denselben Tag zeigen.
  readonly datum = computed(() => {
    const wert = this.abfrage().get('datum');
    return wert !== null && datumPruefen(wert).status === 'ok' && wert <= this.heute()
      ? wert
      : this.heute();
  });
  // Der gewaehlte Tag aus dem Tagebuch. Noch kein Eintrag? Dann undefined.
  readonly tag = computed<Tag | undefined>(() => this.tagebuch.tage()[this.datum()]);
  // Die Eintraege des Tages, notfalls eine leere Liste.
  readonly eintraege = computed(() => {
    const eintraege = this.tag()?.eintraege;
    return Array.isArray(eintraege) ? eintraege : [];
  });
  // Das Ziel, wie es aus dem aktuellen Profil entstehen wuerde.
  readonly vorschau = computed(() => zielBerechnen(this.profil.profil(), this.heute()));
  readonly vorschauMeldung = computed(() => {
    const vorschau = this.vorschau();
    return vorschau.status === 'ok' ? '' : vorschau.meldung;
  });
  // Der festgehaltene Tageswert geht vor: Profilaenderungen wirken nur nach vorn.
  readonly ziel = computed<ZielWert | null>(() => {
    const vorschau = this.vorschau();
    return this.tag()?.ziel ?? (vorschau.status === 'ok' ? vorschau.wert : null);
  });
  readonly tagesHerleitung = computed<ZielErgebnis | null>(() => {
    const ziel = this.tag()?.ziel;
    return ziel?.herleitung ? { status: 'ok', wert: ziel, herleitung: ziel.herleitung } : null;
  });
  // Summe aller Eintraege des Tages. Aendern sie sich, rechnet Angular das neu.
  readonly bilanz = computed(() => bilanzBerechnen(this.eintraege()));
  // Wie viel Prozent des Ziels schon erreicht sind, hoechstens 100. Fuer den Bogen.
  readonly anteil = computed(() => {
    const kcal = this.ziel()?.kcal ?? 0;
    return kcal > 0 ? Math.min(100, (this.bilanz().kcal.bekannt / kcal) * 100) : 0;
  });
  // Wie viele kcal noch offen sind. Negativ heisst: ueber dem Ziel.
  readonly differenz = computed(() => {
    const ziel = this.ziel();
    return ziel ? ziel.kcal - this.bilanz().kcal.bekannt : null;
  });
  readonly differenzText = computed(() => {
    const differenz = this.differenz() ?? 0;
    return `${kalorien(Math.abs(differenz))} kcal ${differenz >= 0 ? 'bis zum Ziel' : 'über dem Ziel'}`;
  });
  // Das Datum im Schweizer Format fuer die Anzeige, z. B. 05.11.2026.
  readonly datumBeschriftung = computed(() =>
    new Intl.DateTimeFormat('de-CH', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(
      new Date(`${this.datum()}T12:00:00`),
    ),
  );
  readonly datumEntwurf = signal(this.datum());
  readonly meldung = signal('');

  readonly tagVerschieben = tagVerschieben;

  // Beim Oeffnen der Seite die neuesten Daten aus dem Speicher holen.
  constructor() {
    this.profil.profilLaden();
    this.tagebuch.tagebuchLaden();
  }

  // Text fuer einen Eintrag: kcal pro 100 g mal Menge geteilt durch 100.
  eintragText(eintrag: Eintrag) {
    const kcal = eintrag.pro100g.kcal;
    return Number.isFinite(kcal)
      ? `etwa ${kalorien(((kcal as number) * eintrag.mengeG) / 100)} kcal`
      : 'Energie unbekannt';
  }

  // Klappt die Datumsauswahl zu und setzt den Fokus zurueck.
  datumSchliessen() {
    const register = this.datumRegister()?.nativeElement;
    if (!register?.open) return;
    register.open = false;
    register.querySelector('summary')?.focus({ preventScroll: true });
  }

  // Wechselt den Tag, indem die Adresse geaendert wird. Zukuenftige Tage sind nicht erlaubt.
  wechseln(wert: string) {
    this.datumSchliessen();
    this.heute.set(lokalesDatum());
    if (datumPruefen(wert).status === 'ok' && wert <= this.heute())
      this.router.navigate(['/'], { queryParams: { datum: wert }, replaceUrl: true });
  }

  // Loescht einen Eintrag ueber den Service und zeigt das Resultat als Meldung.
  loeschen(id: string) {
    const ergebnis = this.tagebuch.eintragLoeschen(this.datum(), id);
    this.meldung.set(
      ergebnis.status === 'ok'
        ? 'Eintrag gelöscht. Bilanz aktualisiert.'
        : (ergebnis.meldung ?? ''),
    );
  }
}
