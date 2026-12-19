/**
 * Text transforms shared by the format readers and the editing commands.
 * A "line" here is one displayed subtitle line, never a file line.
 */

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  '#39': "'",
  nbsp: ' ',
};

/** Decode the handful of entities SRT/WebVTT files actually contain. */
export function decodeEntities(text: string): string {
  return text.replace(/&(amp|lt|gt|quot|apos|#39|nbsp);/g, (match, name: string) => ENTITIES[name] ?? match);
}

/** Remove ASS override blocks (`{\i1}`) and ASS escapes (`\N`, `\h`) from one line. */
export function stripAssTags(line: string): string {
  return line.replace(/\{[^}]*\}/g, '').replace(/\\[Nnh]/g, ' ');
}

const BASIC_TAG = /^<\/?[ibu]>$/i;

/** Remove HTML-ish tags (`<i>`, `<c.green>`, `<00:00:01.000>`), optionally keeping i/b/u. */
function stripHtmlTags(line: string, keepBasic: boolean): string {
  return line.replace(/<[^>]*>/g, (tag) => (keepBasic && BASIC_TAG.test(tag) ? tag : ''));
}

/** Strip every styling tag (ASS overrides and HTML-ish tags) and decode entities. */
export function stripStylingTags(line: string): string {
  return decodeEntities(stripHtmlTags(stripAssTags(line), false));
}

/** Collapse runs of whitespace into one space and trim the ends. */
export function collapseWhitespace(line: string): string {
  return line.replace(/\s+/g, ' ').trim();
}

/** ASS text line to plain text, for SRT/WebVTT output. */
export function assLineToPlain(line: string): string {
  return stripAssTags(line);
}

/** SRT/WebVTT line to plain text; keeps `<i>`, `<b>`, `<u>` when `keepBasic` is set. */
export function htmlLineToPlain(line: string, keepBasic: boolean): string {
  return decodeEntities(stripHtmlTags(line, keepBasic));
}

/** SRT/WebVTT line to ASS text, mapping `<i>/<b>/<u>` to override tags. */
export function htmlLineToAss(line: string): string {
  const mapped = line.replace(/<(\/?)(i|b|u)>/gi, (_match, slash: string, tag: string) => {
    return `{\\${tag.toLowerCase()}${slash ? '0' : '1'}}`;
  });
  return decodeEntities(stripHtmlTags(mapped, false));
}
