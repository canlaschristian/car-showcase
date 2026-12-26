import { expect, Page } from '@playwright/test';
import { cars, modelsAt, onLow } from './catalogue';
import { atRest, dial, errorsOf, openCar, showroom, standsAt, standsInDetail, test } from './showroom';

// CI machines draw without a graphics card. A small picture on the Low level keeps that quick.
test.use({ viewport: { width: 640, height: 360 } });

/** What the graphics card holds, once everything has come and was drawn: it takes a shape only when that is drawn. */
async function memory(page: Page): Promise<object | undefined> {
  await expect.poll(async () => (await showroom(page))?.waiting).toBe(0);
  await atRest(page);
  return (await showroom(page))?.memory;
}

test('a tour of all cars shows each in detail, and leaves no more on the graphics card than before', async ({
  page,
}) => {
  // A landing at every car and one in the hall, and after each one the light on all cars is made again: slow without a
  // graphics card.
  test.slow();
  const errors = errorsOf(page);
  await page.goto('/hall?quality=low');
  await standsInDetail(page, { at: 'hall', position: 0 }, onLow);
  const before = await memory(page);

  for (const [k, { slug, name }] of cars.entries()) {
    const way =
      k === 0 ? dial(page).getByRole('link', { name }) : page.getByRole('link', { name: `Next car: ${name}` });
    await way.click();

    await expect(page).toHaveURL(`/cars/${slug}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(name);
    await standsInDetail(page, { at: 'car', slug }, modelsAt(k + 1));
  }
  // After the last car there is no other: the link stays, for the keyboard, and names none.
  const beyond = page.getByRole('link', { name: 'Next car', exact: true });
  await expect(beyond).toHaveAttribute('aria-disabled', 'true');
  // The hall opens before the last car, and the way back to its doors leads past all of them.
  await page.getByRole('link', { name: 'Longhall, to the hall' }).click();
  await standsAt(page, { at: 'hall', position: cars.length });
  for (const _ of cars) await page.getByRole('button', { name: 'Walk back' }).click();

  await standsInDetail(page, { at: 'hall', position: 0 }, onLow);
  expect(await memory(page)).toEqual(before);
  // Each car has its light wall, and nothing that the data names is missing on a model.
  const { problems, walls } = (await showroom(page))!;
  expect(problems).toEqual([]);
  expect(walls.map(({ text }) => text)).toEqual(cars.map(({ card }) => card.wallText));
  expect(errors).toEqual([]);
});

test('a detailed model that nobody needs any more is given up, and comes when the visitor returns', async ({
  page,
}) => {
  const [first, second, third] = cars;
  // The line is so slow that the detailed model of the third car never comes.
  const detailed = `/models/${third.files}/lite.glb`;
  await page.route(`**${detailed}*`, () => undefined);
  const givenUp: string[] = [];
  page.on('requestfailed', (request) => givenUp.push(new URL(request.url()).pathname));
  await page.goto(`/cars/${third.slug}?quality=low`);
  await standsAt(page, { at: 'car', slug: third.slug });
  await expect.poll(async () => (await showroom(page))?.waiting).toBe(1);

  // Two cars further on, where only the first two cars are to be seen up close.
  await openCar(page, first);
  await standsInDetail(page, { at: 'car', slug: first.slug }, onLow);

  // A built page fetches the packed copy of it, the one of "npm start" the model itself.
  expect(givenUp.map((path) => path.replace(/\.gz$/, ''))).toEqual([detailed]);
  // Nobody missed it: nothing went wrong.
  expect((await showroom(page))?.problems).toEqual([]);
  await expect(page.getByRole('alert')).toHaveCount(0);

  await page.unroute(`**${detailed}*`);
  await page.getByRole('link', { name: `Next car: ${second.name}` }).click();
  await standsInDetail(page, { at: 'car', slug: second.slug }, modelsAt(2));
});
