import { inject } from '@angular/core';
import { CanActivateFn, NavigationError, RedirectCommand, Router, Routes } from '@angular/router';
import { NotFound } from './core/not-found';
import { Visits } from './data/visits';
import { About } from './features/about/about';
import { CarPage } from './features/car/car-page';
import { Credits } from './features/credits/credits';
import { Entrance } from './features/entrance/entrance';
import { Hall } from './features/hall/hall';
import { PaintRows } from './features/paint-rows/paint-rows';
import { SavedBuild } from './features/saved-build/saved-build';

/**
 * Whoever has been in the hall before starts there, when they come to the site. Within the site the address of the
 * street leads to the street, for them too.
 */
const startsInTheHallAgain: CanActivateFn = ({ queryParams }) => {
  const router = inject(Router);
  return router.navigated || !inject(Visits).beenInTheHall()
    ? true
    : router.createUrlTree(['/hall'], { queryParams });
};

/** The router's number for an address that fits no route, NG04002. */
const FITS_NO_ROUTE = 4002;

/**
 * Leads an address that the router cannot read, such as "/hall(menu:cars)", to the page for an unknown address. It stays
 * in the address bar. Every other error of a navigation is a mistake of the page, and goes on to UnexpectedErrors.
 */
export const toNotFound = ({ error }: NavigationError): RedirectCommand | undefined =>
  (error as { code?: number } | null)?.code === FITS_NO_ROUTE
    ? new RedirectCommand(inject(Router).parseUrl('/unknown'), { skipLocationChange: true })
    : undefined;

/** The address decides where the visitor is (section 2.3 of PLAN.md). */
export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    component: Entrance,
    canActivate: [startsInTheHallAgain],
    title: 'Longhall',
  },
  { path: 'hall', component: Hall, title: 'The hall · Longhall' },
  { path: 'cars/:slug', component: CarPage },
  { path: 'cars/:slug/configure', component: CarPage },
  { path: 'b/:code', component: SavedBuild, title: 'A car made for you · Longhall' },
  { path: 'about', component: About, title: 'How it works · Longhall' },
  { path: 'about/rows', component: PaintRows, title: 'Change a row · Longhall' },
  { path: 'credits', component: Credits, title: 'Credits · Longhall' },
  { path: '**', component: NotFound, title: 'Not found · Longhall' },
];
