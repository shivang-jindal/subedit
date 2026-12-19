#!/usr/bin/env node
/**
 * subedit command line interface.
 *
 * `runCli` is pure with respect to the terminal: it takes argv and returns
 * { code, stdout, stderr }, which keeps it testable. File access still goes
 * through node:fs, so tests point it at a temporary directory.
 */

import { readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { checkDocument } from './check.ts';
import { completionScript } from './completions.ts';
import { decodeText } from './encoding.ts';
import { detectFormat } from './detect.ts';
import { cleanDocument, convertDocument, parseFactor, parseSecondsToMs, scaleDocument, shiftDocument } from './edit.ts';
import { SubtitleError, UsageError } from './errors.ts';
import { parseSubtitle, writeSubtitle } from './formats.ts';
import { computeStats, DEFAULT_MAX_CPS } from './stats.ts';
import { formatSrtTime } from './time.ts';
import { isSubtitleFormat } from './types.ts';
import type { Finding, ParsedSubtitle } from './types.ts';

const VERSION = '1.0.0';

const HELP = `subedit ${VERSION} - a zero-dependency subtitle toolkit

Usage:
  subedit <command> [options]

Commands:
  convert <in> --to srt|vtt|ass [--out file]   Convert between subtitle formats (prints to stdout without --out)
  shift <in> --by <seconds> [--out file]       Shift every cue (+1.5, -0.25); rewrites <in> without --out
  scale <in> --factor <ratio> [--out file]     Scale every cue (25/23.976 or 1.042); rewrites <in> without --out
  clean <in> [--out file] [--max-cps N]        Strip styling, collapse whitespace, merge readable multi-line cues
  check <in> [--min-duration ms] [--max-duration ms]
                                              Report overlapping, negative, short, long and empty cues
  stats <in> [--max-cps N]                     Cue count, duration and reading speed
  completions <bash|zsh|fish|powershell>      Print a shell completion script

Options:
  -h, --help      Show this help
  -V, --version   Show the version
  --out -         Write to stdout (editing commands)
  --min-duration <ms>  check: shortest acceptable cue (default 500)
  --max-duration <ms>  check: longest acceptable cue (default 10000)

Examples:
  subedit convert movie.srt --to vtt --out movie.vtt
  subedit shift movie.srt --by +1.5
  subedit scale movie.srt --factor 25/23.976
  subedit check movie.srt

Input: SRT, WebVTT or ASS/SSA, UTF-8 (with or without BOM) or UTF-16 with BOM.
Output: always UTF-8 without BOM, LF line endings.
Exit codes: 0 success, 1 problems found or runtime error, 2 usage error.
`;

export interface CliResult {
  code: number;
  stdout: string;
  stderr: string;
}

interface Args {
  command: string;
  positionals: string[];
  values: Map<string, string>;
  flags: Set<string>;
}

const VALUE_OPTIONS = new Set(['--to', '--out', '--by', '--factor', '--max-cps', '--min-duration', '--max-duration']);
const FLAG_OPTIONS = new Set(['--help', '-h', '--version', '-V']);

function parseArgs(argv: string[]): Args {
  const positionals: string[] = [];
  const values = new Map<string, string>();
  const flags = new Set<string>();

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === '--') {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (arg === '-' || !arg.startsWith('-')) {
      positionals.push(arg);
      continue;
    }
    const equals = arg.indexOf('=');
    const name = equals >= 0 ? arg.slice(0, equals) : arg;
    const inline = equals >= 0 ? arg.slice(equals + 1) : undefined;

    if (FLAG_OPTIONS.has(name)) {
      if (inline !== undefined) throw new UsageError(`option ${name} does not take a value`);
      flags.add(name);
      continue;
    }
    if (VALUE_OPTIONS.has(name)) {
      const value = inline ?? argv[i + 1];
      if (value === undefined) throw new UsageError(`option ${name} needs a value`);
      if (inline === undefined) {
        // A following option is a forgotten value, not a value: "--by --out"
        // must not turn "--out" into the shift amount.
        if (value === '' || value.startsWith('--') || value === '-h' || value === '-V') {
          throw new UsageError(`option ${name} needs a value`);
        }
        i += 1;
      }
      values.set(name, value);
      continue;
    }
    throw new UsageError(`unknown option: ${name}`);
  }

  const command = positionals.shift() ?? '';
  return { command, positionals, values, flags };
}

function ok(stdout: string): CliResult {
  return { code: 0, stdout, stderr: '' };
}

export function runCli(argv: string[]): CliResult {
  try {
    const args = parseArgs(argv);
    if (args.flags.has('--help') || args.flags.has('-h')) return ok(HELP);
    if (args.flags.has('--version') || args.flags.has('-V')) return ok(`subedit ${VERSION}\n`);
    if (args.command === '') return ok(HELP);

    switch (args.command) {
      case 'convert':
        return cmdConvert(args);
      case 'shift':
        return cmdShift(args);
      case 'scale':
        return cmdScale(args);
      case 'clean':
        return cmdClean(args);
      case 'check':
        return cmdCheck(args);
      case 'stats':
        return cmdStats(args);
      case 'completions': {
        assertOptions(args, []);
        const [shell, extra] = args.positionals;
        if (shell === undefined) throw new UsageError('completions needs a shell (bash, zsh, fish or powershell)');
        if (extra !== undefined) throw new UsageError(`unexpected argument: "${extra}"`);
        return ok(completionScript(shell));
      }
      default:
        throw new UsageError(`unknown command: "${args.command}" (expected convert, shift, scale, clean, check or stats)`);
    }
  } catch (error) {
    if (error instanceof UsageError) {
      return { code: 2, stdout: '', stderr: `subedit: ${error.message}\nRun "subedit --help" for usage.\n` };
    }
    if (error instanceof SubtitleError) {
      return { code: 1, stdout: '', stderr: `subedit: ${error.message}\n` };
    }
    throw error;
  }
}

function inputPath(args: Args): string {
  const [first, second] = args.positionals;
  if (first === undefined) throw new UsageError('missing input file');
  if (second !== undefined) throw new UsageError(`unexpected argument: "${second}"`);
  return first;
}

/** Reject options that the command would silently ignore. */
function assertOptions(args: Args, allowed: readonly string[]): void {
  const allowedSet = new Set(allowed);
  for (const name of args.values.keys()) {
    if (!allowedSet.has(name)) throw new UsageError(`option ${name} is not valid for "${args.command}"`);
  }
}

function loadDocument(path: string): ParsedSubtitle {
  let bytes: Uint8Array;
  try {
    bytes = readFileSync(path);
  } catch (error) {
    throw new SubtitleError(`cannot read ${path}: ${errnoMessage(error)}`);
  }
  const text = decodeText(bytes);
  return parseSubtitle(text, detectFormat(text, path));
}

function writeFileAtomic(path: string, text: string): void {
  const temp = `${path}.${process.pid}.subedit.tmp`;
  try {
    writeFileSync(temp, text, 'utf8');
    renameSync(temp, path);
  } catch (error) {
    try {
      rmSync(temp, { force: true });
    } catch {
      // Best effort: the original error is the one worth reporting.
    }
    throw new SubtitleError(`cannot write ${path}: ${errnoMessage(error)}`);
  }
}

function errnoMessage(error: unknown): string {
  const err = error as NodeJS.ErrnoException;
  switch (err.code) {
    case 'ENOENT':
      return 'file not found';
    case 'EACCES':
    case 'EPERM':
      return 'permission denied';
    case 'EISDIR':
      return 'is a directory';
    default:
      return err.message ?? String(error);
  }
}

function parseMaxCps(value: string | undefined): number {
  if (value === undefined) return DEFAULT_MAX_CPS;
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value.trim()) || Number(value) <= 0) {
    throw new UsageError(`invalid reading speed: "${value}" (expected a positive number of characters per second)`);
  }
  return Number(value);
}

function parseDurationOption(name: string, value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  if (!/^\d+$/.test(value.trim())) {
    throw new UsageError(`invalid duration for ${name}: "${value}" (expected whole milliseconds)`);
  }
  return Number(value);
}

function cmdConvert(args: Args): CliResult {
  assertOptions(args, ['--to', '--out']);
  const input = inputPath(args);
  const to = args.values.get('--to');
  if (to === undefined) throw new UsageError('convert needs --to srt|vtt|ass');
  if (!isSubtitleFormat(to)) throw new UsageError(`unsupported target format: "${to}" (expected srt, vtt or ass)`);

  const { doc } = loadDocument(input);
  const output = writeSubtitle(convertDocument(doc, to));
  const out = args.values.get('--out');
  if (out === undefined || out === '-') return ok(output);
  writeFileAtomic(out, output);
  return { code: 0, stdout: '', stderr: `wrote ${out}\n` };
}

function writeEdited(input: string, out: string | undefined, text: string, note = ''): CliResult {
  if (out === '-') return { code: 0, stdout: text, stderr: note };
  const target = out ?? input;
  writeFileAtomic(target, text);
  return { code: 0, stdout: '', stderr: `${note}wrote ${target}\n` };
}

function cmdShift(args: Args): CliResult {
  assertOptions(args, ['--by', '--out']);
  const input = inputPath(args);
  const by = args.values.get('--by');
  if (by === undefined) throw new UsageError('shift needs --by <seconds> (e.g. --by +1.5)');
  const ms = parseSecondsToMs(by);
  const { doc } = loadDocument(input);
  return writeEdited(input, args.values.get('--out'), writeSubtitle(shiftDocument(doc, ms)));
}

function cmdScale(args: Args): CliResult {
  assertOptions(args, ['--factor', '--out']);
  const input = inputPath(args);
  const factorText = args.values.get('--factor');
  if (factorText === undefined) throw new UsageError('scale needs --factor <ratio> (e.g. --factor 25/23.976)');
  const factor = parseFactor(factorText);
  const { doc } = loadDocument(input);
  return writeEdited(input, args.values.get('--out'), writeSubtitle(scaleDocument(doc, factor)));
}

function cmdClean(args: Args): CliResult {
  assertOptions(args, ['--out', '--max-cps']);
  const input = inputPath(args);
  const maxCps = parseMaxCps(args.values.get('--max-cps'));
  const { doc } = loadDocument(input);
  const result = cleanDocument(doc, { maxCps });
  const note = `${result.changed} cue(s) changed, ${result.merged} merged, ${result.dropped} dropped\n`;
  return writeEdited(input, args.values.get('--out'), writeSubtitle(result.doc), note);
}

function cmdCheck(args: Args): CliResult {
  assertOptions(args, ['--min-duration', '--max-duration']);
  const input = inputPath(args);
  const minCueMs = parseDurationOption('--min-duration', args.values.get('--min-duration'));
  const maxCueMs = parseDurationOption('--max-duration', args.values.get('--max-duration'));
  if (minCueMs !== undefined && maxCueMs !== undefined && minCueMs > maxCueMs) {
    throw new UsageError('--min-duration cannot be greater than --max-duration');
  }
  const { doc, cueLines } = loadDocument(input);
  const findings = checkDocument(doc, cueLines, { minCueMs, maxCueMs });
  return { code: findings.length > 0 ? 1 : 0, stdout: formatCheck(input, findings), stderr: '' };
}

function cmdStats(args: Args): CliResult {
  assertOptions(args, ['--max-cps']);
  const input = inputPath(args);
  const maxCps = parseMaxCps(args.values.get('--max-cps'));
  const { doc, cueLines } = loadDocument(input);
  return ok(formatStats(input, computeStats(doc, cueLines, maxCps), maxCps));
}

function formatCheck(path: string, findings: Finding[]): string {
  if (findings.length === 0) return `${path}: OK, no problems found\n`;
  const errors = findings.filter((finding) => finding.severity === 'error').length;
  const warnings = findings.length - errors;
  const head = `${path}: ${plural(findings.length, 'problem')} (${plural(errors, 'error')}, ${plural(warnings, 'warning')})`;
  const body = findings.map((finding) => `  line ${finding.line}: ${finding.severity}: ${finding.message}`);
  return `${[head, ...body].join('\n')}\n`;
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

function formatStats(path: string, stats: ReturnType<typeof computeStats>, maxCps: number): string {
  const lines = [
    `File: ${path}`,
    `Format: ${stats.format.toUpperCase()}`,
    `Cues: ${stats.cues}`,
    `Span: ${formatSrtTime(stats.spanMs)}`,
    `Total cue time: ${formatSrtTime(stats.totalCueMs)}`,
    `Average cue duration: ${(stats.averageCueMs / 1000).toFixed(2)}s`,
    `Reading speed: avg ${formatCps(stats.averageCps)} chars/sec, max ${formatCps(stats.maxCps)} chars/sec`,
  ];
  if (stats.fast.length === 0) {
    lines.push(`No cue is faster than ${maxCps} chars/sec`);
  } else {
    lines.push(`Fast cues (> ${maxCps} chars/sec):`);
    for (const cue of stats.fast) {
      lines.push(
        `  line ${cue.line}: cue ${cue.index} - ${formatCps(cue.cps)} chars/sec (${cue.chars} chars in ${(cue.durationMs / 1000).toFixed(1)}s)`,
      );
    }
  }
  return `${lines.join('\n')}\n`;
}

function formatCps(value: number): string {
  return Number.isFinite(value) ? value.toFixed(1) : 'inf';
}

/** True when this module is the entry point (not imported by tests). */
function isMainModule(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) return false;
  try {
    return realpathSync(resolve(entry)) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMainModule()) {
  const result = runCli(process.argv.slice(2));
  if (result.stdout !== '') process.stdout.write(result.stdout);
  if (result.stderr !== '') process.stderr.write(result.stderr);
  process.exitCode = result.code;
}
