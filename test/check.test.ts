import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { checkDocument } from '../src/check.ts';
import { decodeText } from '../src/encoding.ts';
import { parseSrt } from '../src/srt.ts';
import type { SubtitleDocument } from '../src/types.ts';

const fixture = (name: string): string => decodeText(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));

test('checkDocument reports overlaps, short, long, zero-duration and empty cues with line numbers', () => {
  const { doc, cueLines } = parseSrt(fixture('check-bad.srt'));
  const findings = checkDocument(doc, cueLines);

  assert.deepEqual(
    findings.map((finding) => finding.line).sort((a, b) => a - b),
    [6, 6, 10, 14, 18, 18],
  );

  const messages = findings.map((finding) => finding.message);
  assert.ok(messages.some((message) => message.includes('overlaps the previous cue by 1000 ms')));
  assert.ok(messages.some((message) => message.includes('overlaps the previous cue by 100 ms')));
  assert.ok(messages.some((message) => message.includes('too short')));
  assert.ok(messages.some((message) => message.includes('too long')));
  assert.ok(messages.some((message) => message.includes('ends at or before it starts')));
  assert.ok(messages.some((message) => message.includes('no text')));
});

test('checkDocument labels severities', () => {
  const { doc, cueLines } = parseSrt(fixture('check-bad.srt'));
  const findings = checkDocument(doc, cueLines);
  assert.equal(findings.filter((finding) => finding.severity === 'error').length, 4);
  assert.equal(findings.filter((finding) => finding.severity === 'warning').length, 2);
});

test('checkDocument reports negative times', () => {
  const { doc, cueLines } = parseSrt(fixture('negative.srt'));
  const findings = checkDocument(doc, cueLines);
  assert.equal(findings.length, 1);
  assert.equal(findings[0]!.line, 2);
  assert.match(findings[0]!.message, /negative time/);
});

test('checkDocument finds nothing in a clean file', () => {
  const { doc, cueLines } = parseSrt(fixture('basic.srt'));
  assert.deepEqual(checkDocument(doc, cueLines), []);
});

test('checkDocument honours custom duration thresholds', () => {
  const doc: SubtitleDocument = { format: 'srt', cues: [{ start: 0, end: 800, lines: ['x'] }] };
  assert.deepEqual(checkDocument(doc, [1]), []);
  assert.match(checkDocument(doc, [1], { minCueMs: 1000 })[0]!.message, /too short/);

  const long: SubtitleDocument = { format: 'srt', cues: [{ start: 0, end: 12_000, lines: ['x'] }] };
  assert.match(checkDocument(long, [1])[0]!.message, /too long/);
  assert.deepEqual(checkDocument(long, [1], { maxCueMs: 20_000 }), []);
});
