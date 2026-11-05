import { Injectable, signal } from '@angular/core';
import { datumPruefen, zielBerechnen } from '../lib/ernaehrung';
import { mengePruefen, produktPruefen } from '../lib/lebensmittel';
import { dokumentLaden, dokumentSpeichern, Speicherstatus } from '../lib/speicher';
import { speicherLesbar, speicherhinweis } from '../lib/speicherhinweis';
import { Aktion, Dokument, ProduktEingabe, Tag } from '../lib/typen';

@Injectable({ providedIn: 'root' })
export class TagebuchService {
  private readonly tageWert = signal<Record<string, Tag>>({});
  private readonly hinweisWert = signal('');

  readonly tage = this.tageWert.asReadonly();
  readonly hinweis = this.hinweisWert.asReadonly();

  constructor() {
    this.tagebuchLaden();
  }

  tagebuchLaden() {
    const bestand = dokumentLaden();
    this.tageWert.set(bestand.dokument.tage);
    this.hinweisWert.set(speicherhinweis(bestand.status));
  }

  private schreiben(dokument: Dokument): Aktion {
    const ergebnis = dokumentSpeichern(dokument);
    this.hinweisWert.set(speicherhinweis(ergebnis.status));
    if (ergebnis.status !== Speicherstatus.gespeichert)
      return { status: ergebnis.status, meldung: this.hinweisWert() };
    this.tageWert.set(ergebnis.dokument.tage);
    return { status: 'ok' };
  }

  eintragHinzufuegen(
    datum: string,
    produkt: ProduktEingabe,
    mengeG: number | null,
    stichtag: string,
  ): Aktion {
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
    const bestand = dokumentLaden();
    if (!speicherLesbar(bestand.status))
      return { status: bestand.status, meldung: speicherhinweis(bestand.status) };
    let tag: Tag | undefined = bestand.dokument.tage[datum];
    if (tag && (!Array.isArray(tag.eintraege) || !tag.ziel))
      return {
        status: 'tag_ungueltig',
        meldung: 'Dieser gespeicherte Tag ist unlesbar und bleibt unverändert.',
      };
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
    const eintrag = {
      ...pruefung.wert,
      id,
      zeit: new Date().toISOString(),
      mengeG: menge.wert,
    };
    return this.schreiben({
      ...bestand.dokument,
      tage: {
        ...bestand.dokument.tage,
        [datum]: { ...tag, eintraege: [...tag.eintraege, eintrag] },
      },
    });
  }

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
