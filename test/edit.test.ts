import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cleanDocument, parseFactor, parseSecondsToMs, scaleDocument, shiftDocument } from '../src/edit.ts';
import { parseSrt } from '../src/srt.ts';

test('parseSecondsToMs accepts signed decimals', () => {
  assert.equal(parseSecondsToMs('1.5'), 1500);
  assert.equal(parseSecondsToMs('+1.5'), 1500);
  assert.equal(parseSecondsToMs('-0.25'), -250);
  assert.equal(parseSecondsToMs('.5'), 500);
});

test('parseSecondsToMs rejects garbage', () => {
  assert.throws(() => parseSecondsToMs('soon'), /invalid duration/);
  assert.throws(() => parseSecondsToMs(''), /invalid duration/);
});

test('parseFactor accepts ratios and plain numbers', () => {
  assert.equal(parseFactor('25/23.976'), 25 / 23.976);
  assert.equal(parseFactor('2'), 2);
  assert.throws(() => parseFactor('1/0'), /division by zero/);
  assert.throws(() => parseFactor('abc'), /invalid factor/);
  assert.throws(() => parseFactor('1/2/3'), /invalid factor/);
});

test('shiftDocument moves times and clamps at zero', () => {
  const doc = parseSrt('1\n00:00:01,000 --> 00:00:02,000\nHi\n').doc;
  assert.deepEqual(shiftDocument(doc, 1500).cues[0], { start: 2500, end: 3500, lines: ['Hi'] });
  assert.deepEqual(shiftDocument(doc, -1500).cues[0], { start: 0, end: 500, lines: ['Hi'] });
});

test('scaleDocument scales times by a factor', () => {
  const doc = parseSrt('1\n00:00:10,000 --> 00:00:20,000\nHi\n').doc;
  assert.deepEqual(scaleDocument(doc, 2).cues[0], { start: 20_000, end: 40_000, lines: ['Hi'] });
  assert.equal(scaleDocument(doc, 25 / 24).cues[0]!.start, 10_417);
});

test('cleanDocument strips tags, collapses whitespace and drops empty cues', () => {
  const doc = parseSrt('1\n00:00:01,000 --> 00:00:04,000\n<i>Hello</i>   world\n\n2\n00:00:05,000 --> 00:00:06,000\n{\\an8}\n').doc;
  const result = cleanDocument(doc);
  assert.deepEqual(result.doc.cues, [{ start: 1000, end: 4000, lines: ['Hello world'] }]);
  assert.equal(result.dropped, 1);
  assert.equal(result.changed, 1);
  assert.equal(result.merged, 0);
});

test('cleanDocument merges multi-line cues only when the merged line is readable', () => {
  const readable = parseSrt('1\n00:00:00,000 --> 00:00:05,000\nFirst line\nSecond line\n').doc;
  const merged = cleanDocument(readable);
  assert.deepEqual(merged.doc.cues[0]!.lines, ['First line Second line']);
  assert.equal(merged.merged, 1);

  const tooFast = parseSrt('1\n00:00:00,000 --> 00:00:01,000\nFirst line\nSecond line\n').doc;
  const kept = cleanDocument(tooFast);
  assert.deepEqual(kept.doc.cues[0]!.lines, ['First line', 'Second line']);
  assert.equal(kept.merged, 0);
});
