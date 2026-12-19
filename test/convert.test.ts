import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { parseAss } from '../src/ass.ts';
import { detectFormat } from '../src/detect.ts';
import { convertDocument } from '../src/edit.ts';
import { decodeText } from '../src/encoding.ts';
import { parseSubtitle, writeSubtitle } from '../src/formats.ts';
import { parseSrt } from '../src/srt.ts';
import { parseVtt } from '../src/vtt.ts';

const fixture = (name: string): string => decodeText(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));

test('convert srt to vtt keeps text and retimes', () => {
  const doc = parseSrt(fixture('basic.srt')).doc;
  const text = writeSubtitle(convertDocument(doc, 'vtt'));
  assert.match(text, /^WEBVTT\n\n/);
  assert.match(text, /00:00:01\.000 --> 00:00:02\.500\nHello, world!/);
  assert.equal(parseVtt(text).doc.cues.length, 3);
});

test('convert vtt to srt strips VTT-only tags and decodes entities', () => {
  const doc = parseVtt('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n<v Bob>Hi &amp; bye <c.green>now</c>\n').doc;
  const srt = writeSubtitle(convertDocument(doc, 'srt'));
  assert.match(srt, /Hi & bye now/);
});

test('convert ass to srt strips override blocks and keeps line breaks', () => {
  const doc = parseAss(fixture('basic.ass')).doc;
  const text = writeSubtitle(convertDocument(doc, 'srt'));
  assert.match(text, /Italic\nSecond line/);
  assert.doesNotMatch(text, /\{\\i1\}/);
});

test('convert srt to ass maps basic HTML tags to override tags', () => {
  const doc = parseSrt('1\n00:00:01,000 --> 00:00:02,000\n<i>Hi</i>\n').doc;
  const text = writeSubtitle(convertDocument(doc, 'ass'));
  assert.match(text, /Dialogue: 0,0:00:01\.00,0:00:02\.00,Default,,0,0,0,,\{\\i1\}Hi\{\\i0\}/);
});

test('convert to the same format keeps the document untouched', () => {
  const doc = parseAss(fixture('basic.ass')).doc;
  assert.equal(convertDocument(doc, 'ass'), doc);
});

test('detectFormat sniffs content', () => {
  assert.equal(detectFormat(fixture('basic.srt')), 'srt');
  assert.equal(detectFormat(fixture('basic.vtt')), 'vtt');
  assert.equal(detectFormat(fixture('basic.ass')), 'ass');
});

test('detectFormat falls back to the extension and rejects unknown input', () => {
  assert.equal(detectFormat('', 'movie.srt'), 'srt');
  assert.equal(detectFormat('', 'movie.SSA'), 'ass');
  assert.throws(() => detectFormat('plain text', 'notes.txt'), /could not detect subtitle format/);
});

test('parseSubtitle dispatches by format', () => {
  assert.equal(parseSubtitle(fixture('basic.vtt'), 'vtt').doc.cues.length, 2);
});
