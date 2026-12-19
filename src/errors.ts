/**
 * Errors raised for anything the user can fix: a bad file, a bad timecode,
 * an unsupported format. The CLI prints the message without a stack trace.
 */
export class SubtitleError extends Error {
  override name = 'SubtitleError';
}

/** Bad command-line usage (unknown option, missing value); the CLI exits with 2. */
export class UsageError extends SubtitleError {
  override name = 'UsageError';
}

/** Error raised when an input file cannot be decoded as subtitle text. */
export class EncodingError extends SubtitleError {
  override name = 'EncodingError';
}

/** Error raised when a file does not contain the expected subtitle format. */
export class FormatError extends SubtitleError {
  override name = 'FormatError';
}
