import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { parseAss, writeAss } from '../src/ass.ts';
import { decodeText } from '../src/encoding.ts';

const fixture = (name: string): string => decodeText(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));

test('parseAss reads script info, styles and dialogue cues', () => {
  const { doc, cueLines } = parseAss(fixture('basic.ass'));
  assert.equal(doc.format, 'ass');
  assert.deepEqual(cueLines, [13, 14]);
  assert.deepEqual(doc.scriptInfo, ['Title: Sample', 'ScriptType: v4.00+']);
  assert.equal(doc.styles!.length, 3);
  assert.equal(doc.cues.length, 2);
  assert.deepEqual(doc.cues[0], {
    start: 1000,
    end: 2500,
    lines: ['Hello, ASS!'],
    extra: { Layer: '0', Style: 'Default', Name: '', MarginL: '0', MarginR: '0', MarginV: '0', Effect: '' },
  });
  assert.deepEqual(doc.cues[1]!.lines, ['{\\i1}Italic{\\i0}', 'Second line']);
  assert.equal(doc.cues[1]!.extra!.Style, 'Top');
  assert.equal(doc.cues[1]!.extra!.Name, 'Speaker');
});

test('parseAss keeps commas inside the Text field', () => {
  const { doc } = parseAss(fixture('basic.ass'));
  assert.equal(doc.cues[0]!.lines.join('\\N'), 'Hello, ASS!');
});

test('parseAss follows the Format line field order', () => {
  const { doc } = parseAss(fixture('reordered.ass'));
  assert.equal(doc.cues[0]!.start, 3000);
  assert.equal(doc.cues[0]!.end, 4000);
});

test('parseAss reads SSA [V4 Styles] files', () => {
  const { doc } = parseAss(fixture('basic.ssa'));
  assert.equal(doc.cues.length, 1);
  assert.deepEqual(doc.cues[0]!.lines, ['SSA line']);
  assert.equal(doc.styles!.length, 2);
});

test('writeAss keeps script info, styles and event columns across a round trip', () => {
  const parsed = parseAss(fixture('basic.ass')).doc;
  const again = parseAss(writeAss(parsed)).doc;
  assert.deepEqual(again.scriptInfo, parsed.scriptInfo);
  assert.deepEqual(again.styles, parsed.styles);
  assert.deepEqual(
    again.cues.map((cue) => [cue.start, cue.end, cue.lines, cue.extra]),
    parsed.cues.map((cue) => [cue.start, cue.end, cue.lines, cue.extra]),
  );
});

test('writeAss generates a default header and style for non-ASS input', () => {
  const text = writeAss({ format: 'ass', cues: [{ start: 1000, end: 2000, lines: ['Hi'] }] });
  assert.match(text, /\[Script Info\]/);
  assert.match(text, /\[V4\+ Styles\]/);
  assert.match(text, /Style: Default,Arial/);
  assert.match(text, /Dialogue: 0,0:00:01\.00,0:00:02\.00,Default,,0,0,0,,Hi/);
});

test('writeAss clamps negative times to zero', () => {
  const text = writeAss({ format: 'ass', cues: [{ start: -1000, end: 2000, lines: ['Hi'] }] });
  assert.match(text, /Dialogue: 0,0:00:00\.00,0:00:02\.00/);
});

test('parseAss rejects Dialogue lines with too few fields', () => {
  const text =
    '[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: 0,0:00:01.00\n';
  assert.throws(() => parseAss(text), /fewer fields/);
});
