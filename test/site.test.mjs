import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

const SITE_CSP = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; form-action 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; upgrade-insecure-requests";
const PAGE_CSP = SITE_CSP.replace("; frame-ancestors 'none'", '');
const REFERENCE_SHA256 = 'b7f145b6dc111bc6f9baff72b33ffc89d847305371582297282b41e7a7a5b8ef';

test('publish directory and redirects stay as they were', () => {
  const toml = read('netlify.toml');
  assert.match(toml, /\[build\]\s+publish = "\."/);
  assert.equal(toml.includes('[[redirects]]'), false);
  assert.equal(toml.includes('command ='), false);
  assert.equal(read('offline/_redirects'), '/*  /index.html  404\n');
});

test('every response gets the security headers the pages need', () => {
  const toml = read('netlify.toml');
  assert.match(toml, /X-Frame-Options = "DENY"/);
  assert.match(toml, /X-Content-Type-Options = "nosniff"/);
  assert.match(toml, /Referrer-Policy = "strict-origin-when-cross-origin"/);
  assert.match(toml, /Permissions-Policy = "accelerometer=\(\), camera=\(\), geolocation=\(\), gyroscope=\(\), magnetometer=\(\), microphone=\(\), usb=\(\)"/);
  assert.match(toml, /Cross-Origin-Opener-Policy = "same-origin"/);
  assert.match(toml, /Cross-Origin-Resource-Policy = "same-origin"/);
  assert.ok(toml.includes(`Content-Security-Policy = "${SITE_CSP}"`));
});

test('home page policy is stricter and external links do not hand over window.opener', () => {
  const html = read('index.html');
  assert.match(html, /name="referrer" content="strict-origin-when-cross-origin"/);
  assert.match(html, /http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'"/);
  assert.equal(html.includes('frame-ancestors'), false);
  const links = [...html.matchAll(/<a\s[^>]*href="(https:[^"]+)"[^>]*>/g)];
  assert.ok(links.length >= 4);
  for (const link of links) {
    assert.match(link[0], /rel="noopener"/, link[1]);
  }
});

test('california page allows its own fonts and scripts and hardens the inquiry form', () => {
  const html = read('live-snapshot-2026-10-19/index.html');
  assert.ok(html.includes(`content="${PAGE_CSP}"`));
  assert.equal(html.includes('frame-ancestors'), false);
  assert.match(html, /name="lifeline-inquiry"/);
  assert.match(html, /netlify-honeypot="bot-field"/);
  assert.match(html, /accept-charset="UTF-8"/);
  assert.match(html, /name="bot-field" tabindex="-1" autocomplete="off"/);
  assert.match(html, /name="name"[^>]*maxlength="200"[^>]*autocomplete="name"/);
  assert.match(html, /name="email"[^>]*type="email"[^>]*maxlength="254"[^>]*autocomplete="email"/);
  assert.match(html, /name="company"[^>]*maxlength="200"[^>]*autocomplete="organization"/);
  assert.match(html, /name="ai"[^>]*maxlength="4000"/);
  for (const href of [
    'https://claimfreepatch.netlify.app/',
    'https://deadlinesf.net/',
  ]) {
    const tags = [...html.matchAll(new RegExp(`<a\\s[^>]*href=(['"])${href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\1[^>]*>`, 'g'))];
    assert.ok(tags.length > 0, href);
    for (const tag of tags) assert.match(tag[0], /rel="noopener"/, tag[0]);
  }
});

test('archived live page is unchanged', () => {
  const bytes = readFileSync(join(root, 'live-snapshot-2026-10-19/index.live-2026-10-19.html'));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), REFERENCE_SHA256);
});

test('offer data on the california page still parses and matches the price list', () => {
  const html = read('live-snapshot-2026-10-19/index.html');
  const block = html.match(/<script type="application\/ld\+json">\s*([\s\S]*?)\s*<\/script>/);
  assert.ok(block);
  const data = JSON.parse(block[1]);
  const offers = data.hasOfferCatalog.itemListElement.map((item) => item.price);
  assert.deepEqual(offers, ['0', '3500.00', '50000.00', '120000.00']);
  assert.match(html, />\$3,500</);
  assert.match(html, />\$50,000</);
  assert.match(html, />\$120,000</);
});

test('pages do not use eval, innerHTML, or javascript urls', () => {
  const banned = [/eval\s*\(/, /innerHTML/, /document\.write/, /javascript:/i];
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      if (name === '.git' || name === 'node_modules' || name === 'test') continue;
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(html|js|mjs)$/.test(name)) files.push(path);
    }
  };
  walk(root);
  assert.ok(files.length >= 3);
  for (const path of files) {
    const text = readFileSync(path, 'utf8');
    for (const pattern of banned) {
      assert.equal(pattern.test(text), false, `${relative(root, path)} matched ${pattern}`);
    }
  }
});
