import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  formatAssTime,
  formatSrtTime,
  formatVttTime,
  parseAssTime,
  parseClock,
  splitTimingLine,
} from '../src/time.ts';

test('parseClock accepts SRT comma and VTT dot fractions', () => {
  assert.equal(parseClock('00:00:01,500'), 1500);
  assert.equal(parseClock('00:00:01.5'), 1500);
  assert.equal(parseClock('1:02:03.004'), 3_723_004);
});

test('parseClock accepts the short MM:SS form and minutes over 59 without hours', () => {
  assert.equal(parseClock('90:00.000'), 5_400_000);
  assert.equal(parseClock('01:02.250'), 62_250);
});

test('parseClock rejects garbage and out-of-range fields', () => {
  assert.throws(() => parseClock('nope'), /invalid timestamp/);
  assert.throws(() => parseClock('00:90:00.000'), /invalid timestamp/);
  assert.throws(() => parseClock('00:00:75.000'), /invalid timestamp/);
});

test('parseClock accepts negative timestamps so check can report them', () => {
  assert.equal(parseClock('-00:00:01,000'), -1000);
});

test('formatSrtTime pads fields and clamps negatives to zero', () => {
  assert.equal(formatSrtTime(0), '00:00:00,000');
  assert.equal(formatSrtTime(3_723_004), '01:02:03,004');
  assert.equal(formatSrtTime(-500), '00:00:00,000');
});

test('formatVttTime uses a dot instead of a comma', () => {
  assert.equal(formatVttTime(1500), '00:00:01.500');
});

test('formatAssTime rounds centiseconds and carries into seconds', () => {
  assert.equal(formatAssTime(1500), '0:00:01.50');
  assert.equal(formatAssTime(59_999), '0:01:00.00');
  assert.equal(formatAssTime(3_723_004), '1:02:03.00');
});

test('parseAssTime parses H:MM:SS.cc', () => {
  assert.equal(parseAssTime('0:00:01.50'), 1500);
  assert.equal(parseAssTime('1:02:03.04'), 3_723_040);
  assert.throws(() => parseAssTime('1:2:3.4'), /invalid ASS timestamp/);
});

test('splitTimingLine separates start, end and trailing settings', () => {
  assert.deepEqual(splitTimingLine('00:00:01.000 --> 00:00:02.000 align:start'), {
    startText: '00:00:01.000',
    endText: '00:00:02.000',
    rest: 'align:start',
  });
  assert.equal(splitTimingLine('no arrow here'), null);
});
