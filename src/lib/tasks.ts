// Task-list and bullet-journal helpers shared by the client and the server.
// Supports both native Blok JSON OutputData (`list` blocks) and legacy Markdown.
//
// Besides open/done, the journal (bullet journal) states are "[>]" migrated,
// "[<]" scheduled and "[-]" cancelled. "[o]" marks an event and a plain item
// is a note; those are bullets but not tasks.

import type { OutputBlockData } from "@bloklabs/core";
import {
  blokBlockId,
  inlineMarkdownToRichText,
  parseBlokContent,
  richTextToMarkdown,
  richTextToPlain,
  serializeBlokContent,
  type BlokDocument,
} from "./blokContent";

const TASK_LINE = /^(\s*(?:[-*+]|\d+[.)])\s+)\[([ xX<>-])\](?=\s|$)/;
const EVENT_LINE = /^(\s*(?:[-*+]|\d+[.)])\s+)\[[oO]\](?=\s|$)/;
const LIST_LINE = /^(\s*(?:[-*+]|\d+[.)])\s+)/;
const SIGNIFIER = /^\s*([!?])(?=\s)/;
const BOX_PREFIX_RE = /^\s*\[([ xX<>-])\](?:\s+|$)/;
const EVENT_PREFIX_RE = /^\s*\[[oO]\](?:\s+|$)/;

export type TaskState = "open" | "done" | "migrated" | "scheduled" | "cancelled";
export const TASK_STATES: TaskState[] = ["open", "done", "migrated", "scheduled", "cancelled"];
const STATE_CHAR: Record<TaskState, string> = { open: " ", done: "x", migrated: ">", scheduled: "<", cancelled: "-" };

export function stateFromChar(c: string): TaskState {
  if (c === "x" || c === "X") return "done";
  if (c === ">") return "migrated";
  if (c === "<") return "scheduled";
  if (c === "-") return "cancelled";
  return "open";
}

export type BulletKind = "task" | "event" | "note";
export type Signifier = "priority" | "explore";

export interface BulletInfo {
  kind: BulletKind;
  /** Only for tasks. */
  state?: TaskState;
  /** Index used by PATCH /notes/:id/tasks; only for tasks. */
  taskIndex?: number;
  signifier?: Signifier;
}

export interface BulletEntry extends BulletInfo {
  /** 1-based source line (or 1-based block index for Blok JSON). */
  line: number;
  /** Text after the bullet box and signifier. */
  text: string;
}

// ---------------------------------------------------------------- Blok helpers

export interface BlokListInspection {
  blockIndex: number;
  block: OutputBlockData;
  kind: BulletKind;
  state?: TaskState;
  signifier?: Signifier;
  /** Body text after removing any [x]/[>]/[o] box prefix (keeps signifier). */
  entry: string;
  /** Clean text with both box prefix and signifier removed. */
  text: string;
  /** 0-based task index across the document (only for tasks). */
  taskIndex?: number;
}

/** Inspect every `list` block in a Blok document in document order. */
export function inspectBlokLists(doc: BlokDocument): BlokListInspection[] {
  const out: BlokListInspection[] = [];
  let taskIdx = 0;

  doc.blocks.forEach((block, blockIndex) => {
    if (block.type !== "list") return;
    const d: any = block.data || {};
    const style = String(d.style || "unordered");
    const rawMd = richTextToMarkdown(d.text).trim();
    const rawPlain = richTextToPlain(d.text).trim();

    let kind: BulletKind = "note";
    let state: TaskState | undefined;
    let entry = rawMd;
    let plainEntry = rawPlain;

    if (style === "checklist") {
      kind = "task";
      state = d.checked ? "done" : "open";
    } else {
      const boxMatch = rawMd.match(BOX_PREFIX_RE);
      const evtMatch = !boxMatch ? rawMd.match(EVENT_PREFIX_RE) : null;
      if (boxMatch) {
        kind = "task";
        state = stateFromChar(boxMatch[1]);
        entry = rawMd.slice(boxMatch[0].length).trim();
        plainEntry = rawPlain.replace(BOX_PREFIX_RE, "").trim();
      } else if (evtMatch) {
        kind = "event";
        entry = rawMd.slice(evtMatch[0].length).trim();
        plainEntry = rawPlain.replace(EVENT_PREFIX_RE, "").trim();
      }
    }

    const sigMatch = plainEntry.match(SIGNIFIER);
    const signifier: Signifier | undefined = sigMatch
      ? sigMatch[1] === "!"
        ? "priority"
        : "explore"
      : undefined;
    const text = entry.replace(SIGNIFIER, "").trim();

    out.push({
      blockIndex,
      block,
      kind,
      state,
      signifier,
      entry,
      text,
      taskIndex: kind === "task" ? taskIdx++ : undefined,
    });
  });

  return out;
}

function applyTaskStateToBlokBlock(block: OutputBlockData, state: TaskState, newEntryText?: string): OutputBlockData {
  const d: any = { ...(block.data || {}) };
  const currentMd = richTextToMarkdown(d.text).trim();
  const entry = newEntryText !== undefined ? newEntryText : currentMd.replace(BOX_PREFIX_RE, "").trim();

  if (state === "open" || state === "done") {
    return {
      ...block,
      data: {
        ...d,
        style: "checklist",
        checked: state === "done",
        text: inlineMarkdownToRichText(entry),
      },
    };
  }

  // Journal states ([>], [<], [-]) live as unordered list items prefixed with their box
  const { checked: _omit, ...restData } = d;
  return {
    ...block,
    data: {
      ...restData,
      style: "unordered",
      text: inlineMarkdownToRichText(`[${STATE_CHAR[state]}] ${entry}`),
    },
  };
}

function logLineToBlokBlock(line: string): OutputBlockData {
  const trimmed = line.trim();
  const check = trimmed.match(/^(?:[-*+]|\d+[.)])\s+\[([ xX])\]\s*(.*)$/);
  if (check) {
    return {
      id: blokBlockId("chk"),
      type: "list",
      data: {
        style: "checklist",
        depth: 0,
        checked: check[1].toLowerCase() === "x",
        text: inlineMarkdownToRichText(check[2].trim()),
      },
    };
  }
  const ul = trimmed.match(/^(?:[-*+]|\d+[.)])\s+(.*)$/);
  if (ul) {
    return {
      id: blokBlockId("ul"),
      type: "list",
      data: {
        style: "unordered",
        depth: 0,
        text: inlineMarkdownToRichText(ul[1].trim()),
      },
    };
  }
  return {
    id: blokBlockId("ul"),
    type: "list",
    data: {
      style: "unordered",
      depth: 0,
      text: inlineMarkdownToRichText(trimmed),
    },
  };
}

// ---------------------------------------------------------------- Markdown line walkers

/** Calls `fn` for every content line that is not code, a comment or the comments block. */
function forEachContentLine(lines: string[], fn: (lineIndex: number, line: string) => void | boolean) {
  let fence: string | null = null;
  let inComment = false;
  let inCommentsBlock = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (inComment) {
      if (line.includes("-->")) inComment = false;
      continue;
    }
    const fenceMatch = trimmed.match(/^(```|~~~)/);
    if (fenceMatch) {
      if (!fence) fence = fenceMatch[1];
      else if (trimmed.startsWith(fence)) fence = null;
      continue;
    }
    if (fence) continue;
    if (/<!--\s*inkwell:comments:start\s*-->/i.test(line)) {
      inCommentsBlock = true;
      continue;
    }
    if (inCommentsBlock) {
      if (/<!--\s*inkwell:comments:end\s*-->/i.test(line)) inCommentsBlock = false;
      continue;
    }
    if (trimmed.startsWith("<!--")) {
      if (!trimmed.includes("-->")) inComment = true;
      continue;
    }

    if (fn(i, line) === false) return;
  }
}

/** Calls `fn` for every real task line, in document order. */
function forEachTaskLine(lines: string[], fn: (lineIndex: number, match: RegExpMatchArray) => void | boolean) {
  forEachContentLine(lines, (i, line) => {
    const m = line.match(TASK_LINE);
    if (m) return fn(i, m);
  });
}

/**
 * Bullets by 1-based source line: tasks (any state), events and notes (plain
 * list items), with their signifier. Used to render legacy markdown journal entries.
 */
export function bulletLineMap(md: string): Map<number, BulletInfo> {
  const map = new Map<number, BulletInfo>();
  let idx = 0;
  forEachContentLine((md || "").split("\n"), (i, line) => {
    const task = line.match(TASK_LINE);
    const event = !task && line.match(EVENT_LINE);
    const list = !task && !event && line.match(LIST_LINE);
    const m = task || event || list;
    if (!m) return;
    const sig = line.slice(m[0].length).match(SIGNIFIER)?.[1];
    const info: BulletInfo = task
      ? { kind: "task", state: stateFromChar(task[2]), taskIndex: idx++ }
      : { kind: event ? "event" : "note" };
    if (sig) info.signifier = sig === "!" ? "priority" : "explore";
    map.set(i + 1, info);
  });
  return map;
}

/** Maps 1-based source line numbers of task lines to their task index. */
export function taskLineIndexMap(md: string): Map<number, number> {
  const map = new Map<number, number>();
  let idx = 0;
  forEachTaskLine((md || "").split("\n"), (i) => {
    map.set(i + 1, idx++);
  });
  return map;
}

/** Progress counts open and done tasks; migrated, scheduled and cancelled ones are left out. */
export function countTasks(content: string): { total: number; done: number } {
  const doc = parseBlokContent(content);
  if (doc) {
    let total = 0;
    let done = 0;
    for (const item of inspectBlokLists(doc)) {
      if (item.kind !== "task") continue;
      if (item.state !== "open" && item.state !== "done") continue;
      total++;
      if (item.state === "done") done++;
    }
    return { total, done };
  }

  let total = 0;
  let done = 0;
  forEachTaskLine((content || "").split("\n"), (_i, m) => {
    const st = stateFromChar(m[2]);
    if (st !== "open" && st !== "done") return;
    total++;
    if (st === "done") done++;
  });
  return { total, done };
}

/** Sets the `index`-th task's state (supports both Blok JSON and legacy Markdown). */
export function setTaskStateInMarkdown(content: string, index: number, state: TaskState): string {
  const doc = parseBlokContent(content);
  if (doc) {
    const target = inspectBlokLists(doc).find((item) => item.kind === "task" && item.taskIndex === index);
    if (!target) return content;
    const nextBlocks = [...doc.blocks];
    nextBlocks[target.blockIndex] = applyTaskStateToBlokBlock(target.block, state);
    return serializeBlokContent({ ...doc, time: Date.now(), blocks: nextBlocks });
  }

  const lines = (content || "").split("\n");
  let count = 0;
  let changed = false;
  forEachTaskLine(lines, (i, m) => {
    if (count++ !== index) return;
    lines[i] = `${m[1]}[${STATE_CHAR[state]}]${lines[i].slice(m[0].length)}`;
    changed = true;
    return false;
  });
  return changed ? lines.join("\n") : content;
}

/** Sets the `index`-th task's checkbox. Returns the input unchanged if there is no such task. */
export function toggleTaskInMarkdown(content: string, index: number, checked: boolean): string {
  return setTaskStateInMarkdown(content, index, checked ? "done" : "open");
}

/** Request body for PATCH /notes/:id/tasks: a checkbox toggle or a journal state. */
export function taskPatchBody(index: number, next: boolean | TaskState, content?: string) {
  return typeof next === "boolean" ? { index, checked: next, content } : { index, state: next, content };
}

// ---------------------------------------------------------------- rapid log

export interface LogEntry {
  kind: BulletKind;
  signifier?: Signifier;
  text: string;
}

/**
 * Reads the quick-entry prefixes: "." / "t" / "•" task, "o" / "○" event,
 * "-" / "–" note, then optional "!" priority or "?" explore. Without a kind
 * prefix the given default kind is used.
 */
export function parseLogEntry(input: string, defaultKind: BulletKind = "task"): LogEntry {
  let rest = (input || "").replace(/\s+/g, " ").trim();
  let kind: BulletKind = defaultKind;
  let signifier: Signifier | undefined;
  for (let guard = 0; guard < 2; guard++) {
    const k = rest.match(/^(?:([.•tT])|([oO○])|([-–]))(?:\s+|$)/);
    if (k && guard === 0) {
      kind = k[1] ? "task" : k[2] ? "event" : "note";
      rest = rest.slice(k[0].length);
      continue;
    }
    const s = rest.match(/^([!?])(?:\s+|$)/);
    if (s && !signifier) {
      signifier = s[1] === "!" ? "priority" : "explore";
      rest = rest.slice(s[0].length);
      continue;
    }
    break;
  }
  return { kind, signifier, text: rest };
}

/** One markdown list line for a journal entry. */
export function formatLogEntry(e: LogEntry): string {
  const box = e.kind === "task" ? "[ ] " : e.kind === "event" ? "[o] " : "";
  const sig = e.signifier === "priority" ? "! " : e.signifier === "explore" ? "? " : "";
  return `- ${box}${sig}${e.text.trim()}`;
}

/**
 * Adds a journal line to a daily note: at the end of its "## Kayıt" (or "## Plan")
 * section, else at the end of the content. Works on both Blok JSON and legacy Markdown.
 */
export function insertLogLine(content: string, line: string, sections: string[] = ["Kayıt", "Plan"]): string {
  const doc = parseBlokContent(content);
  if (doc) {
    const newBlock = logLineToBlokBlock(line);
    const blocks = [...doc.blocks];
    let headIdx = -1;
    for (const name of sections) {
      const targetName = name.trim().toLocaleLowerCase("tr-TR");
      headIdx = blocks.findIndex(
        (b) =>
          b.type === "header" &&
          richTextToPlain((b.data as any)?.text).trim().toLocaleLowerCase("tr-TR") === targetName
      );
      if (headIdx >= 0) break;
    }
    if (headIdx >= 0) {
      let insertAt = blocks.length;
      for (let i = headIdx + 1; i < blocks.length; i++) {
        if (blocks[i].type === "header" && Number((blocks[i].data as any)?.level || 2) <= 2) {
          insertAt = i;
          break;
        }
      }
      blocks.splice(insertAt, 0, newBlock);
    } else {
      blocks.push(newBlock);
    }
    return serializeBlokContent({ ...doc, time: Date.now(), blocks });
  }

  const src = content || "";
  const marker = src.search(/<!--\s*inkwell:comments:start\s*-->/i);
  const body = marker >= 0 ? src.slice(0, marker).replace(/\s+$/, "") : src.replace(/\s+$/, "");
  const tail = marker >= 0 ? `\n\n${src.slice(marker)}` : "\n";
  const lines = body ? body.split("\n") : [];
  const find = (name: string) => lines.findIndex((l) => new RegExp(`^##\\s+${name}\\s*$`, "i").test(l.trim()));
  let head = -1;
  for (const name of sections) {
    head = find(name);
    if (head >= 0) break;
  }
  if (head >= 0) {
    let end = lines.length;
    for (let i = head + 1; i < lines.length; i++) {
      if (/^#{1,2}\s/.test(lines[i])) {
        end = i;
        break;
      }
    }
    let last = end - 1;
    while (last > head && lines[last].trim() === "") last--;
    const out = lines.slice(0, last + 1);
    if (last === head) out.push("");
    out.push(line);
    const rest = lines.slice(end);
    if (rest.length) out.push("", ...rest);
    return out.join("\n") + tail;
  }
  const lastLine = lines.length ? lines[lines.length - 1] : "";
  const sep = !body ? "" : LIST_LINE.test(lastLine) ? "\n" : "\n\n";
  return `${body}${sep}${line}${tail}`;
}

// ---------------------------------------------------------------- journal reads

/** Every bullet with its text, in document order (code and comments excluded). */
export function listBullets(content: string): BulletEntry[] {
  const doc = parseBlokContent(content);
  if (doc) {
    const out: BulletEntry[] = [];
    for (const item of inspectBlokLists(doc)) {
      if (!item.text) continue;
      out.push({
        kind: item.kind,
        state: item.state,
        taskIndex: item.taskIndex,
        signifier: item.signifier,
        line: item.blockIndex + 1,
        text: item.text,
      });
    }
    return out;
  }

  const lines = (content || "").split("\n");
  const out: BulletEntry[] = [];
  for (const [line, info] of bulletLineMap(content)) {
    let rest = lines[line - 1].replace(LIST_LINE, "");
    if (info.kind !== "note") rest = rest.replace(/^\[[^\]]\]\s*/, "");
    rest = rest.replace(SIGNIFIER, "").trim();
    if (rest) out.push({ ...info, line, text: rest });
  }
  return out;
}

/**
 * Migration: closes the `index`-th task with a journal state and optional target wikilink.
 */
export function closeTaskInMarkdown(
  content: string,
  index: number,
  state: "migrated" | "scheduled" | "cancelled",
  linkTitle?: string
): { content: string; entry: string } | null {
  const doc = parseBlokContent(content);
  if (doc) {
    const target = inspectBlokLists(doc).find((item) => item.kind === "task" && item.taskIndex === index);
    if (!target || target.state !== "open") return null;
    const suffix = linkTitle ? ` → [[${linkTitle}]]` : "";
    const nextBlocks = [...doc.blocks];
    nextBlocks[target.blockIndex] = applyTaskStateToBlokBlock(target.block, state, `${target.entry}${suffix}`);
    return {
      content: serializeBlokContent({ ...doc, time: Date.now(), blocks: nextBlocks }),
      entry: target.entry,
    };
  }

  const lines = (content || "").split("\n");
  let count = 0;
  let result: { content: string; entry: string } | null = null;
  forEachTaskLine(lines, (i, m) => {
    if (count++ !== index) return;
    if (stateFromChar(m[2]) !== "open") return false;
    const entry = lines[i].slice(m[0].length).trim();
    const suffix = linkTitle ? ` → [[${linkTitle}]]` : "";
    lines[i] = `${m[1]}[${STATE_CHAR[state]}] ${entry}${suffix}`;
    result = { content: lines.join("\n"), entry };
    return false;
  });
  return result;
}

/**
 * Links the `index`-th open task to another page (" → [[Target]]") and keeps it open.
 */
export function linkTaskInMarkdown(
  content: string,
  index: number,
  linkTitle: string
): { content: string; entry: string; text: string; signifier?: Signifier } | null {
  const doc = parseBlokContent(content);
  if (doc) {
    const target = inspectBlokLists(doc).find((item) => item.kind === "task" && item.taskIndex === index);
    if (!target || target.state !== "open") return null;
    if (!target.entry || /→\s*\[\[[^\]]+\]\]\s*$/.test(target.entry)) return null;
    const nextBlocks = [...doc.blocks];
    nextBlocks[target.blockIndex] = applyTaskStateToBlokBlock(target.block, "open", `${target.entry} → [[${linkTitle}]]`);
    return {
      content: serializeBlokContent({ ...doc, time: Date.now(), blocks: nextBlocks }),
      entry: target.entry,
      text: target.text,
      signifier: target.signifier,
    };
  }

  const lines = (content || "").split("\n");
  let count = 0;
  let result: { content: string; entry: string; text: string; signifier?: Signifier } | null = null;
  forEachTaskLine(lines, (i, m) => {
    if (count++ !== index) return;
    if (stateFromChar(m[2]) !== "open") return false;
    const entry = lines[i].slice(m[0].length).trim();
    if (!entry || /→\s*\[\[[^\]]+\]\]\s*$/.test(entry)) return false;
    const sig = entry.match(SIGNIFIER)?.[1];
    lines[i] = `${m[1]}[ ] ${entry} → [[${linkTitle}]]`;
    result = {
      content: lines.join("\n"),
      entry,
      text: entry.replace(SIGNIFIER, "").trim(),
      signifier: sig === "!" ? "priority" : sig === "?" ? "explore" : undefined,
    };
    return false;
  });
  return result;
}

/** The text of the `index`-th task (signifier removed), or null. */
export function taskText(content: string, index: number): { text: string; state: TaskState; signifier?: Signifier } | null {
  const doc = parseBlokContent(content);
  if (doc) {
    const target = inspectBlokLists(doc).find((item) => item.kind === "task" && item.taskIndex === index);
    if (!target || !target.state) return null;
    return { text: target.text, state: target.state, signifier: target.signifier };
  }

  const lines = (content || "").split("\n");
  let count = 0;
  let out: { text: string; state: TaskState; signifier?: Signifier } | null = null;
  forEachTaskLine(lines, (i, m) => {
    if (count++ !== index) return;
    const entry = lines[i].slice(m[0].length).trim();
    const sig = entry.match(SIGNIFIER)?.[1];
    out = {
      text: entry.replace(SIGNIFIER, "").trim(),
      state: stateFromChar(m[2]),
      signifier: sig === "!" ? "priority" : sig === "?" ? "explore" : undefined,
    };
    return false;
  });
  return out;
}

/** Removes the last line/list block equal to `line` (used to undo a half-done migration). */
export function removeLastLine(content: string, line: string): string {
  const doc = parseBlokContent(content);
  if (doc) {
    const candidate = logLineToBlokBlock(line);
    const wantedText = richTextToPlain((candidate.data as any)?.text).trim();
    const blocks = [...doc.blocks];
    for (let i = blocks.length - 1; i >= 0; i--) {
      if (blocks[i].type === "list" && richTextToPlain((blocks[i].data as any)?.text).trim() === wantedText) {
        blocks.splice(i, 1);
        return serializeBlokContent({ ...doc, time: Date.now(), blocks });
      }
    }
    return content;
  }

  const lines = (content || "").split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lines[i] === line) {
      lines.splice(i, 1);
      return lines.join("\n");
    }
  }
  return content;
}

/** Adds an empty "## name" section at the end when the content has none. */
export function ensureSection(content: string, name: string): string {
  const doc = parseBlokContent(content);
  if (doc) {
    const targetName = name.trim().toLocaleLowerCase("tr-TR");
    const exists = doc.blocks.some(
      (b) =>
        b.type === "header" &&
        richTextToPlain((b.data as any)?.text).trim().toLocaleLowerCase("tr-TR") === targetName
    );
    if (exists) return content;
    const blocks = [
      ...doc.blocks,
      {
        id: blokBlockId("hdr"),
        type: "header",
        data: { level: 2, text: [{ text: name }] },
      },
    ];
    return serializeBlokContent({ ...doc, time: Date.now(), blocks });
  }

  const src = content || "";
  if (new RegExp(`^##\\s+${name}\\s*$`, "im").test(src)) return src;
  const marker = src.search(/<!--\s*inkwell:comments:start\s*-->/i);
  const body = (marker >= 0 ? src.slice(0, marker) : src).replace(/\s+$/, "");
  const tail = marker >= 0 ? `\n\n${src.slice(marker)}` : "\n";
  return `${body}${body ? "\n\n" : ""}## ${name}${tail}`;
}
