// Waits until the live site runs this commit. If that does not happen within three minutes, the exit code is 1.
// Every deploy ends with it, and it shows when a roll back is done:
//
//   node web/tools/check-live.mjs https://longhall.example.workers.dev 3e4b6ae --database
//
// With --database it asks for the status, and that wakes the database. Without it the database can sleep on.
import { setTimeout as wait } from 'node:timers/promises';
import { parseArgs } from 'node:util';

const { positionals, values: options } = parseArgs({
  allowPositionals: true,
  options: {
    database: { type: 'boolean', default: false },
    seconds: { type: 'string', default: '180' },
    pause: { type: 'string', default: '5' },
  },
});
const [site, fullCommit] = positionals;
const commit = fullCommit.slice(0, 7);

const giveUp = Date.now() + Number(options.seconds) * 1000;

for (;;) {
  try {
    await checkPage();
    await (options.database ? checkStatus() : checkApi());
    console.log(`${site} runs ${commit}.`);
    break;
  } catch (error) {
    console.log(`Not yet. ${error.message}`);
  }
  if (Date.now() > giveUp) {
    console.error(`${site} does not run ${commit}. Gave up.`);
    process.exitCode = 1;
    break;
  }
  await wait(Number(options.pause) * 1000);
}

async function checkPage() {
  const script = /src="(main-[^"]+\.js)"/.exec(await get('/'))?.[1];
  const program = await get(`/${script}`);
  if (!program.includes(commit)) {
    throw new Error('The page was built from another commit.');
  }
}

/** Comes from the API too, but without the database. */
async function checkApi() {
  const { paths } = JSON.parse(await get('/api/openapi/v1.json'));
  if (!paths) {
    throw new Error('The description of the API is empty.');
  }
}

async function checkStatus() {
  const answer = await get('/api/v1/status');
  const status = JSON.parse(answer);
  if (status.database !== 'ok' || status.commit !== commit) {
    throw new Error(`The API answers ${answer}`);
  }
}

async function get(address) {
  const response = await fetch(new URL(address, site), { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) {
    throw new Error(`${address} answered ${response.status}`);
  }
  return response.text();
}
