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
  RouteReuseStrategy,
  withComponentInputBinding,
  withInMemoryScrolling,
  withNavigationErrorHandler,
} from '@angular/router';
import { App } from './app/app';
import { routes, toNotFound } from './app/app.routes';
import { Notes } from './app/core/notes';
import { SamePage } from './app/core/same-page';
import { UnexpectedErrors } from './app/core/unexpected-errors';

bootstrapApplication(App, {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: ErrorHandler, useExisting: UnexpectedErrors },
    // Without this line the page tells the Worker nothing about a visit.
    provideAppInitializer(() => inject(Notes).start()),
    provideHttpClient(),
    provideRouter(
      routes,
      withComponentInputBinding(),
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled' }),
      withNavigationErrorHandler(toNotFound),
    ),
    { provide: RouteReuseStrategy, useClass: SamePage },
  ],
}).catch((error) => console.error(error));
