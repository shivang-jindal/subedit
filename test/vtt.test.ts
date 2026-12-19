import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { decodeText } from '../src/encoding.ts';
import { parseVtt, writeVtt } from '../src/vtt.ts';

const fixture = (name: string): string => decodeText(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));

test('parseVtt reads the header, skips NOTE/STYLE and keeps ids and settings', () => {
  const { doc, cueLines } = parseVtt(fixture('basic.vtt'));
  assert.equal(doc.format, 'vtt');
  assert.equal(doc.cues.length, 2);
  assert.deepEqual(cueLines, [12, 15]);
  assert.equal(doc.cues[0]!.id, 'intro');
  assert.equal(doc.cues[0]!.settings, 'align:start position:10%');
  assert.deepEqual(doc.cues[0]!.lines, ['Hello <b>WebVTT</b>']);
  assert.equal(doc.cues[1]!.id, undefined);
});

test('parseVtt accepts the short MM:SS.mmm timestamp form', () => {
  const { doc } = parseVtt(fixture('timestamps.vtt'));
  assert.deepEqual(
    doc.cues.map((cue) => [cue.start, cue.end]),
    [
      [1000, 2000],
      [3_603_500, 3_604_000],
    ],
  );
});

test('parseVtt rejects a file without the WEBVTT header', () => {
  assert.throws(() => parseVtt('1\n00:00:01,000 --> 00:00:02,000\nHi\n'), /missing "WEBVTT" header/);
});

test('parseVtt accepts cues directly after the header without a blank line', () => {
  const { doc } = parseVtt('WEBVTT\n00:00:01.000 --> 00:00:02.000\nHi\n');
  assert.equal(doc.cues.length, 1);
  assert.deepEqual(doc.cues[0]!.lines, ['Hi']);
});

test('parseVtt rejects a cue id without a timing line', () => {
  assert.throws(() => parseVtt('WEBVTT\n\nid\nnot a timing line\n'), /expected a WebVTT timing line/);
});

test('writeVtt emits a header and preserves ids and settings', () => {
  const text = writeVtt({ format: 'vtt', cues: [{ id: 'x', settings: 'align:end', start: 1000, end: 2000, lines: ['Hi'] }] });
  assert.equal(text, 'WEBVTT\n\nx\n00:00:01.000 --> 00:00:02.000 align:end\nHi\n');
});

test('writeVtt with no cues is just the header', () => {
  assert.equal(writeVtt({ format: 'vtt', cues: [] }), 'WEBVTT\n');
});

test('parseVtt keeps header metadata and writeVtt emits it again', () => {
  const { doc } = parseVtt(fixture('basic.vtt'));
  assert.deepEqual(doc.vttHeader, ['Kind: captions', 'Language: en']);
  const text = writeVtt(doc);
  assert.match(text, /^WEBVTT\nKind: captions\nLanguage: en\n\n/);
});

test('a VTT file without metadata has no header lines', () => {
  const { doc } = parseVtt('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nHi\n');
  assert.equal(doc.vttHeader, undefined);
});
