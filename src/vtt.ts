/**
 * WebVTT (.vtt) reader and writer.
 *
 * The `WEBVTT` header and its metadata are accepted, `NOTE`/`STYLE`/`REGION`
 * blocks are skipped, cue identifiers and cue settings are preserved on
 * output. Timestamps accept the short `MM:SS.mmm` form as well as
 * `HH:MM:SS.mmm`.
 */

import { splitLines } from './encoding.ts';
import { FormatError } from './errors.ts';
import { formatVttTime, parseClock, splitTimingLine } from './time.ts';
import type { Cue, ParsedSubtitle, SubtitleDocument } from './types.ts';

interface VttTiming {
  start: number;
  end: number;
  settings: string;
}

/** Parse a VTT timing line, throwing a FormatError carrying the line number. */
function parseTiming(line: string, lineNo: number): VttTiming {
  const parts = splitTimingLine(line);
  if (!parts) throw new FormatError(`line ${lineNo}: expected a timing line "HH:MM:SS.mmm --> HH:MM:SS.mmm"`);
  try {
    return { start: parseClock(parts.startText), end: parseClock(parts.endText), settings: parts.rest };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new FormatError(`line ${lineNo}: ${message}`);
  }
}

function isTiming(line: string): boolean {
  const parts = splitTimingLine(line);
  if (!parts) return false;
  try {
    parseClock(parts.startText);
    parseClock(parts.endText);
    return true;
  } catch {
    return false;
  }
}

export function parseVtt(text: string): ParsedSubtitle {
  const lines = splitLines(text);
  const cues: Cue[] = [];
  const cueLines: number[] = [];
  let i = 0;

  while (i < lines.length && lines[i]!.trim() === '') i += 1;
  if (i >= lines.length || !/^WEBVTT(?:\s|$)/.test(lines[i]!.trim())) {
    throw new FormatError(`line ${i + 1}: missing "WEBVTT" header`);
  }
  i += 1;
  // Header metadata runs until the first blank line - but never swallow a
  // timing line: a file missing the blank separator would lose every cue.
  const vttHeader: string[] = [];
  while (i < lines.length && lines[i]!.trim() !== '' && !isTiming(lines[i]!)) {
    vttHeader.push(lines[i]!);
    i += 1;
  }

  while (i < lines.length) {
    while (i < lines.length && lines[i]!.trim() === '') i += 1;
    if (i >= lines.length) break;

    // NOTE / STYLE / REGION blocks carry no cues.
    if (/^(?:NOTE|STYLE|REGION)\b/.test(lines[i]!.trim())) {
      while (i < lines.length && lines[i]!.trim() !== '') i += 1;
      continue;
    }

    let id: string | undefined;
    if (!isTiming(lines[i]!)) {
      id = lines[i]!;
      i += 1;
      if (i >= lines.length || !isTiming(lines[i]!)) {
        throw new FormatError(`line ${i + 1}: expected a WebVTT timing line after cue identifier "${id}"`);
      }
    }

    const timingLineNo = i + 1;
    const timing = parseTiming(lines[i]!, timingLineNo);
    i += 1;

    const cueText: string[] = [];
    while (i < lines.length && lines[i]!.trim() !== '') {
      cueText.push(lines[i]!);
      i += 1;
    }

    const cue: Cue = { start: timing.start, end: timing.end, lines: cueText };
    if (id !== undefined) cue.id = id;
    if (timing.settings !== '') cue.settings = timing.settings;
    cues.push(cue);
    cueLines.push(timingLineNo);
  }

  const doc: SubtitleDocument = { format: 'vtt', cues };
  if (vttHeader.length > 0) doc.vttHeader = vttHeader;
  return { doc, cueLines };
}

export function writeVtt(doc: SubtitleDocument): string {
  const header = ['WEBVTT', ...(doc.vttHeader ?? [])].join('\n');
  const blocks = doc.cues.map((cue) => {
    const timing = `${formatVttTime(cue.start)} --> ${formatVttTime(cue.end)}`;
    const head = cue.settings ? `${timing} ${cue.settings}` : timing;
    const lines = cue.id !== undefined ? [cue.id, head, ...cue.lines] : [head, ...cue.lines];
    return lines.join('\n');
  });
  if (blocks.length === 0) return `${header}\n`;
  return `${header}\n\n${blocks.join('\n\n')}\n`;
}
