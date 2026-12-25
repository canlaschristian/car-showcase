import { BayCar } from '../contract';
import { CardKeeper } from '../render/card-keeper';
import { Bays } from './bay';
import { Garage } from './garage';
import { Hall } from './hall';
import { madeUpHall } from './made-up-hall.testing';
import { ModelFiles } from './model-files';

const porsche: BayCar = {
  slug: 'porsche-911-turbo-1975',
  anchor: 'Bay_01',
  assetFolder: 'porsche-911-turbo-1975/v2',
  wallText: '911 TURBO',
  effects: [],
};

describe('Garage', () => {
  it('gives up the detailed model that is on its way when the page closes', () => {
    const asked = new Map<string, AbortSignal | undefined>();
    const files: Partial<ModelFiles> = {
      model: (file, signal) => {
        asked.set(file, signal);
        return new Promise(() => undefined);
      },
    };
    const card = { kit: { car: 'hero' } } as Partial<CardKeeper>;
    const bays = new Bays();
    bays.hall = new Hall(madeUpHall(), () => undefined);
    bays.cars = [porsche];
    const none = {} as never;
    const garage = new Garage(
      bays,
      files as ModelFiles,
      none,
      card as CardKeeper,
      none,
      none,
      none,
      none,
    );

    garage.follow(1, true);
    const signal = asked.get('porsche-911-turbo-1975/v2/hero.glb');
    expect(signal?.aborted).toBe(false);

    garage.dispose();
    expect(signal?.aborted).toBe(true);
  });
});
