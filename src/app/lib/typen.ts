// Die Datenformen der App an einer Stelle.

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

export type Ergebnis<T> = Ok<T> | Fehler;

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

export interface Makros {
  proteinG: number;
  fettG: number;
  kohlenhydrateG: number;
}

export interface ZielWert extends Makros {
  kcal: number;
  untergrenzeAktiv: boolean;
  basis: { bmrKcal: number; tdeeKcal: number; gewichtKg: number };
}

export type ZielErgebnis = Ergebnis<ZielWert>;

export type NaehrwertKey =
  'kcal' | 'proteinG' | 'fettG' | 'kohlenhydrateG' | 'zuckerG' | 'gesaettigtG' | 'salzG';

export type Naehrwerte = Partial<Record<NaehrwertKey, number | null>>;

export interface ProduktEingabe {
  name: string;
  marke: string | null;
  barcode: string | null;
  pro100g: Naehrwerte;
}

export interface Eintrag extends ProduktEingabe {
  id: string;
  zeit: string;
  mengeG: number;
}

export interface TagesZiel extends ZielWert {
  herleitung: Herleitung;
  erfasstAm: string;
}

export interface Tag {
  datum: string;
  ziel: TagesZiel;
  eintraege: Eintrag[];
}

export interface Dokument {
  version: number;
  revision: number;
  einstellungen: Record<string, unknown>;
  profil: Profil | null;
  tage: Record<string, Tag>;
  trainingseinheiten: unknown[];
}

// Ergebnis einer Benutzeraktion, wie es die Oberflaeche braucht.
export interface Aktion {
  status: string;
  meldung?: string;
}
