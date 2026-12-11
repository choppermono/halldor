// Die Datenformen der App an einer Stelle.

// Alle Fehlerarten, die der Rechenkern melden kann.
export type FehlerStatus =
  | 'datum_ungueltig'
  | 'geburt_in_zukunft'
  | 'alter_unplausibel'
  | 'ziel_unbekannt'
  | 'ziel_altersgrenze'
  | 'angaben_fehlen'
  | 'geschlecht_ungueltig'
  | 'gewicht_unplausibel'
  | 'groesse_unplausibel'
  | 'grundumsatz_unplausibel'
  | 'aktivitaet_ungueltig'
  | 'gesamtumsatz_unplausibel'
  | 'makro_eingabe_ungueltig'
  | 'makroziel_ungueltig'
  | 'ziel_eingabe_ungueltig'
  | 'rate_ungueltig'
  | 'ziel_unplausibel'
  | 'profil_fehlt'
  | 'gewicht_fehlt'
  | 'gewichtsverlauf_ungueltig'
  | 'gewicht_am_stichtag_fehlt'
  | 'hinweis_offen';

// Der Rechenweg: welche Werte in die Berechnung eingeflossen sind. ? heisst "optional".
export interface Herleitung {
  formel: string;
  bmrKcal: number | null;
  tdeeKcal: number | null;
  rateProzent: number | null;
  gewichtKg: number | null;
  geburtsdatum?: string;
  stichtag?: string;
  alter?: number;
  ziel?: string;
  rechnung?: string;
  groesseCm?: number;
  geschlecht?: string;
  aktivitaet?: number;
  kgJeWoche?: number;
  aenderungKcal?: number;
  ankerKcal?: number;
  kcal?: number;
}

// Eine Rechnung liefert immer eines von beiden: Ok mit Wert oder Fehler mit Meldung.
// <T> ist ein Platzhalter fuer den Typ des Werts, z. B. number.
export interface Ok<T> {
  status: 'ok';
  wert: T;
  herleitung: Herleitung;
}

export interface Fehler {
  status: FehlerStatus;
  meldung: string;
  herleitung: Herleitung;
  hoechsteRateProzent?: number | null;
  rateInSpanne?: boolean;
}

// Das | heisst "oder": Ein Ergebnis ist entweder Ok oder Fehler.
export type Ergebnis<T> = Ok<T> | Fehler;

// Ein gemessenes Gewicht an einem bestimmten Tag.
export interface Gewichtseintrag {
  datum: string;
  kg: number | null;
}

// Formularwerte laufen ungeprueft bis in den Rechenkern; deshalb sind leere
// Werte hier erlaubt. Abgewiesen werden sie erst dort, an einer einzigen Stelle.
export interface Profil {
  geschlecht: string;
  geburtsdatum: string;
  groesseCm: number | null;
  aktivitaet: number;
  ziel: string;
  aenderungsrateProzent: number | '' | null;
  hinweisBestaetigt: boolean;
  gewichtsverlauf: Gewichtseintrag[];
}

// Die drei Makronaehrstoffe in Gramm.
export interface Makros {
  proteinG: number;
  fettG: number;
  kohlenhydrateG: number;
}

// Das Tagesziel: Kalorien plus Makros. extends uebernimmt die Felder von Makros.
export interface ZielWert extends Makros {
  kcal: number;
  untergrenzeAktiv: boolean;
  basis: { bmrKcal: number; tdeeKcal: number; gewichtKg: number };
}

export type ZielErgebnis = Ergebnis<ZielWert>;

// Die erlaubten Namen der Naehrwerte. Ein Tippfehler faellt so schon beim Bauen auf.
export type NaehrwertKey =
  'kcal' | 'proteinG' | 'fettG' | 'kohlenhydrateG' | 'zuckerG' | 'gesaettigtG' | 'salzG';

// Naehrwerte pro 100 g. null heisst: Der Wert ist unbekannt.
export type Naehrwerte = Partial<Record<NaehrwertKey, number | null>>;

// Ein Produkt, wie es aus dem Formular kommt.
export interface ProduktEingabe {
  name: string;
  marke: string | null;
  barcode: string | null;
  pro100g: Naehrwerte;
}

// Ein erfasstes Produkt im Tagebuch, dazu Kennung, Zeit und Menge in Gramm.
export interface Eintrag extends ProduktEingabe {
  id: string;
  zeit: string;
  mengeG: number;
}

// Das Ziel, wie es am Tag festgehalten wurde, mit Rechenweg und Datum.
export interface TagesZiel extends ZielWert {
  herleitung: Herleitung;
  erfasstAm: string;
}

// Ein Tag im Tagebuch: Datum, festgehaltenes Ziel und alle Eintraege.
export interface Tag {
  datum: string;
  ziel: TagesZiel;
  eintraege: Eintrag[];
}

// ----- Training -----

// Oberkoerper und Unterkoerper haben verschiedene Standard-Schrittweiten.
export type Bereich = 'oberkoerper' | 'unterkoerper';

// Eine Uebung aus dem Katalog, z. B. Latzug.
export interface Uebung {
  id: string;
  name: string;
  bereich: Bereich;
  muster: string;
  saetze: number;
  wiederholungen: { min: number; max: number };
  gewichtshinweis: string;
  // Um so viel steigt die Last, wenn alle Saetze den oberen Rand erreichen.
  schrittKg: number;
}

// Was der Plan fuer eine Uebung verlangt: Anzahl Saetze und Wiederholungsfenster.
export interface Vorgabe {
  uebungId: string;
  saetze: number;
  min: number;
  max: number;
}

// Ein Trainingstag des Programms, z. B. "Oberkoerper" mit seinen Uebungen.
export interface ProgrammEinheit {
  id: string;
  name: string;
  uebungen: Vorgabe[];
}

// Ein ganzes Programm: mehrere Einheiten, die sich abwechseln.
export interface Programm {
  id: string;
  name: string;
  trainingstage: number;
  beschreibung: string;
  einheiten: ProgrammEinheit[];
}

// Koerperdaten zum Zeitpunkt des Trainings. Sie aendern sich spaeter nicht mehr.
export interface TrainingsMomentaufnahme {
  koerpergewichtKg: number;
  geschlecht: string;
  ziel: string;
}

// Ein erfasster Satz: welche Uebung, wie viel Gewicht, wie viele Wiederholungen.
export interface Satz {
  id: string;
  uebungId: string;
  gewichtKg: number;
  wiederholungen: number;
  zeit: string;
  momentaufnahme: TrainingsMomentaufnahme & {
    uebungName: string;
    bereich: Bereich;
    programmId: string;
    programmEinheitId: string;
    saetze: number;
    wiederholungenMin: number;
    wiederholungenMax: number;
  };
}

// Ein Training von Start bis Abschluss. abgeschlossenAm ist null, solange es laeuft.
export interface Trainingseinheit {
  id: string;
  datum: string;
  gestartetAm: string;
  abgeschlossenAm: string | null;
  programmvariante: { id: string; name: string; trainingstage: number };
  programmEinheit: { id: string; name: string };
  vorgaben: Vorgabe[];
  momentaufnahme: TrainingsMomentaufnahme;
  saetze: Satz[];
}

// Alles, was im Browser gespeichert wird, als ein einziges Objekt.
export interface Dokument {
  version: number;
  revision: number;
  einstellungen: Record<string, unknown>;
  profil: Profil | null;
  tage: Record<string, Tag>;
  trainingseinheiten: Trainingseinheit[];
}

// Ergebnis einer Benutzeraktion, wie es die Oberflaeche braucht.
export interface Aktion {
  status: string;
  meldung?: string;
}
