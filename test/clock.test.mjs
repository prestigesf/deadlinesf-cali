import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'live-snapshot-2026-10-19/index.html'), 'utf8');
const block = html.match(/\/\* deadline-clock \*\/([\s\S]*?)\/\* \/deadline-clock \*\//);
assert.ok(block, 'clock block missing from the page');
const sandbox = {};
vm.runInNewContext(block[1], sandbox);
const clock = sandbox.deadlineClock;

function legacy(target, now) {
  let diff = target - now;
  const elapsed = diff < 0;
  if (elapsed) diff = -diff;
  const days = Math.floor(diff / 86400000);
  diff -= days * 86400000;
  const hours = Math.floor(diff / 3600000);
  diff -= hours * 3600000;
  const minutes = Math.floor(diff / 60000);
  diff -= minutes * 60000;
  const seconds = Math.floor(diff / 1000);
  return { elapsed, days, hours, minutes, seconds };
}

test('split matches the previous countdown for every offset that fits on the clock', () => {
  const target = Date.parse('2026-08-02T00:00:00-07:00');
  const samples = [0, 1, 999, 1000, 59999, 60000, 3599999, 3600000, 86400000, 90061000];
  for (let day = 0; day <= 400; day += 1) samples.push(day * 86400000 + (day * 13) % 86400000);
  for (const offset of samples) {
    for (const sign of [1, -1]) {
      const now = target - sign * offset;
      const got = clock.split(target, now);
      assert.deepEqual({
        elapsed: got.elapsed,
        days: got.days,
        hours: got.hours,
        minutes: got.minutes,
        seconds: got.seconds
      }, legacy(target, now), 'offset ' + (sign * offset));
    }
  }
});

test('split refuses values that would render as NaN', () => {
  assert.equal(clock.split(NaN, 0), null);
  assert.equal(clock.split(0, Infinity), null);
  assert.equal(clock.split('100', 0), null);
  assert.equal(clock.split(0, null), null);
  assert.equal(clock.split(undefined, 1), null);
});

test('pad2 keeps the two-digit clock and does not invent a number', () => {
  assert.equal(clock.pad2(0), '00');
  assert.equal(clock.pad2(5), '05');
  assert.equal(clock.pad2(59), '59');
  assert.equal(clock.pad2(124), '124');
  assert.equal(clock.pad2(-1), '--');
  assert.equal(clock.pad2(NaN), '--');
});

test('the page stops the timer while hidden and does not throw when a node is missing', () => {
  assert.match(html, /if \(!el \|\| el\.textContent === value\) return;/);
  assert.match(html, /if \(!parts\) return;/);
  assert.match(html, /if \(document\.hidden\) disarmClock\(\);/);
  assert.match(html, /clearInterval\(clockTimer\)/);
  assert.equal(html.includes("document.getElementById('d').textContent"), false);
});
