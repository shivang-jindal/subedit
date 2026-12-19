/**
 * Timecode helpers. Every cue time is kept as integer milliseconds so
 * rounding never accumulates across shift/scale operations.
 *
 * Negative timestamps are parsed (a broken file may contain them) so that
 * `subedit check` can report them instead of crashing; formatting clamps
 * them to zero because no subtitle format can represent a negative time.
 */

import { FormatError } from './errors.ts';

/** Matches `[-]H:MM:SS.mmm` or `[-]MM:SS,mmm` (SRT and WebVTT share the shape). */
const CLOCK_RE = /^(-)?(?:(\d+):)?(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?$/;

/** Matches ASS/SSA `[-]H:MM:SS.cc` (centiseconds). */
const ASS_RE = /^(-)?(\d+):(\d{2}):(\d{2})\.(\d{2})$/;

/**
 * Parse an SRT/WebVTT timestamp (`00:01:02,500`, `0:01:02.5`, `90:00.000`)
 * into milliseconds. Hours are optional and fractions may have 1-3 digits.
 */
export function parseClock(text: string): number {
  const m = CLOCK_RE.exec(text.trim());
  if (!m) throw new FormatError(`invalid timestamp: "${text}"`);
  const sign = m[1] ? -1 : 1;
  const hasHours = m[2] !== undefined;
  const hours = hasHours ? Number(m[2]) : 0;
  const minutes = Number(m[3]);
  const seconds = Number(m[4]);
  const fraction = m[5] ?? '0';
  if (seconds > 59 || (hasHours && minutes > 59)) {
    throw new FormatError(`invalid timestamp: "${text}" (minutes/seconds must be < 60)`);
  }
  const ms = hours * 3_600_000 + minutes * 60_000 + seconds * 1000 + Number(fraction.padEnd(3, '0'));
  return sign * ms;
}

/** Format milliseconds as SRT `HH:MM:SS,mmm`. Negative values clamp to zero. */
export function formatSrtTime(ms: number): string {
  const t = clampMs(ms);
  const hours = Math.floor(t / 3_600_000);
  const minutes = Math.floor((t % 3_600_000) / 60_000);
  const seconds = Math.floor((t % 60_000) / 1000);
  const millis = t % 1000;
  return `${pad(hours, 2)}:${pad(minutes, 2)}:${pad(seconds, 2)},${pad(millis, 3)}`;
}

/** Format milliseconds as WebVTT `HH:MM:SS.mmm`. */
export function formatVttTime(ms: number): string {
  return formatSrtTime(ms).replace(',', '.');
}

/** Format milliseconds as ASS/SSA `H:MM:SS.cc` (centiseconds, rounded). */
export function formatAssTime(ms: number): string {
  const t = clampMs(ms);
  const hours = Math.floor(t / 3_600_000);
  const minutes = Math.floor((t % 3_600_000) / 60_000);
  const seconds = Math.floor((t % 60_000) / 1000);
  const centis = Math.round((t % 1000) / 10);
  // Rounding 995..999ms gives 100 centiseconds, which must carry.
  let s = seconds;
  let m = minutes;
  let h = hours;
  let c = centis;
  if (c >= 100) {
    c -= 100;
    s += 1;
  }
  if (s >= 60) {
    s -= 60;
    m += 1;
  }
  if (m >= 60) {
    m -= 60;
    h += 1;
  }
  return `${h}:${pad(m, 2)}:${pad(s, 2)}.${pad(c, 2)}`;
}

/** Parse an ASS/SSA `H:MM:SS.cc` timestamp into milliseconds. */
export function parseAssTime(text: string): number {
  const m = ASS_RE.exec(text.trim());
  if (!m) throw new FormatError(`invalid ASS timestamp: "${text}"`);
  const sign = m[1] ? -1 : 1;
  const hours = Number(m[2]);
  const minutes = Number(m[3]);
  const seconds = Number(m[4]);
  const centis = Number(m[5]);
  if (minutes > 59 || seconds > 59) {
    throw new FormatError(`invalid ASS timestamp: "${text}" (minutes/seconds must be < 60)`);
  }
  return sign * (hours * 3_600_000 + minutes * 60_000 + seconds * 1000 + centis * 10);
}

/** Split a `start --> end rest` line; `rest` carries VTT settings or SRT coordinates. */
export function splitTimingLine(line: string): { startText: string; endText: string; rest: string } | null {
  const arrow = line.indexOf('-->');
  if (arrow < 0) return null;
  const startText = line.slice(0, arrow).trim();
  const after = line.slice(arrow + 3).trim();
  const match = /^(\S+)(?:\s+(.*))?$/.exec(after);
  if (!match) return null;
  return { startText, endText: match[1] ?? '', rest: match[2] ?? '' };
}

function clampMs(ms: number): number {
  if (!Number.isFinite(ms)) throw new FormatError(`invalid time value: ${ms}`);
  return Math.max(0, Math.round(ms));
}

function pad(value: number, width: number): string {
  return String(value).padStart(width, '0');
}
