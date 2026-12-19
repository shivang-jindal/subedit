/** Statistics: cue count, durations and reading speed (characters per second). */

import { plainCueText } from './check.ts';
import type { SubtitleDocument, SubtitleFormat } from './types.ts';

/** Faster than this many characters per second is considered too fast to read. */
export const DEFAULT_MAX_CPS = 20;

export interface CueSpeed {
  /** 1-based cue number. */
  index: number;
  /** Source line of the cue. */
  line: number;
  chars: number;
  durationMs: number;
  cps: number;
}

export interface Stats {
  format: SubtitleFormat;
  cues: number;
  /** First cue start to last cue end. */
  spanMs: number;
  /** Sum of every cue duration (can exceed the span when cues overlap). */
  totalCueMs: number;
  averageCueMs: number;
  averageCps: number;
  maxCps: number;
  /** Cues faster than the threshold, slowest first. */
  fast: CueSpeed[];
}

export function computeStats(doc: SubtitleDocument, cueLines: readonly number[], maxCps: number = DEFAULT_MAX_CPS): Stats {
  const speeds: CueSpeed[] = [];
  let totalCueMs = 0;
  let totalChars = 0;

  doc.cues.forEach((cue, index) => {
    const chars = plainCueText(cue).length;
    const durationMs = Math.max(0, cue.end - cue.start);
    const cps = durationMs > 0 ? (chars / durationMs) * 1000 : chars > 0 ? Number.POSITIVE_INFINITY : 0;
    totalCueMs += durationMs;
    totalChars += chars;
    speeds.push({ index: index + 1, line: cueLines[index] ?? 0, chars, durationMs, cps });
  });

  const starts = doc.cues.map((cue) => cue.start);
  const ends = doc.cues.map((cue) => cue.end);
  const spanMs = doc.cues.length === 0 ? 0 : Math.max(0, Math.max(...ends) - Math.min(...starts));

  const maxSpeed = speeds.reduce((max, speed) => (speed.cps > max ? speed.cps : max), 0);
  const totalSeconds = totalCueMs / 1000;
  const averageCps = totalSeconds > 0 ? totalChars / totalSeconds : 0;

  return {
    format: doc.format,
    cues: doc.cues.length,
    spanMs,
    totalCueMs,
    averageCueMs: doc.cues.length === 0 ? 0 : totalCueMs / doc.cues.length,
    averageCps,
    maxCps: maxSpeed,
    fast: speeds.filter((speed) => speed.cps > maxCps).sort((a, b) => b.cps - a.cps),
  };
}
