// Der Rechenkern: berechnet aus den Koerperdaten das Kalorien- und Makroziel.
// Reine Funktionen ohne Angular: Gleiche Eingabe ergibt immer das gleiche Ergebnis.
import {
  Ergebnis,
  Fehler,
  FehlerStatus,
  Herleitung,
  Makros,
  Ok,
  Profil,
  ZielErgebnis,
} from './typen';

// Alle Zahlen und Regeln der Berechnung. Object.freeze verhindert, dass sie jemand aendert.
// Fachliche Zahlen ausschliesslich hier. Einordnung: Quellen-Fachlogik.md im Modul-Vault.
export const REGELN = Object.freeze({
  // Belegt: Mifflin et al. 1990, doi:10.1093/ajcn/51.2.241.
  mifflin: Object.freeze({ kg: 10, cm: 6.25, alter: -5, m: 5, w: -161 }),
  // Faustregel, belastbare Primaerquelle offen.
  aktivitaeten: Object.freeze([1.2, 1.375, 1.55, 1.725, 1.9]),
  // Belegt fuer Krafttraining bei Erwachsenen: Morton et al. 2018, PMID 28698222.
  proteinJeKg: 1.6,
  proteinMaximumJeKg: 2.2,
  // Faustregel, Quelle offen; keine medizinische Mindestzufuhr.
  fettJeKg: 0.8,
  // Belegt fuer Gewichtsverlust: Helms et al. 2014, PMID 24864135.
  // Dieselbe Spanne fuer Aufbau ist eine UNBELEGTE Produktannahme.
  rateMin: 0.5,
  rateMax: 1,
  // Faustregel, Primaerquelle offen; statische Naeherung, keine Gewichtsprognose.
  kcalJeKg: 7700,
  // Allgemeine Atwater-Faktoren: EU 1169/2011, Anhang XIV; keine Praezisionsmessung.
  energie: Object.freeze({ protein: 4, fett: 9, kohlenhydrate: 4 }),
  // Produktregel aus Auftrag/Quellen-Fachlogik, keine klinische Altersgrenze.
  abnehmenAb: 18,
  // UNBELEGT: technische Eingabegrenzen, keine Aussagen ueber gesunde Koerpermasse.
  grenzen: Object.freeze({
    alterMin: 10,
    alterMax: 120,
    kgMin: 20,
    kgMax: 400,
    cmMin: 100,
    cmMax: 250,
  }),
  // Darstellung laut Auftrag. Es existiert KEINE feste kcal-Untergrenze.
  kcalRundung: 50,
  tageJeWoche: 7,
  prozent: 100,
});

// Die drei erlaubten Ziele.
const ziele = ['abnehmen', 'halten', 'aufbauen'];
const basisLeer: Herleitung = {
  formel: '',
  bmrKcal: null,
  tdeeKcal: null,
  rateProzent: null,
  gewichtKg: null,
};
// Zwei Helfer, damit jede Rechnung ihr Resultat in derselben Form zurueckgibt.
function ok<T>(wert: T, herleitung: Partial<Herleitung> = {}): Ok<T> {
  return { status: 'ok', wert, herleitung: { ...basisLeer, ...herleitung } };
}
function fehler(
  status: FehlerStatus,
  meldung: string,
  herleitung: Partial<Herleitung> = {},
  extra: Pick<Fehler, 'hoechsteRateProzent' | 'rateInSpanne'> = {},
): Fehler {
  return { status, meldung, herleitung: { ...basisLeer, ...herleitung }, ...extra };
}
// Prueft: Ist der Wert eine Zahl zwischen min und max?
function imBereich(wert: unknown, min: number, max: number): wert is number {
  return Number.isFinite(wert) && (wert as number) >= min && (wert as number) <= max;
}

// Prueft, ob ein Datum wirklich existiert, auch mit Schaltjahren. Der 30.02. faellt durch.
export function datumPruefen(
  datum: unknown,
): Ergebnis<{ jahr: number; monat: number; tag: number }> {
  if (typeof datum !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(datum))
    return fehler('datum_ungueltig', 'Ein gültiges Datum ist erforderlich.');
  const [jahr, monat, tag] = datum.split('-').map(Number);
  const schaltjahr = jahr % 4 === 0 && (jahr % 100 !== 0 || jahr % 400 === 0);
  const tage = [31, schaltjahr ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (jahr < 1 || monat < 1 || monat > 12 || tag < 1 || tag > tage[monat - 1])
    return fehler('datum_ungueltig', 'Das Datum existiert nicht.');
  return ok({ jahr, monat, tag }, { formel: 'Gregorianischer Kalender' });
}

// Berechnet das Alter am Stichtag. War der Geburtstag noch nicht, zaehlt ein Jahr weniger.
export function alterBerechnen(geburtsdatum: string, stichtag: string): Ergebnis<number> {
  const geburt = datumPruefen(geburtsdatum);
  const heute = datumPruefen(stichtag);
  if (geburt.status !== 'ok') return geburt;
  if (heute.status !== 'ok') return heute;
  if (geburtsdatum > stichtag)
    return fehler('geburt_in_zukunft', 'Das Geburtsdatum liegt nach dem Stichtag.');
  const alter =
    heute.wert.jahr - geburt.wert.jahr - (stichtag.slice(5) < geburtsdatum.slice(5) ? 1 : 0);
  if (!imBereich(alter, REGELN.grenzen.alterMin, REGELN.grenzen.alterMax))
    return fehler(
      'alter_unplausibel',
      `Das unterstützte Eingabealter liegt zwischen ${REGELN.grenzen.alterMin} und ${REGELN.grenzen.alterMax} Jahren.`,
    );
  return ok(alter, { formel: 'Vollendete Lebensjahre am Stichtag', geburtsdatum, stichtag, alter });
}

// Prueft das Ziel. Unter 18 Jahren gibt es kein Abnehmziel.
export function zielPruefen(ziel: string, alter: unknown): Ergebnis<string> {
  if (
    !Number.isInteger(alter) ||
    !imBereich(alter, REGELN.grenzen.alterMin, REGELN.grenzen.alterMax)
  )
    return fehler('alter_unplausibel', 'Das Alter ist ungültig.');
  if (!ziele.includes(ziel))
    return fehler('ziel_unbekannt', 'Wähle halten, abnehmen oder aufbauen.');
  if (alter < REGELN.abnehmenAb && ziel === 'abnehmen')
    return fehler(
      'ziel_altersgrenze',
      'Unter 18 Jahren ist kein Abnehmziel verfügbar. Halten und Aufbauen bleiben wählbar.',
    );
  return ok(ziel, { formel: 'Unter 18 kein Abnehmziel', alter, ziel });
}

// Grundumsatz: so viele Kalorien braucht der Koerper pro Tag in Ruhe.
// Formel von Mifflin-St Jeor: 10 x kg + 6.25 x cm - 5 x Alter, dann +5 (m) oder -161 (w).
export function grundumsatzBerechnen(angaben: {
  geschlecht: string;
  gewichtKg: number | null;
  groesseCm: number | null;
  geburtsdatum: string;
  stichtag: string;
}): Ergebnis<number> {
  if (!angaben || typeof angaben !== 'object')
    return fehler('angaben_fehlen', 'Körperdaten fehlen.');
  const { geschlecht, gewichtKg, groesseCm, geburtsdatum, stichtag } = angaben;
  if (geschlecht !== 'm' && geschlecht !== 'w')
    return fehler('geschlecht_ungueltig', 'Wähle die Formelvariante männlich oder weiblich.');
  if (!imBereich(gewichtKg, REGELN.grenzen.kgMin, REGELN.grenzen.kgMax))
    return fehler('gewicht_unplausibel', 'Das Gewicht liegt ausserhalb der Eingabegrenzen.');
  if (!imBereich(groesseCm, REGELN.grenzen.cmMin, REGELN.grenzen.cmMax))
    return fehler('groesse_unplausibel', 'Die Körpergrösse liegt ausserhalb der Eingabegrenzen.');
  const alter = alterBerechnen(geburtsdatum, stichtag);
  if (alter.status !== 'ok') return alter;
  const m = REGELN.mifflin;
  const bmrKcal = m.kg * gewichtKg + m.cm * groesseCm + m.alter * alter.wert + m[geschlecht];
  const herleitung = {
    ...alter.herleitung,
    formel: 'Mifflin-St Jeor',
    rechnung: `${m.kg} × ${gewichtKg} + ${m.cm} × ${groesseCm} − ${-m.alter} × ${alter.wert} ${m[geschlecht] < 0 ? '−' : '+'} ${Math.abs(m[geschlecht])}`,
    bmrKcal,
    gewichtKg,
    groesseCm,
    geschlecht,
  };
  if (bmrKcal <= 0)
    return fehler(
      'grundumsatz_unplausibel',
      'Aus diesen Angaben ergibt sich kein plausibler Grundumsatz.',
      herleitung,
    );
  return ok(bmrKcal, herleitung);
}

// Gesamtumsatz: Grundumsatz mal Aktivitaetsfaktor, also der Verbrauch im Alltag.
export function gesamtumsatzBerechnen(bmrKcal: unknown, aktivitaet: number): Ergebnis<number> {
  if (!Number.isFinite(bmrKcal) || (bmrKcal as number) <= 0)
    return fehler('grundumsatz_unplausibel', 'Ein positiver Grundumsatz ist erforderlich.');
  if (!REGELN.aktivitaeten.includes(aktivitaet))
    return fehler('aktivitaet_ungueltig', 'Wähle eine Aktivitätsstufe.');
  const tdeeKcal = (bmrKcal as number) * aktivitaet;
  if (!Number.isFinite(tdeeKcal))
    return fehler('gesamtumsatz_unplausibel', 'Der Gesamtumsatz ist nicht darstellbar.');
  return ok(tdeeKcal, {
    formel: 'Grundumsatz × Aktivitätsfaktor',
    bmrKcal: bmrKcal as number,
    tdeeKcal,
    aktivitaet,
  });
}

// Verteilt die Kalorien: Protein und Fett nach Koerpergewicht, der Rest sind Kohlenhydrate.
export function makrosBerechnen(kcal: number, gewichtKg: unknown): Ergebnis<Makros> {
  if (
    !Number.isFinite(kcal) ||
    kcal <= 0 ||
    !imBereich(gewichtKg, REGELN.grenzen.kgMin, REGELN.grenzen.kgMax)
  )
    return fehler(
      'makro_eingabe_ungueltig',
      'Positive Kalorien und ein plausibles Gewicht sind erforderlich.',
    );
  const proteinG = REGELN.proteinJeKg * gewichtKg;
  const fettG = REGELN.fettJeKg * gewichtKg;
  const ankerKcal = proteinG * REGELN.energie.protein + fettG * REGELN.energie.fett;
  const herleitung = {
    formel: 'Protein und Fett je kg; verbleibende Energie / 4 als Kohlenhydrate',
    gewichtKg,
    ankerKcal,
    kcal,
  };
  if (kcal < ankerKcal)
    return fehler(
      'makroziel_ungueltig',
      'Protein und Fett überschreiten allein den Kalorienrahmen. Es gibt kein gültiges Makroziel.',
      herleitung,
    );
  return ok(
    { proteinG, fettG, kohlenhydrateG: (kcal - ankerKcal) / REGELN.energie.kohlenhydrate },
    herleitung,
  );
}

// Zielkalorien: Gesamtumsatz minus Defizit (abnehmen) oder plus Zuschlag (aufbauen).
export function zielkalorienBerechnen(angaben: {
  tdeeKcal: number;
  gewichtKg: unknown;
  ziel: string;
  alter: unknown;
  rateProzent: unknown;
}): Ergebnis<number> {
  if (!angaben || typeof angaben !== 'object')
    return fehler('angaben_fehlen', 'Zielangaben fehlen.');
  const { tdeeKcal, gewichtKg, ziel, alter, rateProzent } = angaben;
  const erlaubt = zielPruefen(ziel, alter);
  if (erlaubt.status !== 'ok') return erlaubt;
  if (
    !Number.isFinite(tdeeKcal) ||
    tdeeKcal <= 0 ||
    !imBereich(gewichtKg, REGELN.grenzen.kgMin, REGELN.grenzen.kgMax)
  )
    return fehler('ziel_eingabe_ungueltig', 'Gesamtumsatz oder Gewicht ist ungültig.');
  if (ziel !== 'halten' && !imBereich(rateProzent, REGELN.rateMin, REGELN.rateMax))
    return fehler(
      'rate_ungueltig',
      `Die Rate muss zwischen ${REGELN.rateMin} und ${REGELN.rateMax} Prozent pro Woche liegen.`,
    );
  const rate = ziel === 'halten' ? 0 : (rateProzent as number);
  // Wie viele kg pro Woche? Daraus folgt, wie viele kcal pro Tag dazukommen oder wegfallen.
  const kgJeWoche = (gewichtKg * rate) / REGELN.prozent;
  const aenderungKcal = (kgJeWoche * REGELN.kcalJeKg) / REGELN.tageJeWoche;
  const kcal = tdeeKcal + (ziel === 'abnehmen' ? -aenderungKcal : aenderungKcal);
  // So viele kcal brauchen Protein und Fett allein. Das Ziel darf nicht darunter liegen.
  const ankerKcal =
    gewichtKg *
    (REGELN.proteinJeKg * REGELN.energie.protein + REGELN.fettJeKg * REGELN.energie.fett);
  const rechnerischeRate =
    ((tdeeKcal - ankerKcal) * REGELN.tageJeWoche * REGELN.prozent) / (gewichtKg * REGELN.kcalJeKg);
  // Abwaerts auf sechs Dezimalstellen: Rueckgabe bleibt beim erneuten Einsetzen gueltig.
  const hoechsteRateProzent =
    rechnerischeRate >= 0
      ? Math.floor(Math.min(REGELN.rateMax, rechnerischeRate) * 1e6) / 1e6
      : null;
  const herleitung = {
    formel: 'Gesamtumsatz ± (Gewicht × Rate / 100 × kcal je kg / 7)',
    tdeeKcal,
    gewichtKg,
    rateProzent: rate,
    ziel,
    kgJeWoche,
    aenderungKcal,
    ankerKcal,
    kcal,
  };
  if (!Number.isFinite(kcal))
    return fehler('ziel_unplausibel', 'Die Zielkalorien sind nicht darstellbar.', herleitung);
  if (kcal < ankerKcal || kcal <= 0)
    return fehler(
      'makroziel_ungueltig',
      ziel === 'abnehmen'
        ? 'Das gewählte Tempo ist zu hoch. Protein und Fett überschreiten den Kalorienrahmen; es gibt kein gültiges Makroziel.'
        : 'Protein und Fett überschreiten den Kalorienrahmen; es gibt kein gültiges Makroziel.',
      herleitung,
      {
        hoechsteRateProzent,
        rateInSpanne: hoechsteRateProzent !== null && hoechsteRateProzent >= REGELN.rateMin,
      },
    );
  return ok(kcal, herleitung);
}

// Prueft das ganze Profil. Der erste Fehler wird sofort gemeldet.
export function profilPruefen(profil: Profil | null, stichtag: string): Ergebnis<Profil> {
  if (!profil || typeof profil !== 'object')
    return fehler('profil_fehlt', 'Erfasse zuerst deine Körperdaten.');
  const stichtagPruefung = datumPruefen(stichtag);
  if (stichtagPruefung.status !== 'ok') return stichtagPruefung;
  if (!Array.isArray(profil.gewichtsverlauf) || !profil.gewichtsverlauf.length)
    return fehler('gewicht_fehlt', 'Ein Gewichtseintrag ist erforderlich.');
  let vorher = '';
  for (const eintrag of profil.gewichtsverlauf) {
    if (
      !eintrag ||
      datumPruefen(eintrag.datum).status !== 'ok' ||
      eintrag.datum <= vorher ||
      !imBereich(eintrag.kg, REGELN.grenzen.kgMin, REGELN.grenzen.kgMax)
    )
      return fehler(
        'gewichtsverlauf_ungueltig',
        'Der Gewichtsverlauf muss gültige, eindeutig datierte und aufsteigende Einträge enthalten.',
      );
    vorher = eintrag.datum;
  }
  // Nimmt das letzte Gewicht, das am Stichtag schon bekannt war.
  const gewicht = profil.gewichtsverlauf.filter((eintrag) => eintrag.datum <= stichtag).at(-1);
  if (!gewicht)
    return fehler('gewicht_am_stichtag_fehlt', 'Für diesen Stichtag liegt noch kein Gewicht vor.');
  const bmr = grundumsatzBerechnen({ ...profil, gewichtKg: gewicht.kg, stichtag });
  if (bmr.status !== 'ok') return bmr;
  const erlaubt = zielPruefen(profil.ziel, bmr.herleitung.alter);
  if (erlaubt.status !== 'ok') return erlaubt;
  if (!REGELN.aktivitaeten.includes(profil.aktivitaet))
    return fehler('aktivitaet_ungueltig', 'Wähle eine Aktivitätsstufe.');
  const rate = profil.aenderungsrateProzent ?? REGELN.rateMin;
  if (!imBereich(rate, REGELN.rateMin, REGELN.rateMax))
    return fehler('rate_ungueltig', 'Die Änderungsrate liegt ausserhalb der Eingabegrenzen.');
  if (profil.hinweisBestaetigt !== true)
    return fehler('hinweis_offen', 'Bestätige den Hinweis zur Schätzung.');
  return ok(profil, bmr.herleitung);
}

// Die Hauptfunktion: Profil pruefen, dann Schritt fuer Schritt zum Tagesziel rechnen.
// Ablauf: Grundumsatz -> Gesamtumsatz -> Zielkalorien -> Makros.
export function zielBerechnen(profil: Profil | null, stichtag: string): ZielErgebnis {
  const eingabe = profilPruefen(profil, stichtag);
  if (eingabe.status !== 'ok') return eingabe;
  const geprueft = eingabe.wert;
  const b = eingabe.herleitung;
  const tdee = gesamtumsatzBerechnen(b.bmrKcal, geprueft.aktivitaet);
  if (tdee.status !== 'ok') return tdee;
  const ziel = zielkalorienBerechnen({
    tdeeKcal: tdee.wert,
    gewichtKg: b.gewichtKg,
    ziel: geprueft.ziel,
    alter: b.alter,
    rateProzent: geprueft.aenderungsrateProzent ?? REGELN.rateMin,
  });
  const herleitung: Herleitung = {
    ...b,
    ...tdee.herleitung,
    ...ziel.herleitung,
    formel: b.formel,
    bmrKcal: b.bmrKcal,
    rechnung: b.rechnung,
    aktivitaet: geprueft.aktivitaet,
  };
  if (ziel.status !== 'ok') return { ...ziel, herleitung };
  const makros = makrosBerechnen(ziel.wert, b.gewichtKg);
  if (makros.status !== 'ok') return { ...makros, herleitung };
  return ok(
    {
      kcal: ziel.wert,
      ...makros.wert,
      untergrenzeAktiv: false,
      basis: {
        bmrKcal: b.bmrKcal as number,
        tdeeKcal: tdee.wert,
        gewichtKg: b.gewichtKg as number,
      },
    },
    { ...herleitung, ankerKcal: makros.herleitung.ankerKcal },
  );
}
