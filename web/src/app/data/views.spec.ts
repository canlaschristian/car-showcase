import { catalogue, VIEWS } from './catalogue.testing';
import { firstViewOf, viewOf } from './views';

describe('the views of a car', () => {
  const [porsche] = catalogue.cars;

  it('become what the engine takes, without the words of their buttons', () => {
    expect(viewOf(porsche, 'side')).toEqual({
      code: 'side',
      azimuthDeg: 0,
      elevationDeg: 4,
      distanceM: 7,
      targetHeightM: 1.1,
      fovDeg: 42,
    });
  });

  it('know no view that the car does not have', () => {
    expect(viewOf(porsche, 'underneath')).toBeUndefined();
  });

  it('begin with the view in which a visitor arrives, the first of the database', () => {
    expect(firstViewOf(porsche)?.code).toBe(VIEWS[0].code);
    expect(firstViewOf({ ...porsche, views: [] })).toBeUndefined();
  });
});
