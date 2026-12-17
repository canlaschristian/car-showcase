import { execFile } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const commit = '3e4b6ae0c1d2e3f405162738495a6b7c8d9e0f1a';

/** What the site answers, by address. A test changes what it needs. */
let answers: Record<string, string | undefined>;
/** The commit that the API names in the head of its answers. */
let apiCommit: string | undefined;
let asked: string[];
let server: Server;

beforeEach(async () => {
  answers = {
    '/': '<script src="main-ABC123.js" type="module"></script>',
    '/main-ABC123.js': `const commit="${commit}";`,
    '/catalogue/catalogue.json': '{"cars":[{"card":{"slug":"bmw-m3-1986"}}]}',
    '/api/v1/status': JSON.stringify({ api: 'ok', database: 'ok', commit: commit.slice(0, 7) }),
    '/api/openapi/v1.json': JSON.stringify({ openapi: '3.1.1', paths: { '/api/v1/status': {} } }),
  };
  apiCommit = commit.slice(0, 7);
  asked = [];
  server = createServer((request, response) => {
    const address = request.url ?? '';
    asked.push(address);
    const answer = answers[address];
    if (address.startsWith('/api/') && apiCommit) {
      response.setHeader('X-Api-Commit', apiCommit);
    }
    response.writeHead(answer === undefined ? 502 : 200).end(answer);
  });
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
});

afterEach(() => void server.close());

/** Runs the program the way a deploy does, only less patient. */
function check(...options: string[]): Promise<{ exitCode: number; output: string }> {
  const site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return new Promise((done) => {
    execFile(
      process.execPath,
      ['tools/check-live.mjs', site, commit, '--seconds=1', '--pause=0.1', ...options],
      { cwd: `${import.meta.dirname}/..` },
      (error, stdout, stderr) =>
        done({ exitCode: error ? Number(error.code) : 0, output: stdout + stderr }),
    );
  });
}

describe('the check of the live site', () => {
  it('is content when page, API and database are live in this commit', async () => {
    expect((await check('--database')).exitCode).toBe(0);
  });

  it('lets the database sleep when it is not asked to wake it', async () => {
    answers['/api/v1/status'] = undefined;

    expect((await check()).exitCode).toBe(0);
    expect(asked).not.toContain('/api/v1/status');
  });

  it('waits until a sleeping database is awake', async () => {
    const awake = answers['/api/v1/status'];
    answers['/api/v1/status'] = awake?.replace('"database":"ok"', '"database":"waking"');
    setTimeout(() => (answers['/api/v1/status'] = awake), 400);

    expect((await check('--database')).exitCode).toBe(0);
  });

  it.each([
    ['the page comes from another commit', '/main-ABC123.js', 'const commit="0000000";'],
    ['the page is missing', '/', undefined],
    ['the catalogue file is missing', '/catalogue/catalogue.json', undefined],
    ['there is no car in the catalogue file', '/catalogue/catalogue.json', '{"cars":[]}'],
    [
      'the API is another version',
      '/api/v1/status',
      '{"api":"ok","database":"ok","commit":"0000000"}',
    ],
    [
      'the database stays away',
      '/api/v1/status',
      `{"api":"ok","database":"unreachable","commit":"${commit.slice(0, 7)}"}`,
    ],
    ['the API does not answer', '/api/v1/status', undefined],
    ['the start page comes instead of the API', '/api/v1/status', '<!doctype html>'],
  ])('fails when %s', async (_, address, answer) => {
    answers[address] = answer;

    expect((await check('--database')).exitCode).toBe(1);
  });

  it.each([
    ['the API is another version', '0000000', '{"openapi":"3.1.1","paths":{}}'],
    ['the start page comes instead of the API', undefined, '<!doctype html>'],
  ])('fails without waking the database when %s', async (_, liveCommit, answer) => {
    apiCommit = liveCommit;
    answers['/api/openapi/v1.json'] = answer;

    expect((await check()).exitCode).toBe(1);
    expect(asked).not.toContain('/api/v1/status');
  });

  it('says what is wrong', async () => {
    answers['/api/v1/status'] = undefined;
    expect((await check('--database')).output).toContain('/api/v1/status answered 502');

    apiCommit = '0000000';
    expect((await check()).output).toContain('The API runs 0000000.');
  });
});
