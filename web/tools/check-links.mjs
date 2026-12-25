// Checks that the links of the project lead somewhere. They are of two kinds, which break for different reasons:
//
//   node web/tools/check-links.mjs
//   node web/tools/check-links.mjs --outside
//
// The first line checks the links to files and headings of this repository and to the pages of the site, in every
// document and on the page. Only a change here can break them, so "npm test" does it with every push. The second line
// asks the other sites that a visitor can reach from the README, the case study and the page, with the credits and the
// sources of the figures.
// They change without us, refuse programs or are down for an hour. So the weekly test asks them, and no deploy waits
// for them. With --list it only names what it would ask, and with the names of documents it takes those instead.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { positionals: named, values: options } = parseArgs({
  allowPositionals: true,
  options: {
    root: { type: 'string', default: fileURLToPath(new URL('../..', import.meta.url)) },
    outside: { type: 'boolean', default: false },
    list: { type: 'boolean', default: false },
    pause: { type: 'string', default: '5' },
  },
});

/** This repository at GitHub. The page links to files of it. */
const repository = 'https://github.com/canlaschristian/car-showcase';
/** It says 200 for a car or a saved build that does not exist too. So asking it says little about a wrong address. */
const site = 'https://longhall.dev';

/** Without what git ignores, such as the sources of the models: nobody finds that at GitHub. */
const files = execFileSync(
  'git',
  ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
  { cwd: options.root, encoding: 'utf8' },
)
  .split('\0')
  .filter((file) => file && existsSync(join(options.root, file)));

const isDocument = (file) => file.endsWith('.md');
/** What can hold a link on the page: its head and its parts, but neither their tests nor the generated client. */
const isPage = (file) =>
  /^web\/src\/(index\.html|app\/.*\.(html|ts))$/.test(file) &&
  !/\.(spec|testing)\.ts$|^web\/src\/app\/data\/api\//.test(file);
const isSeed = (file) => /^api\/src\/Showroom\.Api\/Data\/Seed\/.*\.json$/.test(file);

const read = (file) => readFileSync(join(options.root, file), 'utf8');

await (options.outside ? checkOutside() : checkInside());

function checkInside() {
  const folders = new Set(files.flatMap((file) => parentsOf(file)));
  const pages = pagesOfSite();
  const links = files
    .filter((file) => isDocument(file) || isPage(file))
    .flatMap((file) => linksOf(file))
    .map((link) => ({ ...link, place: placeOf(link) }))
    .filter(({ place }) => place);
  const isThere = ({ page, path, heading }) => {
    if (page !== undefined) {
      return pages.some((known) => known.test(page));
    }
    // A line of code has no name that stays, so only a heading can follow the name of a file.
    return heading
      ? files.includes(path) && isDocument(path) && headingsOf(path).has(heading)
      : files.includes(path) || folders.has(path);
  };
  const lost = links.filter(({ place }) => !isThere(place));

  if (lost.length > 0) {
    console.error('These links lead nowhere:');
    lost.forEach(({ file, line, to }) => console.error(`${file}:${line}: ${to}`));
    process.exitCode = 1;
  } else {
    console.log(`All ${links.length} links inside the repository lead somewhere.`);
  }
}

async function checkOutside() {
  const documents = named.length > 0 ? named : ['README.md', 'docs/case-study.md'];
  const addresses = Map.groupBy(
    files
      .filter(
        (file) =>
          documents.includes(file) || (named.length === 0 && (isPage(file) || isSeed(file))),
      )
      .flatMap((file) => linksOf(file))
      .filter(({ to }) => /^https?:\/\/(?!localhost\b)/.test(to)),
    ({ to }) => to.replace(/#.*/, ''),
  );
  /** The first link to it in each file. */
  const placesOf = (address) =>
    [...Map.groupBy(addresses.get(address), ({ file }) => file).values()]
      .map(([{ file, line }]) => `${file}:${line}`)
      .join(', ');

  if (options.list) {
    addresses.forEach((_, address) => console.log(`${forPrograms(address)}  ${placesOf(address)}`));
    return;
  }

  // One address after the other at each site, and all sites at the same time.
  const sites = Map.groupBy(addresses.keys(), (address) => new URL(forPrograms(address)).host);
  const answers = new Map();
  await Promise.all(
    [...sites.values()].map(async (ofOneSite) => {
      for (const address of ofOneSite) {
        answers.set(address, await ask(address));
      }
    }),
  );

  const count = { works: 0, gone: 0, unclear: 0 };
  for (const [address, { state, says }] of answers) {
    count[state]++;
    // GitHub shows such a line on the page of the run.
    const mark = { gone: '::error::', unclear: '::warning::' }[state];
    const sign = process.env.GITHUB_ACTIONS ? (mark ?? '') : '';
    console.log(`${sign}${state}  ${address}  ${says}  ${placesOf(address)}`);
  }
  console.log(`Works: ${count.works}, gone: ${count.gone}, unclear: ${count.unclear}.`);
  if (count.works === 0) {
    console.error('Not a single page answered, so nothing was checked.');
  }
  process.exitCode = count.gone > 0 || count.works === 0 ? 1 : 0;
}

/** Whether a page is there: it "works", it is "gone", or it stays "unclear", because its site refuses programs or is down. */
async function ask(address) {
  let says;
  for (let time = 1; time <= 3; time++) {
    try {
      const response = await fetch(forPrograms(address), {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; link-check)' },
        signal: AbortSignal.timeout(30_000),
      });
      await response.body?.cancel();
      says = response.status;
      if (response.ok) {
        return { state: 'works', says };
      }
      if (says === 404 || says === 410) {
        return { state: 'gone', says };
      }
      if (says < 500 && says !== 429) {
        break;
      }
    } catch (error) {
      says = error.cause?.code ?? error.name;
    }
    await wait(Number(options.pause) * 1000);
  }
  return { state: says === 'ENOTFOUND' ? 'gone' : 'unclear', says };
}

/** Where a program may ask for a page. Sketchfab's pages can refuse one, and its interface for programs does not. */
function forPrograms(address) {
  return address.replace(
    /^https:\/\/sketchfab\.com\/3d-models\/(?:[^/]*-)?([0-9a-f]{32})$/,
    'https://api.sketchfab.com/v3/models/$1',
  );
}

/** The links of a file, each with its line. In a document they are written in Markdown or in HTML. */
function linksOf(file) {
  const text = isDocument(file) ? withoutCode(read(file)) : read(file);
  const patterns = isDocument(file)
    ? [
        /\]\(\s*<?((?:[^\s<>()]|\([^\s<>()]*\))+)>?(?:\s+["'][^"']*["'])?\s*\)/g, // [words](target "title")
        /^ {0,3}\[[^\]]+\]:\s*<?([^\s<>]+)/gm, // [name]: target
        /<(https?:\/\/[^\s<>]+)>/g,
        /\s(?:href|src)="([^"]+)"/g,
      ]
    : [/(https?:\/\/[^\s"'`<>\\]+)/g];
  return patterns.flatMap((pattern) =>
    [...text.matchAll(pattern)].map((match) => ({
      file,
      line: text.slice(0, match.index + match[0].indexOf(match[1])).split('\n').length,
      to: match[1],
    })),
  );
}

/**
 * The file or folder of this repository that a link names, and the heading in it, or the page of the site. Nothing for
 * another site, and for the API, which knows its own addresses.
 */
function placeOf({ file, to }) {
  const [address, heading = ''] = decodeURI(to).split('#');
  const [, atSite] = address.split(new RegExp(`^${site}(?=[/?]|$)`));
  if (atSite !== undefined) {
    const page = atSite.replace(/\?.*/, '').replace(/^\//, '');
    if (page.startsWith('api/')) {
      return null;
    }
    return /\.\w+$/.test(page) ? { path: `web/public/${page}`, heading: '' } : { page };
  }
  const [, atGitHub] = address.split(new RegExp(`^${repository}/(?:blob|tree)/main/`));
  if (atGitHub === undefined && /^[a-z]+:/.test(address)) {
    return null;
  }
  const path = atGitHub ?? address;
  const base = atGitHub !== undefined || path.startsWith('/') ? '.' : posix.dirname(file);
  return {
    path: path === '' ? file : posix.join(base, path).replace(/^\/|\/$/g, ''),
    heading,
  };
}

/** The addresses that the page knows, from its list of routes. Any other shows that there is nothing. */
function pagesOfSite() {
  const routes = files.filter((file) => file === 'web/src/app/app.routes.ts').map(read);
  return routes.flatMap((text) =>
    [...text.matchAll(/\bpath: '([^'*]*)'/g)].map(
      ([, path]) => new RegExp(`^${path.replace(/:\w+/g, '[^/]+')}$`),
    ),
  );
}

/** The names of a document's headings in links, as GitHub makes them. */
function headingsOf(file) {
  const names = new Set();
  const headings = withoutBlocks(read(file)).matchAll(/^ {0,3}#{1,6}[ \t]+(.*?)[ \t]*#*[ \t]*$/gm);
  for (const [, heading] of headings) {
    const name = heading
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1') // the words of a link
      .replace(/[*`]|<[^>]+>/g, '')
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '')
      .replaceAll(' ', '-');
    let unique = name;
    for (let number = 1; names.has(unique); number++) {
      unique = `${name}-${number}`;
    }
    names.add(unique);
  }
  return names;
}

/** What stands in code only shows how something is written. It leaves its lines behind, so that they can be counted. */
function withoutBlocks(text) {
  return text.replace(/^[ \t]*(```+|~~~+)[^\n]*\n[\s\S]*?^[ \t]*\1[`~]*[ \t]*$/gm, blank);
}

/** Code in a line ends with its paragraph at the latest, so a stray backtick hides nothing further down. */
function withoutCode(text) {
  return withoutBlocks(text).replace(
    /(?<!`)(`+)(?!`)(?:(?!\n[ \t]*\n)[\s\S])*?(?<!`)\1(?!`)/g,
    blank,
  );
}

function blank(code) {
  return code.replace(/[^\n]/g, ' ');
}

function parentsOf(file) {
  const parent = posix.dirname(file);
  return parent === '.' ? ['.'] : [parent, ...parentsOf(parent)];
}
