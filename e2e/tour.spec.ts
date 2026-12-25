import { expect, Page } from '@playwright/test';
import { cars, modelsAt, onLow } from './catalogue';
import { atRest, dial, errorsOf, showroom, standsAt, standsInDetail, test } from './showroom';

// CI machines draw without a graphics card. A small picture on the Low level keeps that quick.
test.use({ viewport: { width: 640, height: 360 } });

/** What the graphics card holds, once everything has come and was drawn: it takes a shape only when that is drawn. */
async function memory(page: Page): Promise<object | undefined> {
  await expect.poll(async () => (await showroom(page))?.waiting).toBe(0);
  await atRest(page);
  return (await showroom(page))?.memory;
}

test('a tour of all five cars shows each in detail, and leaves no more on the graphics card than before', async ({
  page,
}) => {
  // Six landings, and after each one the light on all five cars is made again: slow without a graphics card.
  test.slow();
  const errors = errorsOf(page);
  await page.goto('/hall?quality=low');
  await standsInDetail(page, { at: 'hall', position: 0 }, onLow);
  const before = await memory(page);

  for (const [k, { slug, name }] of cars.entries()) {
    const way =
      k === 0 ? dial(page).getByRole('link', { name }) : page.getByRole('link', { name: `Next car ${name}` });
    await way.click();

    await expect(page).toHaveURL(`/cars/${slug}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
    await standsInDetail(page, { at: 'car', slug }, modelsAt(k + 1));
  }
  // After the last car there is no other: the link stays, for the keyboard, and names none.
  const beyond = page.getByRole('link', { name: 'Next car', exact: true });
  await expect(beyond).toHaveAttribute('aria-disabled', 'true');
  await page.getByRole('link', { name: 'Back to the hall' }).click();

  await standsInDetail(page, { at: 'hall', position: 0 }, onLow);
  expect(await memory(page)).toEqual(before);
  // Each car has its light wall, and nothing that the data names is missing on a model.
  const { problems, walls } = (await showroom(page))!;
  expect(problems).toEqual([]);
  expect(walls.map(({ text }) => text)).toEqual(['911 TURBO', 'M3', 'RX-7', 'R8', 'INTEGRALE']);
  expect(errors).toEqual([]);
});

test('a detailed model that nobody needs any more is given up, and comes when the visitor returns', async ({
  page,
}) => {
  // The line is so slow that the detailed Mazda never comes.
  const mazda = '**/models/mazda-rx7-1992/**/lite.glb*';
  await page.route(mazda, () => undefined);
  const givenUp: string[] = [];
  page.on('requestfailed', (request) => givenUp.push(new URL(request.url()).pathname));
  await page.goto('/cars/mazda-rx7-1992?quality=low');
  await standsAt(page, { at: 'car', slug: 'mazda-rx7-1992' });
  await expect.poll(async () => (await showroom(page))?.waiting).toBe(1);

  // Two cars further on, where only the first two cars are to be seen up close.
  await dial(page).getByRole('link', { name: 'Porsche 911 Turbo' }).click();
  await standsInDetail(page, { at: 'car', slug: 'porsche-911-turbo-1975' }, onLow);

  // A built page fetches the packed copy of it, the one of "npm start" the model itself.
  expect(givenUp).toEqual([expect.stringMatching(/^\/models\/mazda-rx7-1992\/v1\/lite\.glb(\.gz)?$/)]);
  // Nobody missed it: nothing went wrong.
  expect((await showroom(page))?.problems).toEqual([]);
  await expect(page.getByRole('alert')).toHaveCount(0);

  await page.unroute(mazda);
  await page.getByRole('link', { name: 'Next car BMW M3' }).click();
  await standsInDetail(page, { at: 'car', slug: 'bmw-m3-1986' }, modelsAt(2));
});
