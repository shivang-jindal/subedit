/**
 * Editing operations: convert between formats, shift, scale and clean.
 * All functions are pure: they take a document and return a new one.
 */

import { UsageError } from './errors.ts';
import { DEFAULT_MAX_CPS } from './stats.ts';
import { assLineToPlain, collapseWhitespace, htmlLineToAss, htmlLineToPlain, stripStylingTags } from './text.ts';
import type { Cue, SubtitleDocument, SubtitleFormat } from './types.ts';

/** Parse `+1.5`, `-0.25` or `2` seconds into milliseconds. */
export function parseSecondsToMs(text: string): number {
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text.trim())) {
    throw new UsageError(`invalid duration: "${text}" (expected seconds, e.g. 1.5 or -0.25)`);
  }
  return Math.round(Number(text) * 1000);
}

/** Parse `25/23.976` or `1.042` into a positive factor. */
export function parseFactor(text: string): number {
  const parts = text.split('/');
  if (parts.length > 2) {
    throw new UsageError(`invalid factor: "${text}" (expected a number or a ratio like 25/23.976)`);
  }
  const values = parts.map((part) => part.trim());
  if (values.some((part) => !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(part))) {
    throw new UsageError(`invalid factor: "${text}" (expected a number or a ratio like 25/23.976)`);
  }
  const numerator = Number(values[0]);
  const denominator = values.length === 2 ? Number(values[1]) : 1;
  if (denominator === 0) throw new UsageError(`invalid factor: "${text}" (division by zero)`);
  const factor = numerator / denominator;
  if (!Number.isFinite(factor) || factor <= 0) {
    throw new UsageError(`invalid factor: "${text}" (must be a positive number)`);
  }
  return factor;
}

/** Move every cue by `ms` milliseconds; times never go below zero. */
export function shiftDocument(doc: SubtitleDocument, ms: number): SubtitleDocument {
  return {
    ...doc,
    cues: doc.cues.map((cue) => ({ ...cue, start: shift(cue.start, ms), end: shift(cue.end, ms) })),
  };
}

function shift(time: number, ms: number): number {
  return Math.max(0, Math.round(time + ms));
}

/** Scale every cue time by `factor` (e.g. 25/23.976 to fix a frame-rate mismatch). */
export function scaleDocument(doc: SubtitleDocument, factor: number): SubtitleDocument {
  return {
    ...doc,
    cues: doc.cues.map((cue) => ({
      ...cue,
      start: Math.max(0, Math.round(cue.start * factor)),
      end: Math.max(0, Math.round(cue.end * factor)),
    })),
  };
}

/**
 * Convert a document to another format.
 *
 * Markup is translated on the way: ASS override blocks are dropped when
 * leaving ASS, VTT-only tags are dropped when leaving VTT, and `<i>/<b>/<u>`
 * become ASS override tags when entering ASS. Converting to the same format
 * keeps the document untouched (the writer still normalises it).
 */
export function convertDocument(doc: SubtitleDocument, to: SubtitleFormat): SubtitleDocument {
  if (doc.format === to) return doc;

  const cues: Cue[] = doc.cues.map((cue) => {
    let lines = cue.lines;
    if (doc.format === 'ass') {
      lines = lines.map(assLineToPlain);
    } else if (doc.format === 'vtt') {
      lines = lines.map((line) => htmlLineToPlain(line, true));
    }
    if (to === 'ass') {
      lines = lines.map(htmlLineToAss);
    }
    return { start: cue.start, end: cue.end, lines };
  });

  return { format: to, cues };
}

export interface CleanOptions {
  /** Reading-speed budget in characters per second used for the merge decision. */
  maxCps?: number;
}

export interface CleanResult {
  doc: SubtitleDocument;
  /** Cues whose text changed. */
  changed: number;
  /** Multi-line cues folded into one line. */
  merged: number;
  /** Cues dropped because they had no text left. */
  dropped: number;
}

/**
 * Clean cue text: strip styling tags, collapse whitespace, drop empty lines
 * and empty cues, and fold a multi-line cue into one line when the cue is on
 * screen long enough to read the merged line at `maxCps`.
 */
export function cleanDocument(doc: SubtitleDocument, options: CleanOptions = {}): CleanResult {
  const maxCps = options.maxCps ?? DEFAULT_MAX_CPS;
  const cues: Cue[] = [];
  let changed = 0;
  let merged = 0;
  let dropped = 0;

  for (const cue of doc.cues) {
    const cleaned = cue.lines.map((line) => collapseWhitespace(stripStylingTags(line))).filter((line) => line !== '');
    let lines = cleaned;

    if (lines.length > 1) {
      const joined = lines.join(' ');
      const duration = Math.max(0, cue.end - cue.start);
      if (duration >= (joined.length / maxCps) * 1000) {
        lines = [joined];
        merged += 1;
      }
    }

    if (lines.length === 0) {
      dropped += 1;
      continue;
    }
    if (lines.length !== cue.lines.length || lines.some((line, index) => line !== cue.lines[index])) {
      changed += 1;
    }
    cues.push({ ...cue, lines });
  }

  return { doc: { ...doc, cues }, changed, merged, dropped };
}
