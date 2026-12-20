import audi from '../../../../api/src/Showroom.Api/Data/Seed/cars/audi-r8-2015.json';
import bmw from '../../../../api/src/Showroom.Api/Data/Seed/cars/bmw-m3-1986.json';
import lancia from '../../../../api/src/Showroom.Api/Data/Seed/cars/lancia-delta-integrale-1993.json';
import mazda from '../../../../api/src/Showroom.Api/Data/Seed/cars/mazda-rx7-1992.json';
import porsche from '../../../../api/src/Showroom.Api/Data/Seed/cars/porsche-911-turbo-1975.json';
import { VIEWS } from './camera.testing';

describe('the five views that the tests of the camera use', () => {
  // The tests of clearance.spec.ts keep the camera out of walls and cars for these views, so they must be the
  // views of the seed files, which the database and the page get.
  it('are the views of every car in the seed files', () => {
    for (const car of [porsche, bmw, mazda, audi, lancia]) {
      // The label is text for the visitor, which the camera does not use.
      const views = car.views.map((view) => ({ ...view, label: undefined }));
      expect(views, car.slug).toEqual(VIEWS);
    }
  });
});
