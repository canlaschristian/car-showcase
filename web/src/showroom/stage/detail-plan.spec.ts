import { Details, planDetails } from './detail-plan';

describe('planDetails', () => {
  const cars = [1, 2, 3, 4, 5];
  const nothing: Details = { there: [], old: [], coming: [], failed: [] };
  /** Lets everything that is planned happen, until nothing more is, and says in which order the models came. */
  const visit = (stop: number, there: number[]) => {
    const came: number[] = [];
    for (let round = 0; round < 10; round++) {
      const plan = planDetails(stop, cars, { ...nothing, there }, true);
      came.push(...plan.fetch);
      there = [...there, ...plan.fetch].filter((position) => !plan.free.includes(position));
      if (plan.fetch.length + plan.free.length === 0) break;
    }
    return { came, there: there.sort() };
  };

  it('fetches the detailed model of the car that the visitor heads for at once, also while the camera moves', () => {
    expect(planDetails(3, cars, nothing, false)).toEqual({ fetch: [3], cancel: [], free: [] });
  });

  it('fetches those of its neighbours only when the hall is quiet, one after another, first the one further in', () => {
    const there = { ...nothing, there: [3] };

    expect(planDetails(3, cars, there, false).fetch).toEqual([]);
    expect(planDetails(3, cars, there, true).fetch).toEqual([4]);
    expect(planDetails(3, cars, { ...there, coming: [4] }, true).fetch).toEqual([]);
    expect(planDetails(3, cars, { ...nothing, there: [3, 4] }, true).fetch).toEqual([2]);
  });

  it('gives up what is on its way for a car that is no neighbour any more, and keeps the rest', () => {
    const plan = planDetails(4, cars, { ...nothing, there: [1], coming: [2, 3] }, false);

    expect(plan).toEqual({ fetch: [4], cancel: [2], free: [] });
  });

  it('frees a model two cars away, but only when the hall is quiet', () => {
    const left = { ...nothing, there: [1, 2, 3] };

    expect(planDetails(3, cars, left, false).free).toEqual([]);
    expect(planDetails(3, cars, left, true).free).toEqual([1]);
  });

  it('frees one of another level two cars away, and replaces one of a car that is near', () => {
    const plan = planDetails(4, cars, { ...nothing, old: [2, 4] }, true);

    expect(plan).toEqual({ fetch: [4], cancel: [], free: [2] });
  });

  it('does not ask again for a model that did not come, and goes on with the neighbours', () => {
    expect(planDetails(1, cars, { ...nothing, failed: [1] }, true).fetch).toEqual([2]);
  });

  it('holds as much on the second visit to all cars as on the first', () => {
    const held = [];
    let there: number[] = [];
    for (const stop of [...cars, 1, ...cars]) {
      there = visit(stop, there).there;
      held.push(there.join(' '));
    }

    expect(held.slice(0, 5)).toEqual(['1 2', '1 2 3', '2 3 4', '3 4 5', '4 5']);
    expect(held.slice(6)).toEqual(held.slice(0, 5));
  });
});
