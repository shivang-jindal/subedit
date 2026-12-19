import assert from 'node:assert/strict';
import { test } from 'node:test';

import { decodeText, joinLines, splitLines } from '../src/encoding.ts';
import { EncodingError } from '../src/errors.ts';

test('decodeText strips a UTF-8 BOM', () => {
  const bytes = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('hello', 'utf8')]);
  assert.equal(decodeText(bytes), 'hello');
});

test('decodeText accepts plain UTF-8', () => {
  assert.equal(decodeText(Buffer.from('héllo wörld', 'utf8')), 'héllo wörld');
});

test('decodeText decodes UTF-16 LE and BE with a BOM', () => {
  const le = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('hi', 'utf16le')]);
  assert.equal(decodeText(le), 'hi');
  const be = Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from([0x00, 0x68, 0x00, 0x69])]);
  assert.equal(decodeText(be), 'hi');
});

test('decodeText rejects invalid UTF-8', () => {
  assert.throws(() => decodeText(Buffer.from([0xff, 0xff, 0xff])), EncodingError);
});

test('splitLines and joinLines handle CRLF, LF and CR', () => {
  assert.deepEqual(splitLines('a\r\nb\nc\rd'), ['a', 'b', 'c', 'd']);
  assert.equal(joinLines(['a', 'b']), 'a\nb');
});
