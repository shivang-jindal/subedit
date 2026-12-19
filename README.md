# subedit

A zero-dependency subtitle toolkit for Node 24. Convert, retime, clean and validate SRT, WebVTT and ASS/SSA files from one small CLI, without a GUI, an account or a build step.

Paid subtitle editors charge for basic retiming; `subedit` is a scriptable replacement: fix a 23.976 vs 25 fps drift, shift a whole file by 1.5s, strip styling noise or check a file before delivery with one command.

```sh
node src/cli.ts scale movie.srt --factor 25/23.976
```

## Features

- Reads and writes **SRT**, **WebVTT** and **ASS/SSA** subtitles.
- `convert`, `shift`, `scale`, `clean`, `check`, `stats` and `completions` commands.
- Shell completions for bash, zsh, fish and PowerShell.
- SRT cue indices are renumbered on write; VTT cue ids, settings and header metadata survive; ASS Script Info, styles and event columns survive an ASS round trip.
- Reads UTF-8 (with or without BOM) and UTF-16 with BOM; always writes UTF-8 without BOM and LF line endings.
- No runtime dependencies, no build step: TypeScript runs directly on Node 24 via type stripping.
- 89 tests with `node:test` and real fixture files for all three formats.

## Requirements

Node.js 24 or newer.

## Usage

```sh
git clone https://github.com/shivang-jindal/subedit.git
cd subedit
node src/cli.ts --help
```

To get a global `subedit` command, run `npm link` from the checkout.

```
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
```

`--out -` writes to stdout for the editing commands.

### Examples

```sh
# Convert SRT to WebVTT, writing a new file
subedit convert movie.srt --to vtt --out movie.vtt

# Retime a file that starts 1.5s too early (rewrites movie.srt in place)
subedit shift movie.srt --by -1.5

# Fix a 25 -> 23.976 fps mismatch
subedit scale movie.srt --factor 25/23.976

# Strip tags, tidy whitespace and merge multi-line cues that stay readable
subedit clean movie.srt

# Validate before delivery: exit code 1 when anything is wrong
subedit check movie.srt

# Inspect reading speed
subedit stats movie.srt --max-cps 17
```

## Commands

### convert

`subedit convert <in> --to <format> [--out <file>]`

Converts between `srt`, `vtt` and `ass`. Markup is translated as far as each format allows: ASS override blocks are dropped when leaving ASS, WebVTT-only tags are dropped when leaving WebVTT, and `<i>/<b>/<u>` become `{\i1}`-style overrides when entering ASS. Without `--out` the result goes to stdout.

### shift

`subedit shift <in> --by <seconds> [--out <file>]`

Moves every cue by a signed number of seconds (`+1.5`, `-0.25`, `2`). Times never go below zero. Rewrites the input in place unless `--out` is given.

### scale

`subedit scale <in> --factor <ratio> [--out <file>]`

Multiplies every cue time by a factor. Accepts a plain number (`1.042`) or a ratio (`25/23.976`). Rewrites the input in place unless `--out` is given.

### clean

`subedit clean <in> [--out <file>] [--max-cps N]`

- Strips styling tags (`<i>`, `{\an8}`, VTT tags...) and decodes entities.
- Collapses runs of whitespace and drops empty lines and empty cues.
- Folds a multi-line cue into one line when the cue stays on screen long enough to read the merged line at `--max-cps` (default 20 chars/sec).

Rewrites the input in place unless `--out` is given.

### check

`subedit check <in> [--min-duration <ms>] [--max-duration <ms>]`

Reports, each with its source line number:

- cues with negative times
- cues that end at or before they start
- overlapping cues (compared with the previous cue in file order)
- empty cues
- cues shorter than 500 ms or longer than 10 s (warnings; tune with `--min-duration` / `--max-duration`, in milliseconds)

Exits with code 1 when anything is reported, 0 when the file is clean.

### stats

`subedit stats <in> [--max-cps N]`

Prints cue count, span, total cue time, average cue duration and reading speed, and lists every cue faster than `--max-cps` (default 20 chars/sec) with its line number.

### completions

`subedit completions <bash|zsh|fish|powershell>`

Prints a completion script for the shell: every command and its options.

```sh
# bash
subedit completions bash > ~/.local/share/bash-completion/completions/subedit

# zsh (a directory on your $fpath)
subedit completions zsh > "${fpath[1]}/_subedit"

# fish
subedit completions fish > ~/.config/fish/completions/subedit.fish

# PowerShell (appended to your profile)
subedit completions powershell >> $PROFILE
```

## Exit codes

| Code | Meaning |
| ---- | ------- |
| 0 | Success |
| 1 | Problems found (`check`) or a runtime error (unreadable file, bad format) |
| 2 | Usage error (unknown command or option, missing value) |

## Formats and encodings

- The input format is detected from the file content; the extension is only a fallback.
- SRT indices are optional on read and renumbered from 1 on write.
- WebVTT cue identifiers and cue settings are preserved; header metadata lines are kept; `NOTE`, `STYLE` and `REGION` blocks are skipped.
- ASS/SSA `[Script Info]` and style lines are preserved when writing ASS; event columns such as `Style`, `Layer` and `Name` are kept per cue.
- Input may be UTF-8 (with or without BOM) or UTF-16 with BOM. Output is always UTF-8 without BOM with LF line endings, regardless of the input's line endings.

## Limits

- Not a renderer: there is no burn-in, video muxing or preview.
- No SDH/hearing-impaired cue merging and no karaoke/word-level timing editing.
- Cross-format markup is best effort: only `<i>`, `<b>` and `<u>` are translated; other styling is dropped.
- SSA files are parsed as ASS and their styles are re-written under `[V4+ Styles]`; `[Fonts]`, `[Graphics]` and `Comment:` lines are dropped.
- ASS Dialogue `Text` must be the last event field, as the format specifies.
- `check` compares cues in file order, so out-of-order files are not re-sorted.
- Shifting a file earlier than its first cue clamps times at zero.

## Development

```sh
node --test          # run the test suite
node src/cli.ts --help
```

There is no install step, build step or runtime dependency.

## License

[MIT](LICENSE)
