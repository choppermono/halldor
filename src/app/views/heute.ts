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
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly profil = inject(ProfilService);
  readonly tagebuch = inject(TagebuchService);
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

  readonly heute = signal(lokalesDatum());
  // Das Datum steht in der Adresse, damit Neuladen und Zurueck denselben Tag zeigen.
  readonly datum = computed(() => {
    const wert = this.abfrage().get('datum');
    return wert !== null && datumPruefen(wert).status === 'ok' && wert <= this.heute()
      ? wert
      : this.heute();
  });
  readonly tag = computed<Tag | undefined>(() => this.tagebuch.tage()[this.datum()]);
  readonly eintraege = computed(() => {
    const eintraege = this.tag()?.eintraege;
    return Array.isArray(eintraege) ? eintraege : [];
  });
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
  readonly bilanz = computed(() => bilanzBerechnen(this.eintraege()));
  readonly anteil = computed(() => {
    const kcal = this.ziel()?.kcal ?? 0;
    return kcal > 0 ? Math.min(100, (this.bilanz().kcal.bekannt / kcal) * 100) : 0;
  });
  readonly differenz = computed(() => {
    const ziel = this.ziel();
    return ziel ? ziel.kcal - this.bilanz().kcal.bekannt : null;
  });
  readonly differenzText = computed(() => {
    const differenz = this.differenz() ?? 0;
    return `${kalorien(Math.abs(differenz))} kcal ${differenz >= 0 ? 'bis zum Ziel' : 'über dem Ziel'}`;
  });
  readonly datumBeschriftung = computed(() =>
    new Intl.DateTimeFormat('de-CH', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(
      new Date(`${this.datum()}T12:00:00`),
    ),
  );
  readonly datumEntwurf = signal(this.datum());
  readonly meldung = signal('');

  readonly tagVerschieben = tagVerschieben;

  constructor() {
    this.profil.profilLaden();
    this.tagebuch.tagebuchLaden();
  }

  eintragText(eintrag: Eintrag) {
    const kcal = eintrag.pro100g.kcal;
    return Number.isFinite(kcal)
      ? `etwa ${kalorien(((kcal as number) * eintrag.mengeG) / 100)} kcal`
      : 'Energie unbekannt';
  }

  datumSchliessen() {
    const register = this.datumRegister()?.nativeElement;
    if (!register?.open) return;
    register.open = false;
    register.querySelector('summary')?.focus({ preventScroll: true });
  }

  wechseln(wert: string) {
    this.datumSchliessen();
    this.heute.set(lokalesDatum());
    if (datumPruefen(wert).status === 'ok' && wert <= this.heute())
      this.router.navigate(['/'], { queryParams: { datum: wert }, replaceUrl: true });
  }

  loeschen(id: string) {
    const ergebnis = this.tagebuch.eintragLoeschen(this.datum(), id);
    this.meldung.set(
      ergebnis.status === 'ok'
        ? 'Eintrag gelöscht. Bilanz aktualisiert.'
        : (ergebnis.meldung ?? ''),
    );
  }
}
