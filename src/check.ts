/**
 * Validation rules for `subedit check`:
 *  - negative times, cues that end at or before they start
 *  - overlapping cues (compared with the previous cue in file order)
 *  - empty cues
 *  - cues shorter than 500 ms or longer than 10 s
 */

import { formatSrtTime } from './time.ts';
import { stripStylingTags } from './text.ts';
import type { Cue, Finding, SubtitleDocument } from './types.ts';

export const MIN_CUE_MS = 500;
export const MAX_CUE_MS = 10_000;

/** Visible text of a cue: styling tags stripped, lines joined, ends trimmed. */
export function plainCueText(cue: Cue): string {
  return cue.lines
    .map((line) => stripStylingTags(line))
    .join(' ')
    .trim();
}

export function checkDocument(doc: SubtitleDocument, cueLines: readonly number[]): Finding[] {
  const findings: Finding[] = [];
  let previous: Cue | undefined;
  let previousLine = 0;

  doc.cues.forEach((cue, index) => {
    const line = cueLines[index] ?? 0;

    if (cue.start < 0 || cue.end < 0) {
      findings.push({
        line,
        severity: 'error',
        message: `cue has a negative time (start ${cue.start} ms, end ${cue.end} ms)`,
      });
    }

    if (cue.end <= cue.start) {
      findings.push({
        line,
        severity: 'error',
        message: `cue ends at or before it starts (${formatSrtTime(cue.start)} --> ${formatSrtTime(cue.end)})`,
      });
    } else {
      const duration = cue.end - cue.start;
      if (duration < MIN_CUE_MS) {
        findings.push({
          line,
          severity: 'warning',
          message: `cue is too short (${duration} ms, minimum ${MIN_CUE_MS} ms)`,
        });
      }
      if (duration > MAX_CUE_MS) {
        findings.push({
          line,
          severity: 'warning',
          message: `cue is too long (${(duration / 1000).toFixed(1)} s, maximum ${MAX_CUE_MS / 1000} s)`,
        });
      }
    }

    if (plainCueText(cue) === '') {
      findings.push({ line, severity: 'error', message: 'cue has no text' });
    }

    if (previous !== undefined && cue.start < previous.end) {
      findings.push({
        line,
        severity: 'error',
        message: `cue overlaps the previous cue by ${previous.end - cue.start} ms (previous cue at line ${previousLine})`,
      });
    }

    previous = cue;
    previousLine = line;
  });

  return findings;
}
