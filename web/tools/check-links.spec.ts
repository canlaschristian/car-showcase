import { execFile, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const thisRepository = join(import.meta.dirname, '../..');
/** A repository of its own for each test. */
let folder: string;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'longhall-links-'));
  execFileSync('git', ['init', '--quiet'], { cwd: folder });
});

afterEach(() => rmSync(folder, { recursive: true, force: true }));

/** Puts files into the made-up repository. */
function write(files: Record<string, string>): void {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, name)), { recursive: true });
    writeFileSync(join(folder, name), text);
  }
}

function check(...options: string[]): Promise<{ exitCode: number; output: string }> {
  return checkWith({}, ...options);
}

function checkWith(
  env: Record<string, string>,
  ...options: string[]
): Promise<{ exitCode: number; output: string }> {
  return new Promise((done) => {
    execFile(
      process.execPath,
      [join(import.meta.dirname, 'check-links.mjs'), '--root', folder, ...options],
      { env: { ...process.env, ...env } },
      (error, stdout, stderr) =>
        done({ exitCode: error ? Number(error.code) : 0, output: stdout + stderr }),
    );
  });
}

describe('the check of the links inside the repository', () => {
  const github = 'https://github.com/canlaschristian/car-showcase';
  const routes = {
    'web/src/app/app.routes.ts': [
      'export const routes: Routes = [',
      "  { path: '', component: Entrance },",
      "  { path: 'hall', component: Hall },",
      "  { path: 'cars/:slug/configure', component: Configurator },",
      "  { path: '**', component: NotFound },",
      '];',
    ].join('\n'),
  };

  it('is content when each link leads to a file, a folder or a heading', async () => {
    write({
      'README.md': [
        '# Longhall',
        '![The hall](docs/hall.jpg) and [the plan](PLAN.md), its [first car](PLAN.md#12-the-porsche-911),',
        '[the reasons](docs/adr), [here](#longhall), <a href="docs/hall.jpg">the picture again</a>',
        `and [the plan at GitHub](${github}/blob/main/PLAN.md#12-the-porsche-911).`,
        '[![A picture that is a link](docs/hall.jpg)](PLAN.md)',
        'Another site is no matter here: [its page](https://example.com/there-is-nothing).',
      ].join('\n'),
      'PLAN.md': '# Plan\n\n### 1.2 The Porsche 911\n',
      'docs/adr/0001-first.md':
        'Back to [the plan](../../PLAN.md#plan) and [the root](/README.md).',
      'docs/hall.jpg': '',
      'web/src/app/about.html': `<a href="${github}/blob/main/docs/adr/0001-first.md">why</a>`,
      'web/src/app/app.ts': `const issues = '${github}/issues';`,
    });

    expect(await check()).toMatchObject({ exitCode: 0 });
  });

  it.each([
    ['a file that is not there', 'README.md', '[the plan](PLN.md)', 'README.md:3: PLN.md'],
    ['a picture', 'README.md', '![The hall](hall.jpg)', 'README.md:3: hall.jpg'],
    ['a picture in HTML', 'README.md', '<img src="hall.gif" alt="">', 'README.md:3: hall.gif'],
    ['a heading', 'README.md', '[the BMW](PLAN.md#bmw)', 'README.md:3: PLAN.md#bmw'],
    ['a heading of its own', 'README.md', '[below](#below)', 'README.md:3: #below'],
    // GitHub's files are case-sensitive, and those of Windows are not.
    ['other capitals', 'README.md', '[the plan](plan.md)', 'README.md:3: plan.md'],
    ['a file outside git', 'README.md', '[a source](secret/car.blend)', 'secret/car.blend'],
    ['a name for the link', 'README.md', '[the plan][1]\n\n[1]: PLN.md', 'README.md:5: PLN.md'],
    [
      'a file from another folder',
      'docs/speed.md',
      '[the plan](PLAN.md)',
      'docs/speed.md:3: PLAN.md',
    ],
    [
      'an address of this repository in the page',
      'web/src/app/about.html',
      `<a href="${github}/blob/main/docs/case-study.md">case study</a>`,
      `web/src/app/about.html:3: ${github}/blob/main/docs/case-study.md`,
    ],
    // The site answers every address with its page, so only the program knows which of them are wrong.
    [
      'a page of the site',
      'README.md',
      '[about it](https://longhall.dev/abuot)',
      'README.md:3: https://longhall.dev/abuot',
    ],
    [
      'a file of the site',
      'web/src/index.html',
      '<meta property="og:image" content="https://longhall.dev/preview/hall-v1.jpg" />',
      'web/src/index.html:3: https://longhall.dev/preview/hall-v1.jpg',
    ],
  ])('names the line of a link that leads nowhere: %s', async (_, name, link, says) => {
    write({
      '.gitignore': 'secret/',
      'secret/car.blend': '',
      'PLAN.md': '# Plan',
      ...routes,
      [name]: `<!-- The link is on the third line. -->\n\n${link}\n`,
    });

    const { exitCode, output } = await check();

    expect(output).toContain(says);
    expect(exitCode).toBe(1);
  });

  it('knows the pages and the files of the site', async () => {
    write({
      'README.md': [
        '[Open it](https://longhall.dev), [the hall](https://longhall.dev/hall?quality=low),',
        '[a car](https://longhall.dev/cars/bmw-m3-1986/configure#top) and [the API](https://longhall.dev/api/docs)',
      ].join('\n'),
      'web/src/index.html':
        '<meta property="og:image" content="https://longhall.dev/preview/hall.jpg" />',
      'web/public/preview/hall.jpg': '',
      ...routes,
    });

    expect(await check()).toMatchObject({ exitCode: 0 });
  });

  it('sees a link between two stray backticks', async () => {
    write({ 'README.md': 'One ` here.\n\n[the plan](PLN.md)\n\nAnd one ` there.\n' });

    const { exitCode, output } = await check();

    expect(output).toContain('README.md:3: PLN.md');
    expect(exitCode).toBe(1);
  });

  it('leaves alone what only shows how a link is written', async () => {
    write({
      'README.md':
        'Write `[a link](to-a-file.md)`.\n\n```markdown\n[a link](to-a-file.md)\n```\n\n~~~\n# No heading\n~~~\n',
    });

    expect(await check()).toMatchObject({ exitCode: 0 });
  });

  it('gives a heading the name that GitHub gives it', async () => {
    const headings = {
      '# What it is': 'what-it-is',
      '## 3.7 Rules: size, names & "origin"': '37-rules-size-names--origin',
      '### `hall.json` and [the brief](brief.md)': 'halljson-and-the-brief',
      '#### Café, *really* **big**': 'café-really-big',
      '## snake_case stays ##': 'snake_case-stays',
      // The second and the third of the same name get a number.
      '## Cars': 'cars',
      '## Cars ': 'cars-1',
      '##  Cars': 'cars-2',
    };
    write({
      'README.md': [
        ...Object.keys(headings),
        ...Object.values(headings).map((name) => `[to it](#${name})`),
      ].join('\n\n'),
      'brief.md': '',
    });

    expect(await check()).toEqual({ exitCode: 0, output: expect.any(String) });
  });

  it('finds no link in this repository that leads nowhere', async () => {
    const { exitCode, output } = await check('--root', thisRepository);

    expect(output).toMatch(/^All \d{3} links/);
    expect(exitCode).toBe(0);
  });
});

describe('the check of the links to other sites', () => {
  /** What the other site answers, by address: one status, or one for each time that it is asked. */
  let answers: Record<string, number | number[]>;
  let asked: string[];
  let server: Server;
  let site: string;

  beforeEach(async () => {
    answers = {};
    asked = [];
    server = createServer((request, response) => {
      const address = request.url ?? '';
      asked.push(address);
      const answer = answers[address] ?? 200;
      response.writeHead(Array.isArray(answer) ? (answer.shift() ?? 200) : answer).end();
    });
    await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
    site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterEach(() => void server.close());

  const outside = (...options: string[]) => check('--outside', '--pause=0.01', ...options);

  /** The same without a network: each name of a site gets this answer, and the output lists the names. */
  const outsideWithout = (code: string) => {
    const noNetwork = `
      import dns from 'node:dns';
      dns.lookup = (name, _, answer) => {
        console.log('looked up ' + name);
        answer(Object.assign(new Error(name), { code: '${code}' }));
      };`;
    const module = `data:text/javascript,${encodeURIComponent(noNetwork)}`;
    return checkWith({ NODE_OPTIONS: `--import=${module}` }, '--outside', '--pause=0.01');
  };

  it('is content when every page is there', async () => {
    write({ 'README.md': `[a page](${site}/page) and [another](${site}/other#part)` });

    expect(await outside()).toMatchObject({ exitCode: 0 });
    expect(asked.sort()).toEqual(['/other', '/page']);
  });

  it.each([404, 410])(
    'fails when a page is gone (%i), and says where its link is',
    async (status) => {
      write({ 'README.md': `# Longhall\n\n[a page](${site}/page) and [another](${site}/other)` });
      answers['/page'] = status;

      const { exitCode, output } = await outside();

      expect(output).toMatch(new RegExp(`gone.*${site}/page.*${status}.*README\\.md:3`));
      expect(exitCode).toBe(1);
    },
  );

  it('fails when a whole site is gone', async () => {
    write({ 'README.md': `[one](${site}/) and [another](https://no-such-site.com/)` });

    const { exitCode, output } = await outsideWithout('ENOTFOUND');

    expect(output).toMatch(/gone.*no-such-site\.com/);
    expect(exitCode).toBe(1);
  });

  it('only mentions a site when nobody can say at the moment whether it exists', async () => {
    write({ 'README.md': `[one](${site}/) and [another](https://no-such-site.com/)` });

    const { exitCode, output } = await outsideWithout('EAI_AGAIN');

    expect(output).toMatch(/unclear.*no-such-site\.com.*EAI_AGAIN/);
    expect(exitCode).toBe(0);
  });

  // Many sites refuse programs, and each is down now and then. A visitor may still see the page.
  it.each([401, 403, 429, 500, 503])(
    'only mentions a site that does not say it (%i)',
    async (status) => {
      write({ 'README.md': `[a page](${site}/page) and [another](${site}/other)` });
      answers['/page'] = status;

      const { exitCode, output } = await outside();

      expect(output).toMatch(new RegExp(`unclear.*${site}/page.*${status}`));
      expect(exitCode).toBe(0);
    },
  );

  it('asks again after a moment when a site is down', async () => {
    write({ 'README.md': `[a page](${site}/page)` });
    answers['/page'] = [503, 200];

    const { exitCode, output } = await outside();

    expect(output).toContain('Works: 1, gone: 0, unclear: 0.');
    expect(exitCode).toBe(0);
  });

  it('fails when not a single page answers, because then it has checked nothing', async () => {
    write({ 'README.md': `[a page](${site}/page)` });
    answers['/page'] = 403;

    const { exitCode, output } = await outside();

    expect(output).toContain('Not a single page answered');
    expect(exitCode).toBe(1);
  });

  it('asks for all that a visitor can click, and for each address once', async () => {
    write({
      'README.md': `[the site](${site}/readme), <${site}/plain>, [my machine](http://localhost:4200)`,
      'docs/case-study.md': `[the numbers](${site}/numbers) and [the site](${site}/readme)`,
      'web/src/index.html': `<meta property="og:image" content="${site}/preview.jpg" />`,
      'web/src/app/about.html': `<a href="${site}/inspiration">it</a>`,
      'web/src/app/app.ts': `const issues = '${site}/issues';`,
      'api/src/Showroom.Api/Data/Seed/credits.json': `[{ "sourceUrl": "${site}/model" }]`,
      'api/src/Showroom.Api/Data/Seed/cars/bmw.json': `{ "sourceUrl": "${site}/figures" }`,
      // Nobody reads these on the site.
      'PLAN.md': `[a source](${site}/plan)`,
      'web/src/app/about.spec.ts': `const made = '${site}/made-up';`,
      'web/src/app/data/api/client.ts': `const client = '${site}/client';`,
    });

    expect(await outside()).toMatchObject({ exitCode: 0 });

    expect(asked.sort()).toEqual([
      '/figures',
      '/inspiration',
      '/issues',
      '/model',
      '/numbers',
      '/plain',
      '/preview.jpg',
      '/readme',
    ]);
  });

  it('asks only for the documents that are named', async () => {
    write({ 'README.md': `[a page](${site}/page)`, 'PLAN.md': `[a source](${site}/plan)` });

    await outside('PLAN.md');

    expect(asked).toEqual(['/plan']);
  });

  it('asks Sketchfab for a model where programs may ask, because its pages can refuse them', async () => {
    const model = '8568d9d14a994b9cae59499f0dbed21e';
    write({ 'README.md': `[a model](https://sketchfab.com/3d-models/a-car-${model})` });

    // With --list it asks nobody.
    const { output } = await outside('--list');
    const asking = await outsideWithout('EAI_AGAIN');

    expect(output).toContain(`https://api.sketchfab.com/v3/models/${model}`);
    expect(asking.output).toContain('looked up api.sketchfab.com');
    expect(asking.output).not.toContain('looked up sketchfab.com');
  });
});
