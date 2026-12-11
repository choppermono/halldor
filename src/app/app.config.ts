import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import {
  provideRouter,
  ViewTransitionInfo,
  withInMemoryScrolling,
  withViewTransitions,
} from '@angular/router';
import { routes } from './app.routes';

// Ein Datumswechsel bleibt auf derselben Seite, dort soll nichts seitlich gleiten.
function uebergangPruefen({ transition, from, to }: ViewTransitionInfo) {
  if (from.firstChild?.routeConfig !== to.firstChild?.routeConfig) return;
  const wurzel = document.documentElement;
  wurzel.classList.add('ohne-uebergang');
  transition.finished.finally(() => wurzel.classList.remove('ohne-uebergang'));
}

// Grundeinstellungen der App. main.ts gibt sie beim Start mit.
export const appConfig: ApplicationConfig = {
  providers: [
    // Leitet unbehandelte Fehler im Browser an Angular weiter.
    provideBrowserGlobalErrorListeners(),
    // Der Router zeigt je nach Adresse die passende Seite an.
    provideRouter(
      routes,
      // Weicher Uebergang beim Seitenwechsel, aber nicht beim ersten Laden.
      withViewTransitions({
        skipInitialTransition: true,
        onViewTransitionCreated: uebergangPruefen,
      }),
      // Beim Zurueckgehen springt die Seite an die alte Scrollposition.
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled', anchorScrolling: 'enabled' }),
    ),
  ],
};
