import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app/app';
import { appConfig } from './app/app.config';

// Startpunkt der App: Angular startet hier die Hauptkomponente App.
// Geht beim Start etwas schief, steht der Fehler in der Browserkonsole.
bootstrapApplication(App, appConfig).catch((fehler) => console.error(fehler));
