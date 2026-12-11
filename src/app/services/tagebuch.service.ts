import { Injectable, signal } from '@angular/core';
import { datumPruefen, zielBerechnen } from '../lib/ernaehrung';
import { mengePruefen, produktPruefen } from '../lib/lebensmittel';
import { dokumentLaden, dokumentSpeichern, Speicherstatus } from '../lib/speicher';
import { speicherLesbar, speicherhinweis } from '../lib/speicherhinweis';
import { Aktion, Dokument, ProduktEingabe, Tag } from '../lib/typen';

// Verwaltet das Tagebuch: pro Tag eine Liste der erfassten Produkte.
// Eine einzige Instanz fuer die ganze App, damit alle Seiten dieselben Daten sehen.
@Injectable({ providedIn: 'root' })
export class TagebuchService {
  // Alle Tage. Der Schluessel ist das Datum, z. B. "2026-11-05".
  private readonly tageWert = signal<Record<string, Tag>>({});
  private readonly hinweisWert = signal('');

  // Nach aussen nur lesbar: Aendern geht nur ueber die Funktionen dieses Services.
  readonly tage = this.tageWert.asReadonly();
  readonly hinweis = this.hinweisWert.asReadonly();

  constructor() {
    this.tagebuchLaden();
  }

  // Liest die Tage aus dem Browser-Speicher (localStorage).
  tagebuchLaden() {
    const bestand = dokumentLaden();
    this.tageWert.set(bestand.dokument.tage);
    this.hinweisWert.set(speicherhinweis(bestand.status));
  }

  // Speichert das Dokument. Nur bei Erfolg wird auch die Anzeige aktualisiert.
  private schreiben(dokument: Dokument): Aktion {
    const ergebnis = dokumentSpeichern(dokument);
    this.hinweisWert.set(speicherhinweis(ergebnis.status));
    if (ergebnis.status !== Speicherstatus.gespeichert)
      return { status: ergebnis.status, meldung: this.hinweisWert() };
    this.tageWert.set(ergebnis.dokument.tage);
    return { status: 'ok' };
  }

  // Fuegt einem Tag ein Produkt mit Menge hinzu.
  // Zuerst wird alles geprueft, erst ganz am Schluss wird gespeichert.
  eintragHinzufuegen(
    datum: string,
    produkt: ProduktEingabe,
    mengeG: number | null,
    stichtag: string,
  ): Aktion {
    // Schritt 1: Produkt, Menge und Datum pruefen.
    const pruefung = produktPruefen(produkt);
    if (pruefung.status !== 'ok') return pruefung;
    const menge = mengePruefen(mengeG);
    if (menge.status !== 'ok') return menge;
    if (
      datumPruefen(datum).status !== 'ok' ||
      datumPruefen(stichtag).status !== 'ok' ||
      datum > stichtag
    )
      return { status: 'datum_ungueltig', meldung: 'Wähle heute oder einen vergangenen Tag.' };
    // Schritt 2: den aktuellen Stand aus dem Speicher holen.
    const bestand = dokumentLaden();
    if (!speicherLesbar(bestand.status))
      return { status: bestand.status, meldung: speicherhinweis(bestand.status) };
    let tag: Tag | undefined = bestand.dokument.tage[datum];
    if (tag && (!Array.isArray(tag.eintraege) || !tag.ziel))
      return {
        status: 'tag_ungueltig',
        meldung: 'Dieser gespeicherte Tag ist unlesbar und bleibt unverändert.',
      };
    // Neuer Tag: Das aktuelle Ziel wird fest mitgespeichert und aendert sich spaeter nicht.
    if (!tag) {
      // Auch rueckdatierte Erfassung verwendet das beim Erfassen gueltige Profil.
      // Ohne Profilhistorie duerfen wir kein damaliges Profil behaupten.
      const ziel = zielBerechnen(bestand.dokument.profil, stichtag);
      if (ziel.status !== 'ok') return ziel;
      tag = {
        datum,
        ziel: { ...ziel.wert, herleitung: ziel.herleitung, erfasstAm: stichtag },
        eintraege: [],
      };
    }
    // Schritt 3: Jeder Eintrag bekommt eine eindeutige Kennung, damit man ihn loeschen kann.
    let id: string;
    try {
      // randomUUID fehlt auf unverschluesselten LAN-Adressen. Zufallsbytes sind
      // dort trotzdem verfuegbar; 128 Bit dienen nur der Eintragsidentifikation.
      id = globalThis.crypto.randomUUID
        ? globalThis.crypto.randomUUID()
        : Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), (wert) =>
            wert.toString(16).padStart(2, '0'),
          ).join('');
    } catch {
      return {
        status: 'kennung_nicht_verfuegbar',
        meldung:
          'Der Browser kann keine Eintragskennung erzeugen. Die Erfassung wurde nicht gespeichert.',
      };
    }
    // Schritt 4: den neuen Eintrag zusammenbauen.
    const eintrag = {
      ...pruefung.wert,
      id,
      zeit: new Date().toISOString(),
      mengeG: menge.wert,
    };
    // Schritt 5: speichern. Die ... kopieren die Daten, statt das Original zu veraendern.
    return this.schreiben({
      ...bestand.dokument,
      tage: {
        ...bestand.dokument.tage,
        [datum]: { ...tag, eintraege: [...tag.eintraege, eintrag] },
      },
    });
  }

  // Loescht einen Eintrag: Die anderen bleiben (filter), das Ziel des Tages auch.
  eintragLoeschen(datum: string, id: string): Aktion {
    if (datumPruefen(datum).status !== 'ok' || typeof id !== 'string')
      return { status: 'eintrag_ungueltig', meldung: 'Der Eintrag ist ungültig.' };
    const bestand = dokumentLaden();
    if (!speicherLesbar(bestand.status))
      return { status: bestand.status, meldung: speicherhinweis(bestand.status) };
    const tag = bestand.dokument.tage[datum];
    if (
      !tag ||
      !Array.isArray(tag.eintraege) ||
      !tag.eintraege.some((eintrag) => eintrag.id === id)
    )
      return {
        status: 'eintrag_fehlt',
        meldung: 'Der Eintrag ist nicht mehr vorhanden. Lade den Verlauf neu.',
      };
    // Auch nach dem letzten Loeschen bleibt die Ziel-Momentaufnahme erhalten.
    return this.schreiben({
      ...bestand.dokument,
      tage: {
        ...bestand.dokument.tage,
        [datum]: { ...tag, eintraege: tag.eintraege.filter((eintrag) => eintrag.id !== id) },
      },
    });
  }
}
