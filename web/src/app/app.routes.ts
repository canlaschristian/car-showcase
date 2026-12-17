import { Routes } from '@angular/router';
import { NotFound } from './core/not-found';
import { CarList } from './features/car-list/car-list';
import { Configurator } from './features/configurator/configurator';

export const routes: Routes = [
  { path: '', component: CarList, title: 'Longhall' },
  { path: 'cars/:slug/configure', component: Configurator },
  { path: '**', component: NotFound, title: 'Longhall' },
];
