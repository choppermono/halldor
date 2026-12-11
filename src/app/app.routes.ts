import { Routes } from '@angular/router';
import { Heute } from './views/heute';
import { Onboarding } from './views/onboarding';
import { Profil } from './views/profil';
import { ProduktBestaetigen } from './views/produkt-bestaetigen';
import { Training } from './views/training';

// Welche Adresse zeigt welche Seite? Jede Route ist ein Bildschirm der App.
export const routes: Routes = [
  { path: '', component: Heute, pathMatch: 'full', title: 'Heute · Trackify' },
  { path: 'training', component: Training, title: 'Training · Trackify' },
  { path: 'profil', component: Profil, title: 'Profil · Trackify' },
  // Die Scanner-Bibliothek ist der groesste Brocken und laedt erst hier.
  {
    path: 'scan',
    loadComponent: () => import('./views/scan').then((modul) => modul.Scan),
    title: 'Barcode scannen · Trackify',
  },
  { path: 'onboarding', component: Onboarding, title: 'Einrichtung · Trackify' },
  { path: 'produkt', component: ProduktBestaetigen, title: 'Produkt erfassen · Trackify' },
  // Unbekannte Adressen fuehren zurueck auf die Startseite.
  { path: '**', redirectTo: '' },
];
