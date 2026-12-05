import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'live-snapshot-2026-10-19/index.html'), 'utf8');
const block = html.match(/\/\* canvas-budget \*\/([\s\S]*?)\/\* \/canvas-budget \*\//);
assert.ok(block, 'canvas budget missing from the page');
const sandbox = {};
vm.runInNewContext(block[1], sandbox);
const budget = sandbox.canvasBudget;

test('backing store stays exact at 1x and 2x and caps anything sharper', () => {
  assert.equal(budget.ratio(1), 1);
  assert.equal(budget.ratio(2), 2);
  assert.equal(budget.ratio(3), 2);
  assert.equal(budget.ratio(0), 1);
  assert.equal(budget.ratio(NaN), 1);
  assert.deepEqual(
    plain(budget.buffer(1920, 1080, 1)),
    { width: 1920, height: 1080, pixels: 1920 * 1080, ratio: 1 }
  );
  assert.deepEqual(
    plain(budget.buffer(1920, 1080, 2)),
    { width: 3840, height: 2160, pixels: 1920 * 1080 * 4, ratio: 2 }
  );
  const capped = plain(budget.buffer(1920, 1080, 3));
  const uncapped = 1920 * 1080 * 9;
  assert.equal(capped.pixels, 1920 * 1080 * 4);
  assert.ok(capped.pixels < uncapped);
  assert.deepEqual(plain(budget.buffer(0, 1080, 2)), { width: 0, height: 0, pixels: 0, ratio: 2 });
});

test('canvases skip a same-size resize, pause while hidden, and survive a lost context', () => {
  assert.equal((html.match(/buf\.width === bufW && buf\.height === bufH/g) || []).length, 2);
  assert.match(html, /getContext\('2d', \{ alpha: false \}\)/);
  assert.match(html, /getContext\('2d', \{ alpha: true \}\)/);
  assert.equal((html.match(/e\.preventDefault\(\); alive = false/g) || []).length, 2);
  assert.match(html, /if \(!baseGrad \|\| baseH !== H\)/);
  assert.match(html, /if \(!alive \|\| document\.hidden \|\| W < 1 \|\| H < 1\) return;/);
  assert.equal(html.includes('for (var d of drops)'), false);
  assert.equal(html.includes('for(var p of dots)'), false);
  assert.match(html, /j\.tent > 1 \? \(j\.tent - 1\) : 1/);
});

function plain(value) {
  return {
    width: value.width,
    height: value.height,
    pixels: value.pixels,
    ratio: value.ratio
  };
}
