import { App, Keymap, Notice, TFile, parseLinktext, resolveSubpath } from 'obsidian';

import { readNote } from '../comments/save-comment';
import { openRecord } from '../open-record';
import { decodeKifFile, extractShogiBlocks, isKifExtension, sourceKey } from '../search/sources';
import type { RecordLocation, ViewerRegistry } from '../search/viewer-registry';
import { parseKif } from '../shogi/kif';
import type { MoveRef } from '../shogi/types';
import { parseMoveLink, resolveMoveLink } from './move-link';
import type { MoveLink } from './move-link';

/** Finds the note or file a link points at. A link such as `[[#move42]]` stays in the same file. */
export function findLinkedFile(app: App, linktext: string, sourcePath: string): TFile | null {
  const { path } = parseLinktext(linktext);
  if (path) return app.metadataCache.getFirstLinkpathDest(path, sourcePath);
  const source = app.vault.getAbstractFileByPath(sourcePath);
  return source instanceof TFile ? source : null;
}

async function findMove(app: App, file: TFile, link: MoveLink): Promise<{ location: RecordLocation; ref: MoveRef } | null> {
  const gameNumber = link.gameNumber ?? 1;
  let text: string | undefined;
  let line: number | null = null;
  if (file.extension === 'md') {
    const block = extractShogiBlocks(await readNote(app, file)).filter(({ format }) => format === 'kif')[gameNumber - 1];
    text = block?.text;
    line = block?.line ?? null;
  } else if (gameNumber === 1) {
    text = decodeKifFile(await app.vault.readBinary(file));
  }
  const ref = text === undefined ? null : resolveMoveLink(parseKif(text).root, link);
  return text === undefined || !ref ? null : { location: { path: file.path, key: sourceKey('kif', text), line }, ref };
}

function hasHeading(app: App, file: TFile, subpath: string): boolean {
  const cache = app.metadataCache.getFileCache(file);
  return cache !== null && resolveSubpath(cache, subpath) !== null;
}

/** Opens a link from a comment. In addition to what Obsidian supports, it can point at a move: `[[note#move42]]`. */
export async function openLink(
  app: App,
  viewers: ViewerRegistry,
  linktext: string,
  sourcePath: string,
  event: MouseEvent,
): Promise<void> {
  const { path, subpath } = parseLinktext(linktext);
  const link = parseMoveLink(subpath);
  const file = findLinkedFile(app, linktext, sourcePath);
  const hasRecords = file && (file.extension === 'md' || isKifExtension(file.extension));
  if (!link || !hasRecords || hasHeading(app, file, subpath)) {
    await app.workspace.openLinkText(linktext, sourcePath, Keymap.isModEvent(event));
    return;
  }
  const found = await findMove(app, file, link);
  if (found) {
    await openRecord(app, viewers, file, found.location, found.ref, event);
    return;
  }
  new Notice(`Move not found: ${subpath.replace(/^#/, '')}`);
  if (path) await app.workspace.openLinkText(path, sourcePath, Keymap.isModEvent(event));
}
