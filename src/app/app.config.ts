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

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      withViewTransitions({
        skipInitialTransition: true,
        onViewTransitionCreated: uebergangPruefen,
      }),
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled', anchorScrolling: 'enabled' }),
    ),
  ],
};
