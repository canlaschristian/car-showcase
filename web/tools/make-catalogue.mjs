// Saves the cars, options and credits of the API as one file. The page opens with it, so that nobody has to wait
// for a sleeping database. In web/, with the API running:
//
//   npm run catalogue
//
// With --if-missing it leaves a file alone that is there. "npm start" does that first, because a fresh clone has none.
// An API that runs as it does online answers only to the Worker. The variable WORKER_SECRET opens it.
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { positionals, values: options } = parseArgs({
  allowPositionals: true,
  options: {
    out: {
      type: 'string',
      default: fileURLToPath(new URL('../public/catalogue/catalogue.json', import.meta.url)),
    },
    'if-missing': { type: 'boolean', default: false },
  },
});
if (options['if-missing'] && existsSync(options.out)) {
  process.exit();
}
const api = positionals[0] ?? 'http://localhost:5080';
const secret = process.env.WORKER_SECRET;

try {
  const showroom = await get('/api/v1/showroom', ({ bays }) => bays.length > 0);
  const cars = await Promise.all(
    showroom.bays.map(({ car }) => get(`/api/v1/cars/${car.slug}`, ({ card }) => card)),
  );
  const credits = await get('/api/v1/credits', ({ length }) => length > 0);

  await mkdir(dirname(options.out), { recursive: true });
  await writeFile(options.out, JSON.stringify({ showroom, cars, credits }));
  console.log(`Saved ${cars.length} cars and ${credits.length} credits in ${options.out}`);
} catch (error) {
  console.error(`No catalogue file. ${error.message}`);
  process.exitCode = 1;
}

async function get(address, isComplete) {
  const headers = secret ? { 'X-Worker-Secret': secret } : {};
  const response = await fetch(new URL(address, api), { headers }).catch(() => {
    throw new Error(
      `Nobody answers at ${api}. Start the API: dotnet run --project api/src/Showroom.Api`,
    );
  });
  if (!response.ok) {
    throw new Error(`${address} answered ${response.status}.`);
  }
  const answer = await response.json().catch(() => {
    throw new Error(`${address} did not answer with data.`);
  });
  if (!isComplete(answer)) {
    throw new Error(`${address} answered, but there is nothing in it.`);
  }
  return answer;
}
