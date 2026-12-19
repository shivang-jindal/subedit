/**
 * SubRip (.srt) reader and writer.
 *
 * Parsing is deliberately forgiving: numeric indices are optional, a missing
 * blank line between cues is tolerated, and SRT position coordinates after the
 * end timestamp are ignored. Cues keep their text verbatim, styling tags
 * included. Writing renumbers cues from 1 and always uses `HH:MM:SS,mmm`.
 */

import { splitLines } from './encoding.ts';
import { FormatError } from './errors.ts';
import { formatSrtTime, parseClock, splitTimingLine } from './time.ts';
import type { Cue, ParsedSubtitle, SubtitleDocument } from './types.ts';

interface Timing {
  start: number;
  end: number;
}

/** Parse a `start --> end` line, returning null when it is not a valid timing line. */
function tryParseTiming(line: string): Timing | null {
  const parts = splitTimingLine(line);
  if (!parts) return null;
  try {
    return { start: parseClock(parts.startText), end: parseClock(parts.endText) };
  } catch {
    return null;
  }
}

/** True when the line is a valid SRT timing line. */
export function isSrtTimingLine(line: string): boolean {
  return tryParseTiming(line) !== null;
}

export function parseSrt(text: string): ParsedSubtitle {
  const lines = splitLines(text);
  const cues: Cue[] = [];
  const cueLines: number[] = [];
  let i = 0;

  while (i < lines.length) {
    while (i < lines.length && lines[i]!.trim() === '') i += 1;
    if (i >= lines.length) break;

    // Optional numeric cue index; consume it even when the timing line after
    // it is broken so the error points at the line that is actually wrong.
    if (/^\d+$/.test(lines[i]!.trim()) && i + 1 < lines.length) {
      i += 1;
    }

    const timingLine = lines[i];
    const timing = timingLine === undefined ? null : tryParseTiming(timingLine);
    if (!timing) {
      throw new FormatError(
        `line ${i + 1}: expected a timing line "HH:MM:SS,mmm --> HH:MM:SS,mmm", got "${timingLine ?? ''}"`,
      );
    }
    const lineNo = i + 1;
    i += 1;

    const cueText: string[] = [];
    while (i < lines.length) {
      const line = lines[i]!;
      if (line.trim() === '') break;
      if (isSrtTimingLine(line)) break; // missing blank separator between cues
      if (/^\d+$/.test(line.trim()) && i + 1 < lines.length && isSrtTimingLine(lines[i + 1]!)) break; // next index
      cueText.push(line);
      i += 1;
    }

    cues.push({ start: timing.start, end: timing.end, lines: cueText });
    cueLines.push(lineNo);
  }

  return { doc: { format: 'srt', cues }, cueLines };
}

export function writeSrt(doc: SubtitleDocument): string {
  const blocks = doc.cues.map((cue, index) => {
    return [String(index + 1), `${formatSrtTime(cue.start)} --> ${formatSrtTime(cue.end)}`, ...cue.lines].join('\n');
  });
  if (blocks.length === 0) return '';
  return `${blocks.join('\n\n')}\n`;
}
