import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Place, PlaceOfPage } from './place';

/** Opens a page that is wherever the test puts it, for the tests that open none of the site. */
export function openPageAt(place: PlaceOfPage = null): WritableSignal<PlaceOfPage> {
  const says = signal(place);
  TestBed.runInInjectionContext(() => TestBed.inject(Place).leadTo(says));
  return says;
}
