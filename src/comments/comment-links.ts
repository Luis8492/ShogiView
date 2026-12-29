export interface CommentLink {
  /** What stands between the brackets, without the display text: a path, a subpath such as `#heading`, or both. */
  linktext: string;
  label: string;
}

const WIKILINK_RE = /\[\[([^[\]|\n]+)(?:\|([^[\]\n]+))?\]\]/g;

/** Splits a comment into plain text and the wikilinks in it. */
export function splitComment(comment: string): (string | CommentLink)[] {
  const parts: (string | CommentLink)[] = [];
  let end = 0;
  for (const match of Array.from(comment.matchAll(WIKILINK_RE))) {
    const start = match.index ?? 0;
    if (start > end) parts.push(comment.slice(end, start));
    const linktext = match[1].trim();
    // Obsidian shows [[note#heading]] as "note > heading".
    parts.push({ linktext, label: match[2]?.trim() || linktext.split('#').filter(Boolean).join(' > ') });
    end = start + match[0].length;
  }
  if (end < comment.length) parts.push(comment.slice(end));
  return parts;
}
