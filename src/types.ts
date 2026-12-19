/** Supported subtitle formats. */
export type SubtitleFormat = 'srt' | 'vtt' | 'ass';

export const SUBTITLE_FORMATS: readonly SubtitleFormat[] = ['srt', 'vtt', 'ass'];

export function isSubtitleFormat(value: string): value is SubtitleFormat {
  return (SUBTITLE_FORMATS as readonly string[]).includes(value);
}

/** One subtitle cue, independent of the file format it came from. */
export interface Cue {
  /** Start time in milliseconds. */
  start: number;
  /** End time in milliseconds. */
  end: number;
  /** One entry per displayed line (a line may be empty inside a cue). */
  lines: string[];
  /** WebVTT cue identifier, kept verbatim when re-writing VTT. */
  id?: string;
  /** WebVTT cue settings (`align:start position:10%`), kept verbatim on VTT output. */
  settings?: string;
  /** Format-specific passthrough columns (ASS event fields such as Style or Layer). */
  extra?: Record<string, string>;
}

/** A parsed subtitle document plus whatever format-specific data must survive a round trip. */
export interface SubtitleDocument {
  format: SubtitleFormat;
  cues: Cue[];
  /** ASS/SSA `[Script Info]` lines (in `Key: Value` form, order preserved). */
  scriptInfo?: string[];
  /** ASS/SSA style lines (`Format:` and `Style:` entries). */
  styles?: string[];
  /** WebVTT header metadata lines (for example `Kind: captions`), order preserved. */
  vttHeader?: string[];
}

/** A parsed file with the 1-based source line of each cue (for diagnostics). */
export interface ParsedSubtitle {
  doc: SubtitleDocument;
  /** cueLines[i] is the line of cue i's timing/Dialogue line. */
  cueLines: number[];
}

/** A check finding: message, source line (0 = file level) and severity. */
export interface Finding {
  line: number;
  severity: 'error' | 'warning';
  message: string;
}
