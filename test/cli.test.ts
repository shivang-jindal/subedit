import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

import { runCli } from '../src/cli.ts';
import { decodeText } from '../src/encoding.ts';

const fixture = (name: string): Buffer => readFileSync(new URL(`./fixtures/${name}`, import.meta.url));
const work = mkdtempSync(join(tmpdir(), 'subedit-test-'));
after(() => rmSync(work, { recursive: true, force: true }));

let counter = 0;
function tempFile(name: string, content: string | Uint8Array): string {
  const path = join(work, `${counter++}-${name}`);
  writeFileSync(path, content);
  return path;
}

test('cli: --help prints usage', () => {
  const result = runCli(['--help']);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /Usage:/);
  assert.match(result.stdout, /convert <in>/);
});

test('cli: --version prints the version', () => {
  assert.match(runCli(['--version']).stdout, /^subedit \d+\.\d+\.\d+\n$/);
});

test('cli: no arguments prints help', () => {
  const result = runCli([]);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /Usage:/);
});

test('cli: unknown command is a usage error', () => {
  const result = runCli(['frobnicate']);
  assert.equal(result.code, 2);
  assert.match(result.stderr, /unknown command/);
});

test('cli: convert prints to stdout without --out', () => {
  const input = tempFile('in.srt', fixture('basic.srt'));
  const result = runCli(['convert', input, '--to', 'vtt']);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /^WEBVTT/);
});

test('cli: convert writes --out', () => {
  const input = tempFile('in.srt', fixture('basic.srt'));
  const out = join(work, 'out.ass');
  const result = runCli(['convert', input, '--to=ass', '--out', out]);
  assert.equal(result.code, 0);
  assert.match(result.stderr, /wrote/);
  assert.match(decodeText(readFileSync(out)), /\[Events\]/);
});

test('cli: convert requires --to', () => {
  const input = tempFile('in.srt', fixture('basic.srt'));
  const result = runCli(['convert', input]);
  assert.equal(result.code, 2);
  assert.match(result.stderr, /--to/);
});

test('cli: shift rewrites the input file in place with LF endings', () => {
  const input = tempFile('in.srt', '1\r\n00:00:01,000 --> 00:00:02,000\r\nHi\r\n');
  const result = runCli(['shift', input, '--by', '+1.5']);
  assert.equal(result.code, 0);
  const text = decodeText(readFileSync(input));
  assert.doesNotMatch(text, /\r/);
  assert.match(text, /00:00:02,500 --> 00:00:03,500/);
});

test('cli: scale --out - prints to stdout', () => {
  const input = tempFile('in.srt', '1\n00:00:10,000 --> 00:00:20,000\nHi\n');
  const result = runCli(['scale', input, '--factor', '25/24', '--out', '-']);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /00:00:10,417 --> 00:00:20,833/);
});

test('cli: clean reports what it changed', () => {
  const input = tempFile('in.srt', '1\n00:00:01,000 --> 00:00:05,000\n<i>Hello</i>\nworld\n');
  const result = runCli(['clean', input, '--out', '-']);
  assert.equal(result.code, 0);
  assert.match(result.stderr, /1 merged/);
  assert.match(result.stdout, /Hello world/);
});

test('cli: check exits 1 on problems and reports line numbers', () => {
  const input = tempFile('bad.srt', fixture('check-bad.srt'));
  const result = runCli(['check', input]);
  assert.equal(result.code, 1);
  assert.match(result.stdout, /line 6:/);
  assert.match(result.stdout, /6 problems/);
});

test('cli: check exits 0 on a clean file', () => {
  const input = tempFile('ok.srt', fixture('basic.srt'));
  const result = runCli(['check', input]);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /OK, no problems found/);
});

test('cli: stats prints counts and flags fast cues', () => {
  const input = tempFile('fast.srt', fixture('fast.srt'));
  const result = runCli(['stats', input]);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /Cues: 1/);
  assert.match(result.stdout, /Fast cues/);
  assert.match(result.stdout, /37\.5 chars\/sec/);
});

test('cli: stats --max-cps changes the fast threshold', () => {
  const input = tempFile('in.srt', fixture('basic.srt'));
  const result = runCli(['stats', input, '--max-cps', '5']);
  assert.match(result.stdout, /Fast cues \(> 5 chars\/sec\)/);
});

test('cli: missing file is a runtime error', () => {
  const result = runCli(['check', join(work, 'does-not-exist.srt')]);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /file not found/);
});

test('cli: unknown option is a usage error', () => {
  const result = runCli(['stats', 'x.srt', '--nope']);
  assert.equal(result.code, 2);
  assert.match(result.stderr, /unknown option/);
});

test('cli: a value option does not take the next option as its value', () => {
  const input = tempFile('in.srt', fixture('basic.srt'));
  const result = runCli(['shift', input, '--by', '--out', '-']);
  assert.equal(result.code, 2);
  assert.match(result.stderr, /--by needs a value/);
});

test('cli: options that a command ignores are rejected', () => {
  const input = tempFile('in.srt', fixture('basic.srt'));
  const result = runCli(['check', input, '--out', '-']);
  assert.equal(result.code, 2);
  assert.match(result.stderr, /--out is not valid for "check"/);
});

test('cli: check --min-duration tightens the short-cue warning', () => {
  const input = tempFile('short.srt', '1\n00:00:01,000 --> 00:00:01,800\nHi\n');
  assert.equal(runCli(['check', input]).code, 0);
  const result = runCli(['check', input, '--min-duration', '1000']);
  assert.equal(result.code, 1);
  assert.match(result.stdout, /too short/);
});

test('cli: check rejects a non-numeric threshold', () => {
  const input = tempFile('in.srt', fixture('basic.srt'));
  const result = runCli(['check', input, '--min-duration', 'soon']);
  assert.equal(result.code, 2);
  assert.match(result.stderr, /invalid duration/);
});
