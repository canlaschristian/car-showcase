import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const showroom = {
  bays: [
    { anchor: 'Bay_01', sequence: 1, car: { slug: 'porsche-911-turbo-1975' } },
    { anchor: 'Bay_02', sequence: 2, car: { slug: 'bmw-m3-1986' } },
  ],
};
const porsche = { card: { slug: 'porsche-911-turbo-1975' }, specs: [] };
const bmw = { card: { slug: 'bmw-m3-1986' }, specs: [] };
const credits = [{ carSlug: 'bmw-m3-1986', title: 'BMW M3' }];

/** What the API answers, by address. A test changes what it needs. */
let answers: Record<string, unknown>;
/** The Worker's secret, if the API asks for one. */
let secret: string | undefined;
let server: Server;
let folder: string;
let file: string;

beforeEach(async () => {
  answers = {
    '/api/v1/showroom': showroom,
    '/api/v1/cars/porsche-911-turbo-1975': porsche,
    '/api/v1/cars/bmw-m3-1986': bmw,
    '/api/v1/credits': credits,
  };
  secret = undefined;
  folder = mkdtempSync(join(tmpdir(), 'longhall-'));
  file = join(folder, 'new folder', 'catalogue.json');
  server = createServer((request, response) => {
    const answer = answers[request.url ?? ''];
    if (request.headers['x-worker-secret'] !== secret) {
      response.writeHead(403).end();
    } else if (answer === undefined) {
      response.writeHead(503).end();
    } else {
      response.writeHead(200).end(typeof answer === 'string' ? answer : JSON.stringify(answer));
    }
  });
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
});

afterEach(() => {
  server.close();
  rmSync(folder, { recursive: true });
});

function make(
  env: NodeJS.ProcessEnv = {},
  ...args: string[]
): Promise<{ exitCode: number; output: string }> {
  const api = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return new Promise((done) => {
    execFile(
      process.execPath,
      ['tools/make-catalogue.mjs', api, '--out', file, ...args],
      { cwd: `${import.meta.dirname}/..`, env: { ...process.env, ...env } },
      (error, stdout, stderr) =>
        done({ exitCode: error ? Number(error.code) : 0, output: stdout + stderr }),
    );
  });
}

describe('the script that makes the catalogue file', () => {
  it('saves the showroom, every car in the order of the bays, and the credits', async () => {
    expect((await make()).exitCode).toBe(0);

    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({
      showroom,
      cars: [porsche, bmw],
      credits,
    });
  });

  it('shows the secret of the Worker when the API wants to see it', async () => {
    secret = 'only-for-this-test';

    expect((await make()).exitCode).toBe(1);
    expect((await make({ WORKER_SECRET: secret })).exitCode).toBe(0);
  });

  it.each([
    ['the API has no showroom', '/api/v1/showroom', undefined],
    ['the showroom is empty', '/api/v1/showroom', { bays: [] }],
    ['one car is missing', '/api/v1/cars/bmw-m3-1986', undefined],
    ['the credits are missing', '/api/v1/credits', undefined],
    ['nobody is credited', '/api/v1/credits', []],
    ['a page comes instead of data', '/api/v1/credits', '<!doctype html>'],
  ])('fails and saves nothing when %s', async (_, address, answer) => {
    answers[address] = answer;

    const { exitCode, output } = await make();

    expect(exitCode).toBe(1);
    expect(output).toContain(address);
    expect(existsSync(file)).toBe(false);
  });

  /** The API is not running. */
  function stop() {
    const address = server.address();
    server.close();
    server.address = () => address;
  }

  it('says how to start the API when nobody answers', async () => {
    stop();

    const { exitCode, output } = await make();

    expect(exitCode).toBe(1);
    expect(output).toContain('dotnet run --project api/src/Showroom.Api');
  });

  describe('before every start of the page', () => {
    it('makes the file that a fresh clone does not have', async () => {
      expect((await make({}, '--if-missing')).exitCode).toBe(0);

      expect(JSON.parse(readFileSync(file, 'utf8')).cars).toEqual([porsche, bmw]);
    });

    it('leaves a file alone that is there, and needs no API for that', async () => {
      stop();
      mkdirSync(dirname(file));
      writeFileSync(file, 'made before');

      expect(await make({}, '--if-missing')).toEqual({ exitCode: 0, output: '' });

      expect(readFileSync(file, 'utf8')).toBe('made before');
    });

    it('is what npm start does first', () => {
      const { scripts } = JSON.parse(
        readFileSync(join(import.meta.dirname, '../package.json'), 'utf8'),
      );

      expect(scripts.prestart).toBe('node tools/make-catalogue.mjs --if-missing');
    });
  });
});
