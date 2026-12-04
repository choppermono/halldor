import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { EinheitAbschluss, EinheitBilanz } from '../components/einheit-abschluss';
import { Zahlenschritt } from '../components/zahlenschritt';
import {
  einheitFortschritt,
  gesamtlastBerechnen,
  Progression,
  progressionBerechnen,
  schrittFuer,
} from '../lib/training';
import { Satz, Trainingseinheit, Uebung, Vorgabe } from '../lib/typen';
import { ProfilService } from '../services/profil.service';
import { naechsteProgrammEinheit, TrainingService } from '../services/training.service';

// Eine Vorgabe aus dem Plan, zusammen mit der Uebung selbst (Name, Schrittweite).
type PlanUebung = Vorgabe & { uebung: Uebung };

// Offenes Anpassen-Feld: entweder einen erfassten Satz loeschen (satz gesetzt)
// oder den naechsten Satz mit anderen Zahlen erfassen (satz null).
interface Anpassung {
  satz: Satz | null;
  vorgabe: PlanUebung;
  satzNummer: number;
}

// Die Trainingsseite. Drei Zustaende: Einheit starten, Saetze erfassen, Einheit abschliessen.
@Component({
  selector: 'app-training',
  imports: [RouterLink, Zahlenschritt, EinheitAbschluss],
  templateUrl: './training.html',
  styles: ':host { display: contents; }',
})
export class Training {
  readonly training = inject(TrainingService);
  readonly profil = inject(ProfilService);
  private readonly injector = inject(Injector);
  private readonly hauptknopf = viewChild<ElementRef<HTMLButtonElement>>('hauptknopf');

  readonly schrittFuer = schrittFuer;
  // Text fuer den Screenreader nach jeder Aktion.
  readonly meldung = signal('');
  // Der zuletzt erfasste Satz: er wird kurz hervorgehoben.
  readonly zuletztBestaetigt = signal('');
  readonly anpassung = signal<Anpassung | null>(null);
  readonly anpassungGewicht = signal<number | ''>('');
  readonly anpassungWiederholungen = signal<number | ''>('');
  readonly abschluss = signal<EinheitBilanz | null>(null);

  constructor() {
    // Frisch laden, falls ein anderer Tab inzwischen etwas geaendert hat.
    this.training.trainingLaden();
    this.profil.profilLaden();
  }

  // Die Einheit, um die es gerade geht: die laufende oder sonst die naechste im Plan.
  readonly planEinheit = computed(
    () =>
      this.programmEinheitFinden(this.training.offeneEinheit()) ??
      naechsteProgrammEinheit(this.training.aktuellesProgramm(), this.training.einheiten()),
  );
  readonly planUebungen = computed<PlanUebung[]>(() =>
    (this.planEinheit()?.uebungen ?? []).flatMap((vorgabe) => {
      const uebung = this.training.uebungenNachId.get(vorgabe.uebungId);
      return uebung ? [{ ...vorgabe, uebung }] : [];
    }),
  );
  readonly gesamtSaetze = computed(() =>
    this.planUebungen().reduce((summe, vorgabe) => summe + vorgabe.saetze, 0),
  );
  readonly fortschritt = computed(() =>
    einheitFortschritt(this.training.offeneEinheit(), this.planEinheit()),
  );
  // Die drei naechsten Einheiten, z. B. Oberkoerper, Unterkoerper, Oberkoerper.
  readonly rhythmus = computed(() => {
    const programm = this.training.aktuellesProgramm();
    const jetzt = programm?.einheiten.findIndex((e) => e.id === this.planEinheit()?.id) ?? -1;
    if (!programm || jetzt === -1) return [];
    return [0, 1, 2].map(
      (schritt) => programm.einheiten[(jetzt + schritt) % programm.einheiten.length].name,
    );
  });

  // Welche Uebung ist dran? Die erste, bei der noch Saetze fehlen.
  readonly aktiveNummer = computed(() => {
    if (!this.training.offeneEinheit()) return 0;
    const index = this.planUebungen().findIndex(
      (vorgabe) => this.erfassteSaetze(vorgabe.uebungId).length < vorgabe.saetze,
    );
    return index === -1 ? this.planUebungen().length : index;
  });
  readonly aktiveVorgabe = computed(() => this.planUebungen()[this.aktiveNummer()] ?? null);
  readonly aktuellerSatz = computed(() => {
    const aktiv = this.aktiveVorgabe();
    return aktiv ? this.erfassteSaetze(aktiv.uebungId).length + 1 : null;
  });
  readonly erledigteUebungen = computed(
    () =>
      this.planUebungen().filter(
        (vorgabe) => this.erfassteSaetze(vorgabe.uebungId).length >= vorgabe.saetze,
      ).length,
  );

  // Was die Progression fuer heute vorschlaegt: Last und Wiederholungen.
  readonly vorgabeHeute = computed<Progression | null>(() => {
    const aktiv = this.aktiveVorgabe();
    if (!aktiv) return null;
    const ergebnis = progressionBerechnen({
      uebung: aktiv.uebung,
      vorgabe: aktiv,
      einheiten: this.training.einheiten(),
      ziel: this.profil.profil()?.ziel,
    });
    return 'gewichtKg' in ergebnis ? ergebnis : null;
  });
  // Innerhalb der Einheit gilt die Last des vorherigen Satzes als Vorgabe: wer
  // Satz 1 auf 42.5 kg angepasst hat, will Satz 2 nicht wieder zurueckstellen.
  // Die Wiederholungen bleiben das Ziel aus der Progression.
  readonly satzVorgabe = computed(() => {
    const aktiv = this.aktiveVorgabe();
    const heute = this.vorgabeHeute();
    if (!aktiv || !heute) return null;
    const vorsatz = this.erfassteSaetze(aktiv.uebungId).at(-1);
    return {
      gewichtKg: vorsatz?.gewichtKg ?? heute.gewichtKg,
      wiederholungen: heute.wiederholungen,
    };
  });
  readonly lastBekannt = computed(() => typeof this.satzVorgabe()?.gewichtKg === 'number');

  // Nur beim allerersten Satz einer Uebung fehlt jede Last. Dann steht die
  // Startlast direkt als Bedienelement da, statt hinter "Anpassen".
  // linkedSignal: ein Signal, das sich selbst zuruecksetzt, sobald die Uebung wechselt.
  readonly startlast = linkedSignal<string | undefined, number | ''>({
    source: () => this.aktiveVorgabe()?.uebungId,
    computation: () => '',
  });
  readonly startlastGueltig = computed(() => {
    const wert = this.startlast();
    return wert !== '' && wert > 0;
  });

  // Die Saetze der juengsten abgeschlossenen Einheit mit dieser Uebung: "Letztes Mal ...".
  readonly vorherigeSaetze = computed(() => {
    const id = this.aktiveVorgabe()?.uebungId;
    if (!id) return [];
    return (
      [...this.training.einheiten()]
        .filter((einheit) => einheit.abgeschlossenAm)
        .sort((a, b) => Date.parse(b.abgeschlossenAm!) - Date.parse(a.abgeschlossenAm!))
        .find((einheit) => einheit.saetze?.some((satz) => satz.uebungId === id))
        ?.saetze.filter((satz) => satz.uebungId === id) ?? []
    );
  });

  // Die Zeile unter dem Uebungsnamen: was letztes Mal war und was heute gilt.
  readonly letztesMal = computed(() => {
    const heute = this.satzVorgabe()?.gewichtKg;
    if (typeof heute !== 'number') return 'Erste Einheit · wähle eine Startlast';
    const vorher = this.vorherigeSaetze();
    if (!vorher.length) return `Erste Einheit · weiter mit ${this.kg(heute)} kg`;
    return `Letztes Mal ${vorher.map((satz) => this.satzText(satz)).join(' · ')} · heute ${this.kg(heute)} kg`;
  });

  readonly anpassungGueltig = computed(() => {
    const gewicht = this.anpassungGewicht();
    return gewicht !== '' && gewicht > 0 && this.anpassungWiederholungen() !== '';
  });

  private programmEinheitFinden(einheit: Trainingseinheit | null) {
    const programm = this.training.programme.find(
      (kandidat) => kandidat.id === einheit?.programmvariante?.id,
    );
    return (
      programm?.einheiten.find((kandidat) => kandidat.id === einheit?.programmEinheit?.id) ?? null
    );
  }

  erfassteSaetze(uebungId: string): Satz[] {
    return this.training.offeneEinheit()?.saetze.filter((satz) => satz.uebungId === uebungId) ?? [];
  }

  kg(wert: number | '' | null | undefined) {
    return typeof wert === 'number' ? wert.toLocaleString('de-CH') : '–';
  }
  satzText(satz: Satz, mitEinheit = false) {
    return `${this.kg(satz.gewichtKg)}${mitEinheit ? ' kg' : ''} × ${satz.wiederholungen}`;
  }
  planText(vorgabe: Vorgabe) {
    return `${vorgabe.saetze} × ${vorgabe.min}–${vorgabe.max}`;
  }
  statusFuer(index: number, vorgabe: Vorgabe) {
    if (this.erfassteSaetze(vorgabe.uebungId).length >= vorgabe.saetze) return 'erledigt';
    if (index === this.aktiveNummer()) return 'aktiv';
    return 'zukuenftig';
  }

  // Nach jeder Aktion zurueck auf den Hauptknopf, damit man mit der Tastatur weitermachen kann.
  private fokusZurueckgeben() {
    afterNextRender(() => this.hauptknopf()?.nativeElement.focus({ preventScroll: true }), {
      injector: this.injector,
    });
  }

  starten() {
    const ergebnis = this.training.einheitStarten();
    this.meldung.set(
      ergebnis.status === 'ok'
        ? `${ergebnis.einheit?.programmEinheit.name} gestartet.`
        : (ergebnis.meldung ?? ''),
    );
    if (ergebnis.status === 'ok') this.fokusZurueckgeben();
  }

  private erfassen(gewichtKg: number, wiederholungen: number) {
    const aktiv = this.aktiveVorgabe();
    if (!aktiv) return;
    const satzNummer = this.aktuellerSatz();
    const ergebnis = this.training.satzHinzufuegen(
      this.training.offeneEinheit()?.id,
      aktiv.uebungId,
      gewichtKg,
      wiederholungen,
    );
    if (ergebnis.status !== 'ok' || !ergebnis.satz) {
      this.meldung.set(ergebnis.meldung ?? '');
      return;
    }
    this.zuletztBestaetigt.set(ergebnis.satz.id);
    this.meldung.set(
      `${aktiv.uebung.name}, Satz ${satzNummer} mit ${this.satzText(ergebnis.satz, true)} erfasst.`,
    );
    this.anpassung.set(null);
    this.fokusZurueckgeben();
  }

  // Der Hauptknopf "Satz n erledigt": uebernimmt die Vorgabe so, wie sie dasteht.
  vorgabeBestaetigen() {
    const vorgabe = this.satzVorgabe();
    if (!vorgabe) return;
    if (vorgabe.gewichtKg !== null) {
      this.erfassen(vorgabe.gewichtKg, vorgabe.wiederholungen);
      return;
    }
    const startlast = this.startlast();
    if (startlast !== '' && startlast > 0) this.erfassen(startlast, vorgabe.wiederholungen);
  }

  // Oeffnet das Anpassen-Feld: fuer den naechsten Satz oder einen schon erfassten.
  anpassenOeffnen(satz: Satz | null = null, vorgabe = this.aktiveVorgabe(), satzNummer?: number) {
    if (!vorgabe) return;
    const basis = satz ?? (vorgabe === this.aktiveVorgabe() ? this.satzVorgabe() : null);
    this.anpassung.set({ satz, vorgabe, satzNummer: satzNummer ?? this.aktuellerSatz() ?? 1 });
    this.anpassungGewicht.set(basis?.gewichtKg ?? '');
    this.anpassungWiederholungen.set(basis?.wiederholungen ?? vorgabe.min);
  }

  anpassungAbbrechen() {
    this.anpassung.set(null);
    this.fokusZurueckgeben();
  }

  anpassungBestaetigen() {
    const gewicht = this.anpassungGewicht();
    const wiederholungen = this.anpassungWiederholungen();
    if (gewicht === '' || wiederholungen === '') return;
    this.erfassen(gewicht, Math.round(wiederholungen));
  }

  satzEntfernen() {
    const offen = this.anpassung();
    if (!offen?.satz) return;
    const ergebnis = this.training.satzEntfernen(this.training.offeneEinheit()?.id, offen.satz.id);
    this.meldung.set(
      ergebnis.status === 'ok'
        ? `${offen.vorgabe.uebung.name}, Satz ${offen.satzNummer} gelöscht.`
        : (ergebnis.meldung ?? ''),
    );
    this.anpassung.set(null);
    this.fokusZurueckgeben();
  }

  // Was die Einheit geschafft hat, fuer den Abschluss-Moment. Ein Bestwert ist
  // eine hoehere Last als in jeder frueheren abgeschlossenen Einheit.
  private einheitBilanz(einheit: Trainingseinheit): EinheitBilanz {
    const frueher = new Map<string, number>();
    this.training
      .einheiten()
      .filter((e) => e.abgeschlossenAm && e.id !== einheit.id)
      .flatMap((e) => e.saetze ?? [])
      .forEach((s) => frueher.set(s.uebungId, Math.max(frueher.get(s.uebungId) ?? 0, s.gewichtKg)));
    const heute = new Map<string, Satz>();
    einheit.saetze.forEach((s) => {
      const bisher = heute.get(s.uebungId);
      if (!bisher || s.gewichtKg > bisher.gewichtKg) heute.set(s.uebungId, s);
    });
    const bestwerte = [...heute.values()]
      .filter((s) => frueher.has(s.uebungId) && s.gewichtKg > frueher.get(s.uebungId)!)
      .map((s) => ({
        name: this.training.uebungenNachId.get(s.uebungId)?.name ?? s.uebungId,
        text: this.satzText(s, true),
      }));
    const minuten = Math.round((Date.now() - Date.parse(einheit.gestartetAm)) / 60000);
    return {
      name: einheit.programmEinheit?.name ?? 'Einheit',
      saetze: einheit.saetze.length,
      gesamtlastKg: Math.round(gesamtlastBerechnen(einheit.saetze)),
      // Unter einer Minute oder ueber 10 Stunden ist die Dauer nicht glaubwuerdig.
      minuten: Number.isFinite(minuten) && minuten > 0 && minuten < 600 ? minuten : null,
      bestwerte,
    };
  }

  abschliessen() {
    const einheit = this.training.offeneEinheit();
    if (!einheit) return;
    const bilanz = this.einheitBilanz(einheit);
    const ergebnis = this.training.einheitAbschliessen(einheit.id);
    this.meldung.set(
      ergebnis.status === 'ok'
        ? `${einheit.programmEinheit.name} abgeschlossen.`
        : (ergebnis.meldung ?? ''),
    );
    if (ergebnis.status === 'ok') this.abschluss.set(bilanz);
  }

  abschlussSchliessen() {
    this.abschluss.set(null);
    this.fokusZurueckgeben();
  }
}
