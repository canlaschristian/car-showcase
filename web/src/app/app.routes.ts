import { Routes } from '@angular/router';
import { NotFound } from './core/not-found';
import { CarPage } from './features/car/car-page';
import { Configurator } from './features/configurator/configurator';
import { Credits } from './features/credits/credits';
import { Hall } from './features/hall/hall';
import { SavedBuild } from './features/saved-build/saved-build';

/** The address decides where the visitor is (section 2.3 of PLAN.md). */
export const routes: Routes = [
  // Until the opening of milestone 9 the visitor starts in the hall.
  { path: '', redirectTo: 'hall', pathMatch: 'full' },
  { path: 'hall', component: Hall, title: 'The hall · Longhall' },
  { path: 'cars/:slug', component: CarPage },
  { path: 'cars/:slug/configure', component: Configurator },
  { path: 'b/:code', component: SavedBuild, title: 'A saved build · Longhall' },
  { path: 'credits', component: Credits, title: 'Credits · Longhall' },
  { path: '**', component: NotFound, title: 'Longhall' },
];
