import { Injectable, signal } from '@angular/core';
import { profilPruefen } from '../lib/ernaehrung';
import { dokumentLaden, dokumentSpeichern, Speicherstatus } from '../lib/speicher';
import { speicherLesbar, speicherhinweis } from '../lib/speicherhinweis';
import { Aktion, Profil } from '../lib/typen';

// Verwaltet das Profil: laden, pruefen, speichern.
// Ein Service haelt Daten und Logik, die mehrere Seiten gemeinsam brauchen.
// providedIn: 'root' heisst: eine einzige Instanz fuer die ganze App, damit alle
// Seiten dasselbe Profil sehen.
@Injectable({ providedIn: 'root' })
export class ProfilService {
  // Private Signals: Nur dieser Service darf die Werte aendern.
  private readonly profilWert = signal<Profil | null>(null);
  private readonly hinweisWert = signal('');
  // Das Profil als Text beim letzten Laden. So faellt auf, wenn ein anderer Tab es aendert.
  private geladenerProfiltext = 'null';

  // Die Seiten bekommen nur eine Lesefassung und koennen hier nichts veraendern.
  readonly profil = this.profilWert.asReadonly();
  readonly hinweis = this.hinweisWert.asReadonly();

  constructor() {
    this.profilLaden();
  }

  // Liest das Profil aus dem Browser-Speicher und setzt einen Hinweis bei Speicherproblemen.
  profilLaden() {
    const bestand = dokumentLaden();
    this.profilWert.set(bestand.dokument.profil);
    this.geladenerProfiltext = JSON.stringify(bestand.dokument.profil);
    this.hinweisWert.set(speicherhinweis(bestand.status));
  }

  // Speichert nach drei Pruefungen: Angaben gueltig? Speicher lesbar? Stand noch aktuell?
  profilSpeichern(profil: Profil, stichtag: string): Aktion {
    const pruefung = profilPruefen(profil, stichtag);
    if (pruefung.status !== 'ok') return pruefung;
    const bestand = dokumentLaden();
    if (!speicherLesbar(bestand.status))
      return { status: bestand.status, meldung: speicherhinweis(bestand.status) };
    if (JSON.stringify(bestand.dokument.profil) !== this.geladenerProfiltext)
      return {
        status: Speicherstatus.veralteterStand,
        meldung: speicherhinweis(Speicherstatus.veralteterStand),
      };
    // Nur das Profil wird ersetzt, alle anderen Daten bleiben gleich.
    const ergebnis = dokumentSpeichern({
      ...bestand.dokument,
      profil: JSON.parse(JSON.stringify(profil)),
    });
    this.hinweisWert.set(speicherhinweis(ergebnis.status));
    if (ergebnis.status !== Speicherstatus.gespeichert)
      return { status: ergebnis.status, meldung: this.hinweisWert() };
    this.profilWert.set(ergebnis.dokument.profil);
    this.geladenerProfiltext = JSON.stringify(ergebnis.dokument.profil);
    return { status: 'ok' };
  }
}
