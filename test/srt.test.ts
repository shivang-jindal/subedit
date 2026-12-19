import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { decodeText } from '../src/encoding.ts';
import { parseSrt, writeSrt } from '../src/srt.ts';

const fixture = (name: string): string => decodeText(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));

test('parseSrt reads cues, times and text from a real file', () => {
  const { doc, cueLines } = parseSrt(fixture('basic.srt'));
  assert.equal(doc.format, 'srt');
  assert.equal(doc.cues.length, 3);
  assert.deepEqual(cueLines, [2, 6, 11]);
  assert.deepEqual(doc.cues[0], { start: 1000, end: 2500, lines: ['Hello, world!'] });
  assert.deepEqual(doc.cues[1]!.lines, ['<i>Second</i> cue', 'with two lines']);
  assert.equal(doc.cues[2]!.start, 5000);
});

test('parseSrt tolerates missing indices and missing blank separators', () => {
  const { doc } = parseSrt(fixture('loose.srt'));
  assert.equal(doc.cues.length, 2);
  assert.deepEqual(doc.cues.map((cue) => cue.lines), [['First'], ['Second']]);
});

test('parseSrt throws with the line number on a broken timing line', () => {
  assert.throws(() => parseSrt(fixture('broken.srt')), /line 2: expected a timing line/);
});

test('parseSrt accepts CRLF input', () => {
  const { doc } = parseSrt('1\r\n00:00:01,000 --> 00:00:02,000\r\nHi\r\n');
  assert.deepEqual(doc.cues[0], { start: 1000, end: 2000, lines: ['Hi'] });
});

test('writeSrt renumbers cues from 1 and formats times', () => {
  const doc = {
    format: 'srt' as const,
    cues: [
      { start: 1000, end: 2000, lines: ['a'] },
      { start: 65_000, end: 66_500, lines: ['b', 'c'] },
    ],
  };
  assert.equal(writeSrt(doc), '1\n00:00:01,000 --> 00:00:02,000\na\n\n2\n00:01:05,000 --> 00:01:06,500\nb\nc\n');
});

test('parseSrt(writeSrt(x)) round-trips cues', () => {
  const first = parseSrt(fixture('basic.srt')).doc;
  const second = parseSrt(writeSrt(first)).doc;
  assert.deepEqual(second.cues, first.cues);
});

test('writeSrt returns an empty string for an empty document', () => {
  assert.equal(writeSrt({ format: 'srt', cues: [] }), '');
});
