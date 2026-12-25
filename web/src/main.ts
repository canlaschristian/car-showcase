import { provideHttpClient } from '@angular/common/http';
import {
  ErrorHandler,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import {
  provideRouter,
  withComponentInputBinding,
  withInMemoryScrolling,
  withNavigationErrorHandler,
} from '@angular/router';
import { App } from './app/app';
import { routes, toNotFound } from './app/app.routes';
import { Notes } from './app/core/notes';
import { UnexpectedErrors } from './app/core/unexpected-errors';

bootstrapApplication(App, {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: ErrorHandler, useExisting: UnexpectedErrors },
    // Without this line nothing is counted, and nobody hears of a failure (docs/runbook.md).
    provideAppInitializer(() => inject(Notes).start()),
    provideHttpClient(),
    provideRouter(
      routes,
      withComponentInputBinding(),
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled' }),
      withNavigationErrorHandler(toNotFound),
    ),
  ],
}).catch((error) => console.error(error));
