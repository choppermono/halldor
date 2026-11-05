import { Injectable, signal } from '@angular/core';
import { profilPruefen } from '../lib/ernaehrung';
import { dokumentLaden, dokumentSpeichern, Speicherstatus } from '../lib/speicher';
import { speicherLesbar, speicherhinweis } from '../lib/speicherhinweis';
import { Aktion, Profil } from '../lib/typen';

// providedIn: 'root' heisst: eine einzige Instanz fuer die ganze App, damit alle
// Seiten dasselbe Profil sehen.
@Injectable({ providedIn: 'root' })
export class ProfilService {
  private readonly profilWert = signal<Profil | null>(null);
  private readonly hinweisWert = signal('');
  private geladenerProfiltext = 'null';

  readonly profil = this.profilWert.asReadonly();
  readonly hinweis = this.hinweisWert.asReadonly();

  constructor() {
    this.profilLaden();
  }

  profilLaden() {
    const bestand = dokumentLaden();
    this.profilWert.set(bestand.dokument.profil);
    this.geladenerProfiltext = JSON.stringify(bestand.dokument.profil);
    this.hinweisWert.set(speicherhinweis(bestand.status));
  }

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
