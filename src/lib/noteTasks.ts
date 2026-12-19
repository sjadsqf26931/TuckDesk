export interface TodoItem {
  id: string;
  checked: boolean;
  text: string;
}

export type NoteBlock =
  | { kind: "text"; text: string }
  | { kind: "tasks"; items: TodoItem[] };

const TASK_LINE_RE = /^(\s*[-*]\s*)\[([ xX])\]\s?(.*)$/;

export function parseNoteBlocks(content: string): NoteBlock[] {
  const rawLines = content.split(/\r?\n/);
  const blocks: NoteBlock[] = [];
  let textBuf: string[] = [];
  let taskBuf: TodoItem[] = [];
  let taskSeq = 0;

  const flushText = () => {
    if (textBuf.length > 0) {
      blocks.push({ kind: "text", text: textBuf.join("\n") });
      textBuf = [];
    }
  };

  const flushTasks = () => {
    if (taskBuf.length > 0) {
      blocks.push({ kind: "tasks", items: taskBuf });
      taskBuf = [];
    }
  };

  for (const line of rawLines) {
    const match = line.match(TASK_LINE_RE);
    if (match) {
      flushText();
      taskBuf.push({
        id: `t-${taskSeq++}`,
        checked: match[2].toLowerCase() === "x",
        text: match[3],
      });
    } else {
      flushTasks();
      textBuf.push(line);
    }
  }
  flushText();
  flushTasks();

  if (blocks.length === 0) {
    return [{ kind: "text", text: "" }];
  }

  // Always ensure a trailing text block so the user can freely type below the last task group
  if (blocks[blocks.length - 1].kind !== "text") {
    blocks.push({ kind: "text", text: "" });
  }

  return blocks;
}

export function serializeNoteBlocks(blocks: NoteBlock[]): string {
  // Trim empty trailing text block ONLY if preceded by tasks? Keep exact structure cleanly:
  const cleaned: NoteBlock[] = [];
  for (const b of blocks) {
    if (b.kind === "tasks") {
      if (b.items.length === 0) continue;
      const prev = cleaned[cleaned.length - 1];
      if (prev && prev.kind === "tasks") {
        prev.items = [...prev.items, ...b.items];
      } else {
        cleaned.push({ kind: "tasks", items: [...b.items] });
      }
    } else {
      const prev = cleaned[cleaned.length - 1];
      if (prev && prev.kind === "text") {
        prev.text = prev.text ? `${prev.text}\n${b.text}` : b.text;
      } else {
        cleaned.push({ kind: "text", text: b.text });
      }
    }
  }

  // Drop a completely empty trailing text block when preceded by tasks so re-parsing doesn't accumulate blank lines
  if (
    cleaned.length >= 2 &&
    cleaned[cleaned.length - 1].kind === "text" &&
    (cleaned[cleaned.length - 1] as { kind: "text"; text: string }).text === ""
  ) {
    cleaned.pop();
  }

  return cleaned
    .map((b) =>
      b.kind === "tasks"
        ? b.items
            .map((item) => `- [${item.checked ? "x" : " "}] ${item.text}`)
            .join("\n")
        : b.text,
    )
    .join("\n");
}

export function appendTaskLine(content: string, taskText: string): string {
  const trimmed = taskText.trim();
  const entry = `- [ ] ${trimmed}`;
  if (!content.trim()) return entry;
  return `${content.replace(/\s+$/, "")}\n${entry}`;
}

export function countNoteTasks(content: string): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const line of content.split(/\r?\n/)) {
    const match = line.match(TASK_LINE_RE);
    if (match) {
      total += 1;
      if (match[2].toLowerCase() === "x") done += 1;
    }
  }
  return { done, total };
}

export function toggleAllNoteTasks(content: string): string {
  const blocks = parseNoteBlocks(content);
  const allItems = blocks.flatMap((b) => (b.kind === "tasks" ? b.items : []));
  if (allItems.length === 0) return content;
  const allDone = allItems.every((t) => t.checked);
  const next = blocks.map((b) =>
    b.kind === "tasks"
      ? {
          kind: "tasks" as const,
          items: b.items.map((t) => ({ ...t, checked: !allDone })),
        }
      : b,
  );
  return serializeNoteBlocks(next);
}

export function toggleTaskLine(content: string, lineIndex: number): string {
  const lines = content.split(/\r?\n/);
  if (lineIndex < 0 || lineIndex >= lines.length) return content;
  const match = lines[lineIndex].match(TASK_LINE_RE);
  if (!match) return content;
  const nextMark = match[2].toLowerCase() === "x" ? " " : "x";
  lines[lineIndex] = `${match[1]}[${nextMark}] ${match[3]}`;
  return lines.join("\n");
}
