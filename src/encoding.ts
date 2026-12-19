/**
 * Text decoding and line handling.
 *
 * Supported input encodings: UTF-8 with or without a BOM, and UTF-16
 * (LE/BE) when it carries a BOM, because Windows tools still emit it.
 * Output is always UTF-8 and always LF, per the project contract.
 */

import { EncodingError } from './errors.ts';

/** Decode raw file bytes into text, honouring (and stripping) a BOM. */
export function decodeText(bytes: Uint8Array): string {
  // UTF-16 BOMs first: FF FE could otherwise look like invalid UTF-8.
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  }
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new EncodingError('file is not valid UTF-8 (UTF-8, UTF-8 BOM or UTF-16 with BOM are supported)');
  }
  // A UTF-8 BOM decodes to U+FEFF; drop it.
  return text.startsWith('\uFEFF') ? text.slice(1) : text;
}

/** Split text into lines, accepting CRLF, LF and CR endings. */
export function splitLines(text: string): string[] {
  return text.split(/\r\n|\n|\r/);
}

/** Join lines for output: always LF. */
export function joinLines(lines: readonly string[]): string {
  return lines.join('\n');
}
