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

export interface CheckOptions {
  /** Cues shorter than this many milliseconds are warnings. Defaults to MIN_CUE_MS. */
  minCueMs?: number;
  /** Cues longer than this many milliseconds are warnings. Defaults to MAX_CUE_MS. */
  maxCueMs?: number;
}

/** Visible text of a cue: styling tags stripped, lines joined, ends trimmed. */
export function plainCueText(cue: Cue): string {
  return cue.lines
    .map((line) => stripStylingTags(line))
    .join(' ')
    .trim();
}

export function checkDocument(
  doc: SubtitleDocument,
  cueLines: readonly number[],
  options: CheckOptions = {},
): Finding[] {
  const minCueMs = options.minCueMs ?? MIN_CUE_MS;
  const maxCueMs = options.maxCueMs ?? MAX_CUE_MS;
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
      if (duration < minCueMs) {
        findings.push({
          line,
          severity: 'warning',
          message: `cue is too short (${duration} ms, minimum ${minCueMs} ms)`,
        });
      }
      if (duration > maxCueMs) {
        findings.push({
          line,
          severity: 'warning',
          message: `cue is too long (${(duration / 1000).toFixed(1)} s, maximum ${maxCueMs / 1000} s)`,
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
