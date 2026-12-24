import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

describe('the content policy in public/_headers', () => {
  const [, policy] = /Content-Security-Policy: (.*)/.exec(read('public/_headers')) ?? ['', ''];
  const rule = (name: string) =>
    policy
      .split(';')
      .map((part) => part.trim().split(' '))
      .find(([first]) => first === name)
      ?.slice(1);

  it('lets only those scripts run inside the page that src/index.html has', () => {
    const scripts = [...read('src/index.html').matchAll(/<script>([\s\S]*?)<\/script>/g)];
    const fingerprints = scripts.map(
      ([, text]) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`,
    );

    expect(fingerprints).toHaveLength(1);
    expect(rule('script-src')).toEqual(["'self'", "'wasm-unsafe-eval'", ...fingerprints]);
  });

  it('lets the models come: their thread, and their pictures, which the loader hands on as blobs', () => {
    expect(rule('worker-src')).toEqual(['blob:']);
    expect(rule('img-src')).toContain('blob:');
    expect(rule('connect-src')).toContain('blob:');
  });

  it('forbids whatever it does not name', () => {
    expect(rule('default-src')).toEqual(["'none'"]);
  });
});
