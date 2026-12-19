/** Detect the subtitle format from file content, with the extension as fallback. */

import { FormatError } from './errors.ts';
import type { SubtitleFormat } from './types.ts';

export function detectFormat(text: string, pathHint?: string): SubtitleFormat {
  const head = text.replace(/^\uFEFF/, '').trimStart();
  if (/^WEBVTT(?:\s|$)/.test(head)) return 'vtt';
  if (/^\[(?:Script Info|Events|V4\+? Styles)\]/im.test(head)) return 'ass';
  if (head.includes('-->')) return 'srt';

  const ext = pathHint?.toLowerCase().split('.').pop();
  if (ext === 'srt') return 'srt';
  if (ext === 'vtt') return 'vtt';
  if (ext === 'ass' || ext === 'ssa') return 'ass';

  throw new FormatError('could not detect subtitle format (expected SRT, WebVTT or ASS/SSA)');
}
