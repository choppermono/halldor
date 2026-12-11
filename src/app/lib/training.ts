// Die Fachlogik des Trainings: reine Rechnungen ohne Speicher und ohne Oberflaeche.
// Aus der Vue-Fassung (lib/training.js) uebernommen; die Rechnungen sind dieselben,
// neu sind nur die Typen.
import { Satz, Trainingseinheit, Uebung, Vorgabe } from './typen';

// Alle festen Zahlen der Trainingsregeln an einer Stelle.
export const TRAININGSREGELN = Object.freeze({
  // Saetze mit mehr Wiederholungen gehen nicht in die Schaetzung des Maximums ein.
  schaetzungBisWiederholungen: 12,
  // Nach so vielen verfehlten Einheiten in Folge sinkt die Last (Deload).
  deloadNachFehlversuchen: 3,
  // Beim Deload bleiben 90 % der Last.
  deloadFaktor: 0.9,
  // Standard-Schrittweite, falls eine Uebung keine eigene hat.
  schrittKg: Object.freeze({ oberkoerper: 2.5, unterkoerper: 5 }),
});

// Alle Antworten, die progressionBerechnen geben kann.
export type ProgressionsStatus =
  'start' | 'halten_im_defizit' | 'deload' | 'steigern' | 'wiederholen' | 'wiederholungen_steigern';

// Die Vorgabe fuer den naechsten Satz: welche Last, wie viele Wiederholungen und warum.
export interface Progression {
  status: ProgressionsStatus;
  // null heisst: Es gibt noch keine Last, die Person waehlt eine Startlast.
  gewichtKg: number | null;
  wiederholungen: number;
  meldung: string;
  herleitung: Record<string, unknown>;
}

export interface ProgressionsFehler {
  status: 'vorgabe_ungueltig' | 'bereich_ungueltig';
  meldung: string;
}

function positiveZahl(wert: unknown): wert is number {
  return typeof wert === 'number' && Number.isFinite(wert) && wert > 0;
}

function ganzePositiveZahl(wert: unknown): wert is number {
  return Number.isInteger(wert) && (wert as number) > 0;
}

// Schaetzt das Maximum fuer eine Wiederholung (1RM) aus einem Satz.
// Epley ist der Wert, Brzycki steht nur zum Vergleich im Rechenweg.
export function maximumSchaetzen(gewichtKg: number, wiederholungen: number) {
  const herleitung = {
    formel: 'Epley: Gewicht × (1 + Wiederholungen / 30)',
    vergleich: 'Brzycki: Gewicht × 36 / (37 − Wiederholungen)',
    gewichtKg,
    wiederholungen,
    epleyKg: null as number | null,
    brzyckiKg: null as number | null,
  };
  if (!positiveZahl(gewichtKg) || !ganzePositiveZahl(wiederholungen))
    return {
      status: 'satz_ungueltig' as const,
      meldung: 'Gewicht und Wiederholungen müssen positive Zahlen sein.',
      herleitung,
    };
  if (wiederholungen > TRAININGSREGELN.schaetzungBisWiederholungen)
    return {
      status: 'nicht_geschaetzt' as const,
      meldung: `Sätze über ${TRAININGSREGELN.schaetzungBisWiederholungen} Wiederholungen gehen nicht in die Schätzung ein.`,
      herleitung,
    };
  const epleyKg = gewichtKg * (1 + wiederholungen / 30);
  const brzyckiKg = (gewichtKg * 36) / (37 - wiederholungen);
  return {
    status: 'ok' as const,
    wert: epleyKg,
    herleitung: { ...herleitung, epleyKg, brzyckiKg },
  };
}

// Bewegte Last: Summe aus Gewicht mal Wiederholungen ueber alle gueltigen Saetze.
export function gesamtlastBerechnen(saetze: Satz[] | undefined) {
  if (!Array.isArray(saetze)) return 0;
  return saetze.reduce(
    (summe, satz) =>
      positiveZahl(satz?.gewichtKg) && ganzePositiveZahl(satz?.wiederholungen)
        ? summe + satz.gewichtKg * satz.wiederholungen
        : summe,
    0,
  );
}

// Wie weit ist die Einheit? Gezaehlt werden nur Saetze, die der Plan verlangt.
export function einheitFortschritt(
  einheit: Trainingseinheit | null,
  programmEinheit: { uebungen: Vorgabe[] } | null,
) {
  const vorgaben = programmEinheit?.uebungen ?? [];
  const saetze = einheit?.saetze ?? [];
  const gesamt = vorgaben.reduce((summe, vorgabe) => summe + vorgabe.saetze, 0);
  const erfasst = vorgaben.reduce(
    (summe, vorgabe) =>
      summe +
      Math.min(vorgabe.saetze, saetze.filter((satz) => satz.uebungId === vorgabe.uebungId).length),
    0,
  );
  return {
    erfasst,
    gesamt,
    anteil: gesamt ? (erfasst / gesamt) * 100 : 0,
    gesamtlastKg: gesamtlastBerechnen(saetze),
  };
}

// F14 / E-24 ist absichtlich eine benannte Produktregel: Im Defizit ist eine
// gehaltene Last ein Erfolg. Sie steckt nicht als unauffaelliges if in der
// Progressionsfunktion und kann getrennt geprueft und erklaert werden.
export function leistungImDefizitBewerten(
  ziel: string | undefined,
  vorherigesGewichtKg: number | null,
  aktuellesGewichtKg: number,
) {
  const aktiv = ziel === 'abnehmen';
  const gehalten =
    aktiv && positiveZahl(vorherigesGewichtKg) && aktuellesGewichtKg >= vorherigesGewichtKg;
  return {
    aktiv,
    gehalten,
    steigerungErforderlich: !aktiv,
    begruendung: aktiv
      ? 'Beim Ziel Abnehmen gilt eine gehaltene Last als Erfolg; eine Steigerung wird nicht verlangt.'
      : 'Ausserhalb eines Abnehmziels gilt die gewöhnliche doppelte Progression.',
  };
}

// Alle gueltigen Saetze einer Uebung in einer Einheit.
function saetzeDerUebung(einheit: Trainingseinheit, uebungId: string) {
  return Array.isArray(einheit?.saetze)
    ? einheit.saetze.filter(
        (satz) =>
          satz?.uebungId === uebungId &&
          positiveZahl(satz.gewichtKg) &&
          ganzePositiveZahl(satz.wiederholungen),
      )
    : [];
}

// Bewertet eine Uebung in einer Einheit: alle Saetze gemacht? Untergrenze erreicht?
function leistungBewerten(einheit: Trainingseinheit, vorgabe: Vorgabe) {
  const saetze = saetzeDerUebung(einheit, vorgabe.uebungId);
  const vollstaendig = saetze.length >= vorgabe.saetze;
  const relevanteSaetze = saetze.slice(0, vorgabe.saetze);
  const untergrenzeErreicht =
    vollstaendig && relevanteSaetze.every((satz) => satz.wiederholungen >= vorgabe.min);
  const obergrenzeErreicht =
    vollstaendig && relevanteSaetze.every((satz) => satz.wiederholungen >= vorgabe.max);
  return {
    saetze: relevanteSaetze,
    vollstaendig,
    verfehlt: !untergrenzeErreicht,
    obergrenzeErreicht,
    // Die kleinste Last zaehlt: Nur sie wurde in allen Saetzen geschafft.
    gewichtKg: relevanteSaetze.length
      ? Math.min(...relevanteSaetze.map((satz) => satz.gewichtKg))
      : null,
    niedrigsteWiederholungen: relevanteSaetze.length
      ? Math.min(...relevanteSaetze.map((satz) => satz.wiederholungen))
      : null,
  };
}

// Die Schrittweite gehoert zur Uebung, nicht zur Koerperregion: +2.5 kg sind
// bei der Langhantel ein kleiner Schritt, beim Seitenheben mit 8-kg-Hanteln
// ueber 30 %. Fehlt der Wert, gilt der bisherige Standard der Region.
export function schrittFuer(uebung: Uebung | undefined): number {
  if (positiveZahl(uebung?.schrittKg)) return uebung.schrittKg;
  return uebung ? TRAININGSREGELN.schrittKg[uebung.bereich] : NaN;
}

// Zeitpunkt einer Einheit als Zahl, damit man sortieren kann.
function zeitwert(einheit: Trainingseinheit) {
  const wert = Date.parse(einheit?.abgeschlossenAm ?? `${einheit?.datum ?? ''}T00:00:00`);
  return Number.isFinite(wert) ? wert : 0;
}

// Die doppelte Progression: zuerst steigen die Wiederholungen bis zum oberen Rand,
// dann die Last. Drei verfehlte Einheiten in Folge senken die Last um 10 %.
export function progressionBerechnen({
  uebung,
  vorgabe,
  einheiten,
  ziel,
}: {
  uebung: Uebung | undefined;
  vorgabe: Vorgabe | undefined;
  einheiten: Trainingseinheit[];
  ziel: string | undefined;
}): Progression | ProgressionsFehler {
  if (
    !uebung ||
    !vorgabe ||
    uebung.id !== vorgabe.uebungId ||
    !Number.isInteger(vorgabe.saetze) ||
    !Number.isInteger(vorgabe.min) ||
    !Number.isInteger(vorgabe.max) ||
    vorgabe.saetze < 1 ||
    vorgabe.min < 1 ||
    vorgabe.max < vorgabe.min
  )
    return { status: 'vorgabe_ungueltig', meldung: 'Die Satzvorgabe ist ungültig.' };

  const verlauf = (Array.isArray(einheiten) ? einheiten : [])
    .filter((einheit) => einheit?.abgeschlossenAm)
    .map((einheit) => ({ einheit, leistung: leistungBewerten(einheit, vorgabe) }))
    // Nur Einheiten, in denen die Uebung tatsaechlich gemacht wurde. Wer eine
    // Last nicht angefasst hat, ist an ihr nicht gescheitert; eine ausgelassene
    // Uebung darf deshalb weder zaehlen noch einen Deload ausloesen.
    .filter(({ leistung }) => leistung.saetze.length > 0)
    .sort((a, b) => zeitwert(a.einheit) - zeitwert(b.einheit));
  const letzte = verlauf.at(-1)?.leistung;
  if (!letzte)
    return {
      status: 'start',
      gewichtKg: null,
      wiederholungen: vorgabe.min,
      meldung: `Erste Erfassung: ${vorgabe.saetze} Sätze mit ${vorgabe.min}–${vorgabe.max} Wiederholungen.`,
      herleitung: { grund: 'kein_verlauf', fehlversucheInFolge: 0 },
    };

  const letzteDrei = verlauf.slice(-TRAININGSREGELN.deloadNachFehlversuchen);
  const fehlversucheInFolge = [...verlauf]
    .reverse()
    .findIndex(({ leistung }) => !leistung.verfehlt);
  const serie = fehlversucheInFolge === -1 ? verlauf.length : fehlversucheInFolge;
  const letzteMitLast = [...verlauf]
    .reverse()
    .find(({ leistung }) => positiveZahl(leistung.gewichtKg))?.leistung;
  const dreiMalVerfehlt =
    letzteDrei.length === TRAININGSREGELN.deloadNachFehlversuchen &&
    letzteDrei.every(({ leistung }) => leistung.verfehlt) &&
    letzteMitLast !== undefined;

  // F14 schuetzt die Unterseite. Im Defizit sinken die Wiederholungen oft,
  // obwohl die Last gehalten wird; genau dort wuerde sonst der Deload greifen.
  // Eine gehaltene Last ist dann ein Erfolg, kein dritter Fehlversuch.
  if (dreiMalVerfehlt && letzteMitLast?.gewichtKg) {
    const defizit = leistungImDefizitBewerten(
      ziel,
      letzteDrei[0].leistung.gewichtKg,
      letzteMitLast.gewichtKg,
    );
    if (defizit.aktiv && defizit.gehalten)
      return {
        status: 'halten_im_defizit',
        gewichtKg: letzteMitLast.gewichtKg,
        wiederholungen: vorgabe.min,
        meldung: defizit.begruendung,
        herleitung: { grund: 'f14_halten', fehlversucheInFolge: serie, defizit },
      };

    // Auf die Schrittweite der Uebung abrunden, nicht auf 0.1 kg: die
    // Schritte sind 2.5 und 5 kg, weil es kleinere Scheiben meist nicht gibt.
    // Ein Deload auf eine nicht ladbare Last widerspraeche dieser Begruendung.
    const schrittKg = schrittFuer(uebung);
    if (!positiveZahl(schrittKg))
      return {
        status: 'bereich_ungueltig',
        meldung: 'Für diese Übung ist keine Schrittgrösse hinterlegt.',
      };
    const gewichtKg =
      Math.floor((letzteMitLast.gewichtKg * TRAININGSREGELN.deloadFaktor) / schrittKg) * schrittKg;
    return {
      status: 'deload',
      gewichtKg,
      wiederholungen: vorgabe.min,
      meldung:
        'Nach genau drei verfehlten Einheiten wird die zuletzt erfasste Last um 10 Prozent reduziert.',
      herleitung: {
        grund: 'drei_verfehlte_einheiten',
        ausgangsgewichtKg: letzteMitLast.gewichtKg,
        faktor: TRAININGSREGELN.deloadFaktor,
        fehlversucheInFolge: serie,
      },
    };
  }

  // Eine verdiente Steigerung gilt auch im Defizit. F14 verlangt keine
  // Steigerung, verbietet sie aber nicht.
  if (letzte.obergrenzeErreicht && letzte.gewichtKg !== null) {
    const schrittKg = schrittFuer(uebung);
    if (!positiveZahl(schrittKg))
      return {
        status: 'bereich_ungueltig',
        meldung: 'Für diese Übung ist keine Schrittgrösse hinterlegt.',
      };
    return {
      status: 'steigern',
      gewichtKg: letzte.gewichtKg + schrittKg,
      wiederholungen: vorgabe.min,
      meldung: `Alle Sätze erreichten den oberen Rand. Die nächste erfasste Last liegt ${schrittKg} kg höher.`,
      herleitung: {
        grund: 'obergrenze_in_allen_saetzen',
        ausgangsgewichtKg: letzte.gewichtKg,
        schrittKg,
        fehlversucheInFolge: 0,
      },
    };
  }

  const naechsteWiederholungen =
    letzte.verfehlt || letzte.niedrigsteWiederholungen === null
      ? vorgabe.min
      : Math.min(vorgabe.max, letzte.niedrigsteWiederholungen + 1);
  return {
    status: letzte.verfehlt ? 'wiederholen' : 'wiederholungen_steigern',
    gewichtKg: letzteMitLast?.gewichtKg ?? null,
    wiederholungen: naechsteWiederholungen,
    meldung: letzte.verfehlt
      ? 'Die Last bleibt gleich; die Untergrenze des Wiederholungsfensters ist erneut das Datenziel.'
      : 'Die Last bleibt gleich; zuerst steigen die Wiederholungen innerhalb des Fensters.',
    herleitung: {
      grund: letzte.verfehlt ? 'untergrenze_verfehlt' : 'doppelte_progression',
      fehlversucheInFolge: serie,
    },
  };
}
