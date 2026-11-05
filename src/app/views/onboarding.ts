import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ProfilFormular } from '../components/profil-formular';
import { ProfilService } from '../services/profil.service';

// Einrichtung beim ersten Start: zeigt das Profil-Formular, danach geht es zur Startseite.
@Component({
  selector: 'app-onboarding',
  imports: [ProfilFormular],
  template: `<section class="ansicht">
    <p class="system-label seitenrubrik">Ernährung / Einrichtung</p>
    <h1>Deine Basis.</h1>
    <p class="einleitung">Körperdaten eingeben. Schätzung prüfen. Tagesziel festhalten.</p>
    <app-profil-formular onboarding (gespeichert)="zurHeuteSeite()" />
  </section>`,
  styles: ':host { display: contents; }',
})
export class Onboarding {
  private readonly router = inject(Router);

  // Profil frisch aus dem Speicher laden.
  constructor() {
    inject(ProfilService).profilLaden();
  }

  zurHeuteSeite() {
    this.router.navigate(['/']);
  }
}
