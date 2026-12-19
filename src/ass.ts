/**
 * Advanced SubStation Alpha (.ass) / SubStation Alpha (.ssa) reader and writer.
 *
 * Cues come from `Dialogue:` lines in `[Events]`; the field order is taken from
 * the section's `Format:` line, so a file that swaps Start/End or adds columns
 * still parses. `[Script Info]` and style lines are kept so ASS -> ASS keeps
 * the look of the file, and event columns other than Start/End/Text (Style,
 * Layer, Name, margins, Effect) ride along on each cue.
 *
 * Text keeps ASS markup verbatim (`{\i1}`, `\N` splits into lines), so a
 * round trip is byte-stable apart from the timestamp formatting.
 */

import { splitLines } from './encoding.ts';
import { FormatError } from './errors.ts';
import { formatAssTime, parseAssTime } from './time.ts';
import type { Cue, ParsedSubtitle, SubtitleDocument } from './types.ts';

/** ASS event columns, used when an [Events] section has no Format line. */
const DEFAULT_EVENT_FORMAT = [
  'Layer',
  'Start',
  'End',
  'Style',
  'Name',
  'MarginL',
  'MarginR',
  'MarginV',
  'Effect',
  'Text',
];

/** The Format line written into [Events] on output. */
export const EVENT_FORMAT = `Format: ${DEFAULT_EVENT_FORMAT.join(', ')}`;

/** Canonical casing for the event columns we understand. */
const CANONICAL: Record<string, string> = {
  layer: 'Layer',
  marked: 'Marked',
  start: 'Start',
  end: 'End',
  style: 'Style',
  name: 'Name',
  marginl: 'MarginL',
  marginr: 'MarginR',
  marginv: 'MarginV',
  effect: 'Effect',
  text: 'Text',
};

const DEFAULT_SCRIPT_INFO = [
  'Title: Untitled',
  'ScriptType: v4.00+',
  'WrapStyle: 0',
  'ScaledBorderAndShadow: yes',
  'PlayResX: 1920',
  'PlayResY: 1080',
];

const DEFAULT_STYLE_FORMAT =
  'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding';

const DEFAULT_STYLE =
  'Style: Default,Arial,48,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,2,1,2,40,40,40,1';

/** Split a Dialogue body into exactly `count` fields; the last one keeps its commas. */
function splitFields(body: string, count: number, lineNo: number): string[] {
  const fields: string[] = [];
  let rest = body;
  for (let k = 0; k < count - 1; k += 1) {
    const comma = rest.indexOf(',');
    if (comma < 0) {
      throw new FormatError(`line ${lineNo}: Dialogue has fewer fields than the Format line (${count})`);
    }
    fields.push(rest.slice(0, comma));
    rest = rest.slice(comma + 1);
  }
  fields.push(rest);
  return fields;
}

export function parseAss(text: string): ParsedSubtitle {
  const lines = splitLines(text);
  const scriptInfo: string[] = [];
  const styles: string[] = [];
  const cues: Cue[] = [];
  const cueLines: number[] = [];
  let section = '';
  let eventFormat: string[] | null = null;

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i]!;
    const line = raw.trim();
    const lineNo = i + 1;

    if (line.startsWith('[') && line.endsWith(']')) {
      section = line.slice(1, -1).trim().toLowerCase();
      eventFormat = null;
      continue;
    }
    if (line === '' || line.startsWith(';')) continue;

    if (section === 'script info') {
      scriptInfo.push(raw.trimEnd());
      continue;
    }
    if (section === 'v4+ styles' || section === 'v4 styles') {
      if (/^(?:format|style)\s*:/i.test(line)) styles.push(raw.trimEnd());
      continue;
    }
    if (section !== 'events') continue;

    if (/^format\s*:/i.test(line)) {
      eventFormat = line
        .slice(line.indexOf(':') + 1)
        .split(',')
        .map((field) => field.trim().toLowerCase())
        .filter((field) => field !== '');
      continue;
    }
    if (!/^dialogue\s*:/i.test(line)) continue; // Comment: and friends carry no cue

    const format = eventFormat ?? DEFAULT_EVENT_FORMAT.map((field) => field.toLowerCase());
    const body = line.slice(line.indexOf(':') + 1).trim();
    const fields = splitFields(body, format.length, lineNo);
    const values = new Map<string, string>();
    format.forEach((name, index) => values.set(name, fields[index] ?? ''));

    const startText = values.get('start');
    const endText = values.get('end');
    if (startText === undefined || endText === undefined) {
      throw new FormatError(`line ${lineNo}: Events Format is missing Start or End`);
    }
    const textIndex = format.indexOf('text');
    if (textIndex >= 0 && textIndex !== format.length - 1) {
      throw new FormatError(`line ${lineNo}: unsupported Events Format (Text must be the last field)`);
    }

    let start: number;
    let end: number;
    try {
      start = parseAssTime(startText);
      end = parseAssTime(endText);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new FormatError(`line ${lineNo}: ${message}`);
    }

    const textValue = textIndex >= 0 ? (values.get('text') ?? '') : '';
    const cueText = textValue === '' ? [] : textValue.split('\\N');

    const extra: Record<string, string> = {};
    for (const [name, value] of values) {
      if (name === 'start' || name === 'end' || name === 'text') continue;
      extra[CANONICAL[name] ?? name] = value;
    }

    const cue: Cue = { start, end, lines: cueText };
    if (Object.keys(extra).length > 0) cue.extra = extra;
    cues.push(cue);
    cueLines.push(lineNo);
  }

  const doc: SubtitleDocument = { format: 'ass', cues };
  if (scriptInfo.length > 0) doc.scriptInfo = scriptInfo;
  if (styles.length > 0) doc.styles = styles;
  return { doc, cueLines };
}

export function writeAss(doc: SubtitleDocument): string {
  const info = doc.scriptInfo !== undefined && doc.scriptInfo.length > 0 ? doc.scriptInfo : DEFAULT_SCRIPT_INFO;
  const styles = doc.styles !== undefined && doc.styles.length > 0 ? doc.styles : [DEFAULT_STYLE_FORMAT, DEFAULT_STYLE];

  const events = doc.cues.map((cue) => {
    const extra = cue.extra ?? {};
    const columns: Record<string, string> = {
      Layer: extra.Layer ?? '0',
      Start: formatAssTime(cue.start),
      End: formatAssTime(cue.end),
      Style: extra.Style ?? 'Default',
      Name: extra.Name ?? '',
      MarginL: extra.MarginL ?? '0',
      MarginR: extra.MarginR ?? '0',
      MarginV: extra.MarginV ?? '0',
      Effect: extra.Effect ?? '',
      Text: cue.lines.join('\\N'),
    };
    return `Dialogue: ${DEFAULT_EVENT_FORMAT.map((field) => columns[field] ?? '').join(',')}`;
  });

  const out = [
    '[Script Info]',
    ...info,
    '',
    '[V4+ Styles]',
    ...styles,
    '',
    '[Events]',
    EVENT_FORMAT,
    ...events,
  ];
  return `${out.join('\n')}\n`;
}
