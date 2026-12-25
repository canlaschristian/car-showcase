import { expect, Page, test } from '@playwright/test';
import { anotherOf, cars, codesOf, Option, standardOf } from './catalogue';
import { apiAddress, commit } from './playwright.config';
import { contrastOver, paintByName } from './showroom';
import { still } from './still-pictures';

const shortCommit = commit.slice(0, 7);

test.describe('the start page', () => {
  // That it asks the API nothing, as the hall and the cars do, so that the database can sleep, cars.spec.ts shows on
  // the way through them.
  test('is the street before the hall, with one headline and one button', async ({ page }) => {
    await page.goto('/');

    await expect(page).toHaveURL('/');
    await expect(page).toHaveTitle('Longhall');
    await expect(page.getByRole('heading')).toHaveText('Walk in, pick a car, make it yours.');
    await expect(page.getByRole('main').getByRole('link')).toHaveText(['Open the hall', 'How it works']);
  });

  test('says how many cars stand in the hall, and who made it', async ({ page }) => {
    // The words have the number typed into them (features/entrance/entrance.ts), so they change with it.
    const number = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'][cars.length];

    await page.goto('/');

    await expect(page.getByText(`${number} cars stand in a 3D hall.`)).toBeVisible();
    await expect(page.getByText('Made by Christian Canlas')).toBeVisible();
    await page.getByRole('link', { name: 'How it works' }).click();
    await expect(page).toHaveURL('/about');
  });

  // The forecourt ends at a straight line, which runs behind the words in most windows, and at a zoom of 200% they lie
  // over the front of the hall and its lit windows. White is brighter than all of it, and 18 is the contrast on black.
  test('has a dark ground behind its words, as high as they are, in every window', async ({ page }) => {
    await page.goto('/');
    await page.addStyleTag({
      content: `
        app-showroom-canvas, .invitation > * { visibility: hidden !important }
        body { background: white !important }`,
    });
    for (const [width, height] of [
      ...[[195, 332], [320, 568], [390, 664], [390, 844], [430, 932]], // phones held upright, the first zoomed in
      ...[[568, 320], [844, 390]], // and on their side
      ...[[768, 1024], [1366, 300], [1366, 400], [1366, 768], [1920, 1080]],
    ]) {
      await page.setViewportSize({ width, height });
      const contrast = await contrastOver(page, page.locator('.invitation'), [236, 238, 241]);
      expect(contrast, `${width} × ${height}`).toBeGreaterThan(15);
    }
  });
});

test.describe('the page "How it works"', () => {
  test('says what this is, and shows the commit that is live', async ({ page }) => {
    await page.goto('/about');

    await expect(page).toHaveTitle('How it works · Longhall');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('How it works');
    await expect(page.getByRole('main')).toContainText('non-commercial portfolio project');
    await expect(page.getByText(`Version ${shortCommit}`)).toBeVisible();
  });

  test('changes the picture of the car and the rows beside it with the paint, and loads no model', async ({ page }) => {
    const [car] = cars;
    const [standard, another] = [standardOf(car, 'paint'), anotherOf(car, 'paint')];
    const models: string[] = [];
    page.on('request', (request) => request.url().includes('/models/') && models.push(request.url()));
    /** The rows of a paint: its code, a part and the colour of this part, with the one that it had before. */
    const rowsOf = (paint: Option, before = paint) =>
      paint.effects.flatMap(({ targetName, color }) => {
        const was = before.effects.find((row) => row.targetName === targetName)?.color;
        return [paint.code, targetName, was === color ? `${color}` : `${color} was ${was}`];
      });
    const showsTheCarIn = async ({ code, label }: Option) => {
      const picture = page.getByRole('img', { name: `${car.name} in ${label}` });
      await expect(picture).toHaveAttribute('src', new RegExp(`/${car.slug}-${code}\\.jpg$`));
      // It shows once it has come.
      await expect(picture).toHaveCSS('opacity', '1');
    };

    await page.goto('/about');
    await showsTheCarIn(standard);
    await expect(page.getByRole('cell')).toHaveText(rowsOf(standard));

    await paintByName(page, another).click();
    await showsTheCarIn(another);
    await expect(page.getByRole('cell')).toHaveText(rowsOf(another, standard));
    expect(models).toEqual([]);
  });
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('every address says why the page is empty, and where to read how it was made', async ({ page }) => {
    for (const address of ['/', `/cars/${cars[0].slug}`]) {
      await page.goto(address);

      // Playwright finds nothing in there by its words or its role, because scripts are mostly on.
      const words = page.locator('noscript p');
      await expect(words).toBeVisible();
      expect(await words.innerText()).toMatch(/^Longhall is a car showroom in 3D and needs JavaScript\. /);
      const repository = 'https://github.com/canlaschristian/car-showcase';
      await expect(words.locator('a')).toHaveAttribute('href', repository);
    }
  });
});

test.describe('a page whose program is gone, as the old one is that may still come right after a deploy', () => {
  const program = /\/main-[^/]*\.js$/;

  // The page's clock can only jump ahead. So it stops at a moment that no slow computer has reached by then.
  const stopTheTime = async (page: Page) => {
    await page.clock.install({ time: '2026-12-24T08:00:00' });
    await page.clock.pauseAt('2026-12-24T09:00:00');
  };

  test('says so, and loads itself again until the new one comes', async ({ page }) => {
    let gone = true;
    let pages = 0;
    page.on('request', (request) => request.isNavigationRequest() && pages++);
    await page.route(program, (route) => (gone ? route.fulfill({ status: 404 }) : route.continue()));
    await stopTheTime(page);

    await page.goto('/credits');
    await expect(page.getByRole('alert')).toHaveText('This page did not load completely. It tries again in a moment.');
    gone = false;
    await page.clock.resume();

    await expect(page.getByRole('heading', { name: 'Credits' })).toBeVisible();
    expect(pages).toBe(2);
  });

  test('gives up after half a minute, and leaves it to the visitor', async ({ page }) => {
    await stopTheTime(page);
    await page.route(program, (route) => route.fulfill({ status: 404 }));
    const words = page.getByRole('alert');

    await page.goto('/credits');
    for (let seconds = 0; seconds < 30; seconds += 3) {
      await expect(words).toHaveText('This page did not load completely. It tries again in a moment.');
      const next = page.waitForEvent('framenavigated');
      await page.clock.fastForward(3_000);
      await next;
    }

    await expect(words).toHaveText('This page did not load. Reload it in a minute.');
    let pages = 0;
    page.on('framenavigated', () => pages++);
    await page.clock.fastForward(30_000);
    await expect(words).toHaveText('This page did not load. Reload it in a minute.');
    expect(pages).toBe(0);
  });

  test('leaves it to the visitor at once in a browser that stores nothing, where it could not count its tries', async ({
    page,
  }) => {
    await page.addInitScript(() =>
      Object.defineProperty(window, 'sessionStorage', {
        get: () => {
          throw new DOMException('Access is denied for this document.', 'SecurityError');
        },
      }),
    );
    await stopTheTime(page);
    await page.route(program, (route) => route.fulfill({ status: 404 }));

    await page.goto('/');

    await expect(page.getByRole('alert')).toHaveText('This page did not load. Reload it in a minute.');
    // The still picture of the street would lie over these words.
    await expect(still(page)).toHaveCount(0);
    let pages = 0;
    page.on('framenavigated', () => pages++);
    await page.clock.fastForward(30_000);
    expect(pages).toBe(0);
  });
});

test('a script of somebody else that does not come changes nothing, as the one that Cloudflare can add', async ({
  page,
}) => {
  await page.route('/credits', async (route) => {
    const answer = await route.fetch();
    const foreign = '<script type="module" src="https://elsewhere.test/count.js"></script>';
    await route.fulfill({ response: answer, body: (await answer.text()).replace('</body>', `${foreign}</body>`) });
  });
  let pages = 0;
  page.on('request', (request) => request.isNavigationRequest() && pages++);
  const refused = page.waitForEvent('console', (message) => message.text().includes('elsewhere.test'));
  await page.clock.install();

  await page.goto('/credits');
  await refused;

  await expect(page.getByRole('heading', { name: 'Credits' })).toBeVisible();
  await page.clock.fastForward(10_000);
  await expect(page.getByRole('heading', { name: 'Credits' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(pages).toBe(1);
});

test.describe('the Worker', () => {
  test('tells the browser with every page what the page may load, and that no other site may show it', async ({
    request,
  }) => {
    for (const address of ['/', '/credits', `/cars/${cars[0].slug}/configure?v=side`]) {
      const headers = (await request.get(address)).headers();

      expect(headers, address).toMatchObject({
        'content-security-policy': expect.stringMatching(/default-src 'none';.*frame-ancestors 'none'/),
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'strict-origin-when-cross-origin',
        'strict-transport-security': 'max-age=31536000; includeSubDomains',
        'cross-origin-opener-policy': 'same-origin',
        'permissions-policy': expect.stringContaining('camera=()'),
      });
    }
  });

  test('lets browsers keep the program for a year, because a new version of it is another file', async ({ page }) => {
    const files: string[] = [];
    page.on('response', (response) => {
      if (/\.(js|css)$/.test(new URL(response.url()).pathname)) {
        files.push(`${new URL(response.url()).pathname} ${response.headers()['cache-control']}`);
      }
    });

    await page.goto('/credits');
    await expect(page.getByRole('heading', { name: 'Credits' })).toBeVisible();

    expect(files.length).toBeGreaterThanOrEqual(2);
    for (const file of files) {
      expect(file).toMatch(/^\/(main|chunk|styles)-[\w-]{8}\.(js|css) public, max-age=31536000, immutable$/);
    }
  });

  test('lets them keep the pictures for as long: a new one gets another name', async ({ request }) => {
    for (const picture of ['/stills/v1/hall.webp', '/preview/cars-v1/hall.webp']) {
      const response = await request.get(picture);

      expect(response.status(), picture).toBe(200);
      expect(response.headers(), picture).toMatchObject({ 'cache-control': 'public, max-age=31536000, immutable' });
    }
  });

  test('answers 404 for a missing model, also in the address bar', async ({ page, request }) => {
    expect((await request.get('/models/missing.glb')).status()).toBe(404);
    expect((await page.goto('/models/missing.glb'))?.status()).toBe(404);
  });

  test('opens the app for an address inside it', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));

    const [{ slug, name }] = cars;
    const response = await page.goto(`/cars/${slug}/configure`);

    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { name })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('opens the app where it has no page too, and says 404 to a program that checks links', async ({ page }) => {
    const response = await page.goto('/garage');

    expect(response?.status()).toBe(404);
    expect(response?.headers()['content-security-policy']).toContain("default-src 'none'");
    await expect(page).toHaveTitle('Not found · Longhall');
    await expect(page.getByRole('main').getByRole('link', { name: cars[0].name })).toBeVisible();
  });

  test('lets browsers ask for the catalogue file again, because each deploy can change it', async ({
    request,
  }) => {
    const response = await request.get('/catalogue/catalogue.json');

    expect(response.headers()['cache-control']).toBe('public, max-age=0, must-revalidate');
  });

  test('lets browsers keep a model for a year', async ({ request }) => {
    const response = await request.get('/models/probe/v1/probe.glb');

    expect(response.status()).toBe(200);
    expect(response.headers()['cache-control']).toBe('public, max-age=31536000, immutable');
  });

  test('lets browsers keep the picture of a car for a year, because a new look of it is another file', async ({
    page,
  }) => {
    const picture = page.waitForResponse(/\/preview\/.*\.jpg$/);
    await page.goto('/about');

    expect((await picture).headers()['cache-control']).toBe('public, max-age=31536000, immutable');
  });

  test('lets browsers keep the typeface for a year, or a page would open in another one on every visit', async ({
    page,
  }) => {
    const file = page.waitForResponse(/\/mona-sans-latin-wdth[^/]*\.woff2$/);
    await page.goto('/credits');

    const response = await file;
    expect(response.headers()['cache-control']).toBe('public, max-age=31536000, immutable');
    // The build names the file after its content, so a new version is another file.
    expect(response.url()).toMatch(/-[A-Z0-9]{8}\.woff2$/);
  });

  test('asks search engines to leave the API alone, because every call wakes the database', async ({
    request,
  }) => {
    expect(await (await request.get('/robots.txt')).text()).toContain('Disallow: /api/');
  });

  test('passes on a call to the API, which reaches the database', async ({ request }) => {
    const response = await request.get('/api/v1/status');

    expect(await response.json()).toEqual({ api: 'ok', database: 'ok', commit: shortCommit });
    // No browser shall take an answer of the API for a page or a script.
    expect(response.headers()['x-content-type-options']).toBe('nosniff');
  });

  test('passes on the description of the API', async ({ request }) => {
    const response = await request.get('/api/openapi/v1.json');

    expect(Object.keys((await response.json()).paths)).toContain('/api/v1/status');
  });

  test('passes on the tag, so that a browser loads the catalogue only once', async ({
    request,
  }) => {
    const first = await request.get('/api/v1/showroom');
    expect(first.status()).toBe(200);

    const second = await request.get('/api/v1/showroom', {
      headers: { 'If-None-Match': first.headers()['etag'] },
    });

    expect(second.status()).toBe(304);
  });

  test('passes on the reference page, which asks no other server for anything', async ({
    page,
    baseURL,
  }) => {
    const others: string[] = [];
    page.on('request', (request) => {
      const { protocol, origin } = new URL(request.url());
      if (protocol.startsWith('http') && origin !== baseURL) {
        others.push(request.url());
      }
    });

    await page.goto('/api/docs');
    await expect(page.getByRole('heading', { name: 'Longhall API' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Figures, views and options' })).toBeVisible();

    const answer = page.waitForResponse((response) => response.url().includes('/api/v1/showroom'));
    await page.getByRole('button', { name: 'Test Request (get /api/v1/showroom)' }).click();
    await page.getByRole('button', { name: 'Send Request' }).click();

    expect((await answer).status()).toBe(200);
    await page.waitForLoadState('networkidle');

    expect(others).toEqual([]);
  });
});

test.describe('a link in a chat, whose program runs no JavaScript,', () => {
  const OF_THE_SITE = {
    'og:type': 'website',
    'og:site_name': 'Longhall',
    'og:title': 'A car showroom in 3D',
    'og:description':
      'Walk through the hall, choose the paint, the rims and the lights of a car, and share what you built.',
    'og:image': expect.stringMatching(/^https:\/\/longhall\.dev\/preview\/hall-v\d+\.jpg$/),
    'og:image:type': 'image/jpeg',
    'og:image:width': '1200',
    'og:image:height': '630',
    'og:image:alt': expect.stringContaining('hall'),
    'twitter:card': 'summary_large_image',
  };

  /** What such a program reads: the name for the tab, and the tags for chats by their name. */
  async function read(page: Page, address: string): Promise<{ tab: string; tags: Record<string, string> }> {
    const html = await (await page.request.get(address)).text();
    return page.evaluate((html) => {
      const { head, title } = new DOMParser().parseFromString(html, 'text/html');
      const metas = [...head.querySelectorAll('meta[property^="og:"], meta[name^="twitter:"]')];
      const tags = metas.map((meta) => [
        meta.getAttribute('property') ?? meta.getAttribute('name'),
        meta.getAttribute('content'),
      ]);
      return { tab: title, tags: Object.fromEntries(tags) };
    }, html);
  }

  /** Whether the picture is there, light enough, and as large as its tags say. */
  async function expectPicture(page: Page, tags: Record<string, string>) {
    const { pathname } = new URL(tags['og:image']);
    const picture = await page.request.get(pathname);
    expect(picture.headers()['content-type']).toBe('image/jpeg');
    // Some chats show no picture above 300 kB.
    expect((await picture.body()).length).toBeLessThan(300_000);
    const size = await page.evaluate(async (source) => {
      const image = new Image();
      image.src = source;
      await image.decode();
      return [image.naturalWidth, image.naturalHeight].map(String);
    }, pathname);
    expect(size).toEqual([tags['og:image:width'], tags['og:image:height']]);
  }

  test('shows the car that it leads to, in the paint that somebody chose', async ({ page }) => {
    await page.goto('/credits');
    for (const car of cars) {
      const paint = anotherOf(car, 'paint');
      const { tags } = await read(page, `/cars/${car.slug}/configure?v=side&o=${codesOf(car, paint)}`);

      const painted = `${car.name} in ${paint.label}`;
      expect(tags).toEqual({
        ...OF_THE_SITE,
        'og:title': painted,
        'og:description': expect.stringMatching(/^[A-Z].{20,200}[.!?]$/),
        'og:image': expect.stringMatching(
          new RegExp(`^https://longhall\\.dev/preview/cars-v\\d+/${car.slug}-${paint.code}\\.jpg$`),
        ),
        'og:image:alt': painted,
      });
      expect(car.card.blurb.startsWith(tags['og:description'])).toBe(true);
      await expectPicture(page, tags);

      const standard = await read(page, `/cars/${car.slug}`);
      expect(standard.tags).toMatchObject({
        'og:title': car.name,
        'og:description': tags['og:description'],
        'og:image': expect.stringContaining(`/${car.slug}-${standardOf(car, 'paint').code}.jpg`),
      });
      await expectPicture(page, standard.tags);
    }
  });

  test('shows the hall where it leads to no car, or where only the database knows which', async ({ page }) => {
    await page.goto('/credits');
    for (const [address, own] of [
      ['/', {}],
      ['/hall', {}],
      ['/cars/bmw-m1-1978', {}],
      ['/about', { 'og:title': 'How it works', 'og:description': expect.stringContaining('a row in a database') }],
      ['/about/rows', { 'og:title': 'Change a row, and the car changes', 'og:description': expect.any(String) }],
      ['/credits', { 'og:title': 'Credits', 'og:description': expect.stringContaining('Who made the 3D models') }],
      [
        '/b/7kq2m9xt',
        { 'og:title': 'Somebody made a car for you', 'og:description': expect.stringContaining('Open it') },
      ],
    ] as const) {
      const { tags } = await read(page, address);

      expect(tags, address).toEqual({ ...OF_THE_SITE, ...own });
      await expectPicture(page, tags);
    }
  });

  test('opens a tab that keeps its name when the program has started', async ({ page }) => {
    // Neither a model nor a saved build has to come for that.
    await page.route(/\/(models|api)\//, (route) => route.abort());
    const car = `/cars/${cars[0].slug}`;
    for (const address of [
      ...['/', '/hall', '/about', '/about/rows', '/credits', '/b/7kq2m9xt', '/garage'],
      ...[car, `${car}/configure`, '/cars/bmw-m1-1978', '/cars/bmw-m1-1978/configure'],
    ]) {
      const { tab } = await read(page, address);

      await page.goto(address);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(await page.title(), address).toBe(tab);
    }
  });
});

test('the API refuses a call that goes around the Worker', async ({ request }) => {
  expect((await request.get(`${apiAddress}/api/v1/status`)).status()).toBe(403);
});
