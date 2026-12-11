import { Component, inject } from '@angular/core';
import { ProfilFormular } from '../components/profil-formular';
import { ProfilService } from '../services/profil.service';

// Profilseite: dasselbe Formular wie bei der Einrichtung, hier zum Aendern der Daten.
@Component({
  selector: 'app-profil',
  imports: [ProfilFormular],
  template: `<section class="ansicht profil" aria-labelledby="profil-titel">
    <p class="system-label seitenrubrik">Dein Dossier / Profil</p>
    <h1 id="profil-titel">Profil.</h1>
    <p class="profil-einleitung">Körperdaten und Rechenweg.</p>
    <app-profil-formular />
  </section>`,
  styles: `
    :host {
      display: contents;
    }
    .profil h1 {
      margin-bottom: var(--a-3);
    }
    .profil-einleitung {
      margin: 0 0 var(--a-12);
      color: var(--farbe-text-leise);
      font-size: var(--t-basis);
      line-height: var(--t-basis-zh);
    }
  `,
})
export class Profil {
  // Profil frisch aus dem Speicher laden.
  constructor() {
    inject(ProfilService).profilLaden();
  }
}
