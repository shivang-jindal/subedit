import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { decodeText } from '../src/encoding.ts';
import { parseSrt } from '../src/srt.ts';
import { computeStats } from '../src/stats.ts';

const fixture = (name: string): string => decodeText(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));

test('computeStats counts cues, durations and reading speed', () => {
  const { doc, cueLines } = parseSrt(fixture('basic.srt'));
  const stats = computeStats(doc, cueLines);
  assert.equal(stats.cues, 3);
  assert.equal(stats.spanMs, 5000);
  assert.equal(stats.totalCueMs, 4500);
  assert.equal(stats.averageCueMs, 1500);
  assert.equal(stats.maxCps, 12.5);
  assert.deepEqual(stats.fast, []);
});

test('computeStats flags cues faster than the threshold', () => {
  const { doc, cueLines } = parseSrt(fixture('fast.srt'));
  const stats = computeStats(doc, cueLines);
  assert.equal(stats.fast.length, 1);
  assert.equal(stats.fast[0]!.cps, 37.5);
  assert.equal(stats.fast[0]!.chars, 75);
  assert.equal(stats.fast[0]!.line, 2);
});

test('computeStats honours a custom threshold', () => {
  const { doc, cueLines } = parseSrt(fixture('basic.srt'));
  assert.equal(computeStats(doc, cueLines, 5).fast.length, 3);
});

test('computeStats handles an empty document', () => {
  const stats = computeStats({ format: 'srt', cues: [] }, []);
  assert.equal(stats.cues, 0);
  assert.equal(stats.spanMs, 0);
  assert.equal(stats.averageCps, 0);
  assert.deepEqual(stats.fast, []);
});
