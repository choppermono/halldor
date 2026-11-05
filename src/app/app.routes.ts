import { Routes } from '@angular/router';
import { Heute } from './views/heute';
import { Onboarding } from './views/onboarding';
import { Profil } from './views/profil';
import { ProduktBestaetigen } from './views/produkt-bestaetigen';

export const routes: Routes = [
  { path: '', component: Heute, pathMatch: 'full', title: 'Heute · Trackify' },
  { path: 'profil', component: Profil, title: 'Profil · Trackify' },
  // Die Scanner-Bibliothek ist der groesste Brocken und laedt erst hier.
  {
    path: 'scan',
    loadComponent: () => import('./views/scan').then((modul) => modul.Scan),
    title: 'Barcode scannen · Trackify',
  },
  { path: 'onboarding', component: Onboarding, title: 'Einrichtung · Trackify' },
  { path: 'produkt', component: ProduktBestaetigen, title: 'Produkt erfassen · Trackify' },
  { path: '**', redirectTo: '' },
];
