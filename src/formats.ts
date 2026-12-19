/** Format dispatch: parse text into a document, write a document back to text. */

import { parseAss, writeAss } from './ass.ts';
import { parseSrt, writeSrt } from './srt.ts';
import { parseVtt, writeVtt } from './vtt.ts';
import type { ParsedSubtitle, SubtitleDocument, SubtitleFormat } from './types.ts';

export function parseSubtitle(text: string, format: SubtitleFormat): ParsedSubtitle {
  switch (format) {
    case 'srt':
      return parseSrt(text);
    case 'vtt':
      return parseVtt(text);
    case 'ass':
      return parseAss(text);
  }
}

export function writeSubtitle(doc: SubtitleDocument): string {
  switch (doc.format) {
    case 'srt':
      return writeSrt(doc);
    case 'vtt':
      return writeVtt(doc);
    case 'ass':
      return writeAss(doc);
  }
}
