import { computed, Injectable, signal } from '@angular/core';
import { programme } from '../daten/programme';
import { uebungen } from '../daten/uebungen';
import { lokalesDatum } from '../lib/darstellung';
import { dokumentLaden, dokumentSpeichern, Speicherstatus } from '../lib/speicher';
import { speicherLesbar, speicherhinweis } from '../lib/speicherhinweis';
import {
  Aktion,
  Dokument,
  Profil,
  Programm,
  ProgrammEinheit,
  Satz,
  Trainingseinheit,
  TrainingsMomentaufnahme,
} from '../lib/typen';

const standardProgramm = 'ok-uk-3';
// Map: schneller Zugriff ueber die Kennung, statt jedes Mal die Liste zu durchsuchen.
const programmeNachId = new Map(programme.map((programm) => [programm.id, programm]));
const uebungenNachId = new Map(uebungen.map((uebung) => [uebung.id, uebung]));

// Eine zufaellige Kennung fuer Einheiten und Saetze. null, wenn der Browser keine erzeugen kann.
function kennungErzeugen(): string | null {
  try {
    if (globalThis.crypto.randomUUID) return globalThis.crypto.randomUUID();
    return Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), (wert) =>
      wert.toString(16).padStart(2, '0'),
    ).join('');
  } catch {
    return null;
  }
}

// Gewicht, Geschlecht und Ziel von heute. Sie werden mit jedem Training gespeichert,
// damit spaetere Profilaenderungen alte Einheiten nicht umschreiben.
function profilMomentaufnahme(
  profil: Profil | null,
  datum: string,
): { status: 'ok'; wert: TrainingsMomentaufnahme } | Aktion {
  const gewicht = profil?.gewichtsverlauf?.filter((eintrag) => eintrag?.datum <= datum).at(-1)?.kg;
  if (typeof gewicht !== 'number' || !Number.isFinite(gewicht) || gewicht <= 0)
    return {
      status: 'gewicht_fehlt',
      meldung: 'Im Profil fehlt ein Körpergewicht für den heutigen Tag.',
    };
  return {
    status: 'ok',
    wert: {
      koerpergewichtKg: gewicht,
      geschlecht: ['m', 'w'].includes(profil?.geschlecht ?? '') ? profil!.geschlecht : '',
      ziel: profil?.ziel ?? '',
    },
  };
}

// Welches Programm gilt? Das gespeicherte, sonst der Standard.
function programmIdAus(dokument: Dokument) {
  const gespeichert = dokument.einstellungen['trainingsprogrammId'];
  return typeof gespeichert === 'string' && programmeNachId.has(gespeichert)
    ? gespeichert
    : standardProgramm;
}

// Welche Einheit ist als Naechstes dran? Die Einheiten wechseln sich ab:
// nach Oberkoerper kommt Unterkoerper, dann wieder Oberkoerper.
export function naechsteProgrammEinheit(
  programm: Programm | undefined,
  einheiten: Trainingseinheit[],
): ProgrammEinheit | null {
  if (!programm?.einheiten.length) return null;
  const abgeschlossen = einheiten.filter(
    (einheit) => einheit?.programmvariante?.id === programm.id && einheit?.abgeschlossenAm,
  ).length;
  // % ist der Rest beim Teilen: 0, 1, 0, 1, ... bei zwei Einheiten.
  return programm.einheiten[abgeschlossen % programm.einheiten.length];
}

// Verwaltet das Training: Einheit starten, Saetze erfassen und loeschen, abschliessen.
// Gleicher Aufbau wie der TagebuchService: erst pruefen, dann frisch laden, dann speichern.
@Injectable({ providedIn: 'root' })
export class TrainingService {
  private readonly einheitenWert = signal<Trainingseinheit[]>([]);
  private readonly programmIdWert = signal(standardProgramm);
  private readonly hinweisWert = signal('');

  readonly einheiten = this.einheitenWert.asReadonly();
  readonly hinweis = this.hinweisWert.asReadonly();
  readonly programme = programme;
  readonly uebungen = uebungen;
  readonly uebungenNachId = uebungenNachId;

  readonly aktuellesProgramm = computed(() => programmeNachId.get(this.programmIdWert()));
  // Die laufende Einheit: die eine ohne Abschlusszeit. Es gibt hoechstens eine.
  readonly offeneEinheit = computed(
    () => this.einheitenWert().find((einheit) => !einheit?.abgeschlossenAm) ?? null,
  );

  constructor() {
    this.trainingLaden();
  }

  trainingLaden() {
    const bestand = dokumentLaden();
    this.einheitenWert.set(bestand.dokument.trainingseinheiten);
    this.programmIdWert.set(programmIdAus(bestand.dokument));
    this.hinweisWert.set(speicherhinweis(bestand.status));
  }

  // Speichert das Dokument. Nur bei Erfolg wird auch die Anzeige aktualisiert.
  private schreiben(dokument: Dokument): Aktion {
    const ergebnis = dokumentSpeichern(dokument);
    this.hinweisWert.set(speicherhinweis(ergebnis.status));
    if (ergebnis.status !== Speicherstatus.gespeichert)
      return { status: ergebnis.status, meldung: this.hinweisWert() };
    this.einheitenWert.set(ergebnis.dokument.trainingseinheiten);
    this.programmIdWert.set(programmIdAus(ergebnis.dokument));
    return { status: 'ok' };
  }

  // Legt eine neue Einheit an: die naechste des Programms, noch ohne Saetze.
  einheitStarten(): Aktion & { einheit?: Trainingseinheit } {
    const bestand = dokumentLaden();
    if (!speicherLesbar(bestand.status))
      return { status: bestand.status, meldung: speicherhinweis(bestand.status) };
    const offen = bestand.dokument.trainingseinheiten.find((einheit) => !einheit?.abgeschlossenAm);
    if (offen)
      return {
        status: 'einheit_offen',
        meldung: 'Schliesse zuerst die bereits gestartete Einheit ab.',
        einheit: offen,
      };
    const programmId = programmIdAus(bestand.dokument);
    const programm = programmeNachId.get(programmId)!;
    const programmEinheit = naechsteProgrammEinheit(programm, bestand.dokument.trainingseinheiten);
    if (!programmEinheit)
      return { status: 'programm_ungueltig', meldung: 'Das Programm hat keine Einheiten.' };
    const datum = lokalesDatum();
    const momentaufnahme = profilMomentaufnahme(bestand.dokument.profil, datum);
    if (!('wert' in momentaufnahme)) return momentaufnahme;
    const id = kennungErzeugen();
    if (!id)
      return {
        status: 'kennung_nicht_verfuegbar',
        meldung: 'Der Browser kann keine Einheitskennung erzeugen. Nichts wurde gespeichert.',
      };
    const einheit: Trainingseinheit = {
      id,
      datum,
      gestartetAm: new Date().toISOString(),
      abgeschlossenAm: null,
      programmvariante: {
        id: programm.id,
        name: programm.name,
        trainingstage: programm.trainingstage,
      },
      programmEinheit: { id: programmEinheit.id, name: programmEinheit.name },
      // Die Vorgaben sind Teil der Einheits-Momentaufnahme. Nur so bleibt eine
      // komplett ausgelassene, aber eingeplante Uebung spaeter als Fehlversuch
      // erkennbar, auch wenn fuer sie kein Satzobjekt existiert.
      vorgaben: programmEinheit.uebungen.map((vorgabe) => ({ ...vorgabe })),
      momentaufnahme: momentaufnahme.wert,
      saetze: [],
    };
    const ergebnis = this.schreiben({
      ...bestand.dokument,
      einstellungen: { ...bestand.dokument.einstellungen, trainingsprogrammId: programmId },
      trainingseinheiten: [...bestand.dokument.trainingseinheiten, einheit],
    });
    return ergebnis.status === 'ok' ? { ...ergebnis, einheit } : ergebnis;
  }

  // Erfasst einen Satz in der offenen Einheit. Zuerst wird alles geprueft.
  satzHinzufuegen(
    einheitId: string | undefined,
    uebungId: string,
    gewichtKg: number,
    wiederholungen: number,
  ): Aktion & { satz?: Satz; feld?: string } {
    if (!Number.isFinite(gewichtKg) || gewichtKg <= 0 || gewichtKg > 1000)
      return {
        status: 'gewicht_ungueltig',
        feld: 'gewicht',
        meldung: 'Erfasse ein Gewicht über 0 und höchstens 1000 kg.',
      };
    if (!Number.isInteger(wiederholungen) || wiederholungen < 1 || wiederholungen > 100)
      return {
        status: 'wiederholungen_ungueltig',
        feld: 'wiederholungen',
        meldung: 'Erfasse 1 bis 100 ganze Wiederholungen.',
      };
    const bestand = dokumentLaden();
    if (!speicherLesbar(bestand.status))
      return { status: bestand.status, meldung: speicherhinweis(bestand.status) };
    const index = bestand.dokument.trainingseinheiten.findIndex(
      (einheit) => einheit?.id === einheitId,
    );
    const einheit = bestand.dokument.trainingseinheiten[index];
    if (!einheit || einheit.abgeschlossenAm)
      return {
        status: 'einheit_fehlt',
        meldung: 'Die offene Trainingseinheit wurde nicht gefunden.',
      };
    const programm = programmeNachId.get(einheit.programmvariante?.id);
    const programmEinheit = programm?.einheiten.find(
      (kandidat) => kandidat.id === einheit.programmEinheit?.id,
    );
    const vorgabe = programmEinheit?.uebungen.find((kandidat) => kandidat.uebungId === uebungId);
    const uebung = uebungenNachId.get(uebungId);
    if (!programm || !programmEinheit || !vorgabe || !uebung)
      return {
        status: 'uebung_ungueltig',
        meldung: 'Diese Übung gehört nicht zur offenen Einheit.',
      };
    const momentaufnahme = profilMomentaufnahme(bestand.dokument.profil, lokalesDatum());
    if (!('wert' in momentaufnahme)) return momentaufnahme;
    const id = kennungErzeugen();
    if (!id)
      return {
        status: 'kennung_nicht_verfuegbar',
        meldung: 'Der Browser kann keine Satzkennung erzeugen. Nichts wurde gespeichert.',
      };
    const satz: Satz = {
      id,
      uebungId,
      gewichtKg,
      wiederholungen,
      zeit: new Date().toISOString(),
      momentaufnahme: {
        ...momentaufnahme.wert,
        uebungName: uebung.name,
        bereich: uebung.bereich,
        programmId: programm.id,
        programmEinheitId: programmEinheit.id,
        saetze: vorgabe.saetze,
        wiederholungenMin: vorgabe.min,
        wiederholungenMax: vorgabe.max,
      },
    };
    // Kopie der Liste, darin nur die eine Einheit ersetzen.
    const trainingseinheiten = [...bestand.dokument.trainingseinheiten];
    trainingseinheiten[index] = { ...einheit, saetze: [...einheit.saetze, satz] };
    const ergebnis = this.schreiben({ ...bestand.dokument, trainingseinheiten });
    return ergebnis.status === 'ok' ? { ...ergebnis, satz } : ergebnis;
  }

  // Loescht einen Satz aus der offenen Einheit. Abgeschlossene Einheiten bleiben unveraendert.
  satzEntfernen(einheitId: string | undefined, satzId: string): Aktion {
    const bestand = dokumentLaden();
    if (!speicherLesbar(bestand.status))
      return { status: bestand.status, meldung: speicherhinweis(bestand.status) };
    const index = bestand.dokument.trainingseinheiten.findIndex(
      (einheit) => einheit?.id === einheitId && !einheit?.abgeschlossenAm,
    );
    const einheit = bestand.dokument.trainingseinheiten[index];
    if (!einheit || !einheit.saetze.some((satz) => satz.id === satzId))
      return { status: 'satz_fehlt', meldung: 'Der Satz wurde nicht gefunden.' };
    const trainingseinheiten = [...bestand.dokument.trainingseinheiten];
    trainingseinheiten[index] = {
      ...einheit,
      saetze: einheit.saetze.filter((satz) => satz.id !== satzId),
    };
    return this.schreiben({ ...bestand.dokument, trainingseinheiten });
  }

  // Setzt die Abschlusszeit. Erst ab dann zaehlt die Einheit fuer die Progression.
  einheitAbschliessen(einheitId: string | undefined): Aktion {
    const bestand = dokumentLaden();
    if (!speicherLesbar(bestand.status))
      return { status: bestand.status, meldung: speicherhinweis(bestand.status) };
    const index = bestand.dokument.trainingseinheiten.findIndex(
      (einheit) => einheit?.id === einheitId && !einheit?.abgeschlossenAm,
    );
    const einheit = bestand.dokument.trainingseinheiten[index];
    if (!einheit)
      return {
        status: 'einheit_fehlt',
        meldung: 'Die offene Trainingseinheit wurde nicht gefunden.',
      };
    if (!einheit.saetze?.length)
      return {
        status: 'einheit_leer',
        meldung: 'Erfasse mindestens einen Satz vor dem Abschluss.',
      };
    const trainingseinheiten = [...bestand.dokument.trainingseinheiten];
    trainingseinheiten[index] = { ...einheit, abgeschlossenAm: new Date().toISOString() };
    return this.schreiben({ ...bestand.dokument, trainingseinheiten });
  }
}
