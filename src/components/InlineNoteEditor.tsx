import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, Plus, X } from "lucide-react";
import {
  parseNoteBlocks,
  serializeNoteBlocks,
  type NoteBlock,
  type TodoItem,
} from "@/lib/noteTasks";

interface InlineNoteEditorProps {
  content: string;
  onChange: (nextContent: string) => void;
  compact?: boolean;
  /** Optional max height (used inside drawer cards so text stays razor-sharp while resizing) */
  maxHeightPx?: number;
  /** Increment from header "+" button to insert a task at the current cursor position */
  addTaskSignal?: number;
}

type CursorPos =
  | { kind: "text"; blockIdx: number; offset: number }
  | { kind: "tasks"; blockIdx: number };

function AutoResizeTextarea({
  value,
  onChange,
  onCursorUpdate,
  placeholder,
  compact,
  isOnlyBlock,
}: {
  value: string;
  onChange: (val: string) => void;
  onCursorUpdate: (offset: number) => void;
  placeholder: string;
  compact: boolean;
  isOnlyBlock: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const isComposingRef = useRef(false);
  const [localValue, setLocalValue] = useState(value);

  useEffect(() => {
    if (!isComposingRef.current) {
      setLocalValue(value);
    }
  }, [value]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const syncHeight = () => {
      const scrollParent = el.closest(".note-scroll") as HTMLElement | null;
      const savedScrollTop = scrollParent?.scrollTop ?? 0;

      el.style.height = "0px";
      const minH = isOnlyBlock ? (compact ? 72 : 110) : compact ? 24 : 28;
      el.style.height = `${Math.max(minH, el.scrollHeight)}px`;

      if (scrollParent) {
        scrollParent.scrollTop = savedScrollTop;
      }
    };
    syncHeight();

    if (typeof ResizeObserver === "undefined") return;
    let lastW = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth !== lastW) {
        lastW = el.clientWidth;
        syncHeight();
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [localValue, compact, isOnlyBlock]);

  return (
    <textarea
      ref={ref}
      value={localValue}
      onCompositionStart={() => {
        isComposingRef.current = true;
      }}
      onCompositionEnd={(e) => {
        isComposingRef.current = false;
        const committed = e.currentTarget.value;
        setLocalValue(committed);
        onChange(committed);
        onCursorUpdate(e.currentTarget.selectionStart ?? committed.length);
      }}
      onChange={(e) => {
        const nextVal = e.target.value;
        setLocalValue(nextVal);
        onCursorUpdate(e.target.selectionStart ?? nextVal.length);
        const nativeComposing =
          (e.nativeEvent as InputEvent & { isComposing?: boolean })
            ?.isComposing ?? false;
        if (!isComposingRef.current && !nativeComposing) {
          onChange(nextVal);
        }
      }}
      onFocus={(e) =>
        onCursorUpdate(e.currentTarget.selectionStart ?? localValue.length)
      }
      onClick={(e) =>
        onCursorUpdate(e.currentTarget.selectionStart ?? localValue.length)
      }
      onKeyUp={(e) =>
        onCursorUpdate(e.currentTarget.selectionStart ?? localValue.length)
      }
      onSelect={(e) =>
        onCursorUpdate(e.currentTarget.selectionStart ?? localValue.length)
      }
      placeholder={placeholder}
      rows={1}
      className={`block w-full shrink-0 resize-none overflow-hidden bg-transparent text-stone-800 outline-none placeholder:text-stone-400/75 ${
        compact ? "text-[11.5px] leading-relaxed" : "text-[13px] leading-relaxed"
      }`}
    />
  );
}

function InlineTodoInput({
  value,
  compact,
  onChange,
  onFinish,
}: {
  value: string;
  compact: boolean;
  onChange: (val: string) => void;
  onFinish: (finalValue: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const isComposingRef = useRef(false);
  const [localValue, setLocalValue] = useState(value);

  useEffect(() => {
    if (!isComposingRef.current) {
      setLocalValue(value);
    }
  }, [value]);

  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.focus();
      const len = inputRef.current.value.length;
      inputRef.current.setSelectionRange(len, len);
    }
  }, []);

  return (
    <input
      ref={inputRef}
      type="text"
      value={localValue}
      onCompositionStart={() => {
        isComposingRef.current = true;
      }}
      onCompositionEnd={(e) => {
        isComposingRef.current = false;
        const committed = e.currentTarget.value;
        setLocalValue(committed);
        onChange(committed);
      }}
      onChange={(e) => {
        const nextVal = e.target.value;
        setLocalValue(nextVal);
        const nativeComposing =
          (e.nativeEvent as InputEvent & { isComposing?: boolean })
            ?.isComposing ?? false;
        if (!isComposingRef.current && !nativeComposing) {
          onChange(nextVal);
        }
      }}
      onBlur={(e) => {
        isComposingRef.current = false;
        onFinish(e.currentTarget.value);
      }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing || isComposingRef.current) return;
        if (e.key === "Enter" || e.key === "Escape") {
          e.preventDefault();
          onFinish(e.currentTarget.value);
        }
      }}
      placeholder="输入待办事项，回车确认..."
      className={`note-todo-input min-w-0 flex-1 rounded bg-white px-1 text-stone-800 ring-1 ring-amber-600/50 outline-none ${
        compact ? "text-[11.5px] leading-5" : "text-[13px] leading-6"
      }`}
    />
  );
}

/**
 * Interleaved Text + Task-Group Note Editor:
 * - Text blocks and Task Group blocks can freely nest in any order.
 * - Header "+" inserts at the active cursor:
 *     * If cursor is inside or directly below a Task Group -> appends to that nearest Task Group.
 *     * If cursor is in a Text block -> splits text at cursor and creates a new Task Group there.
 * - Each Task Group has its own top-right "+" button to add tasks directly to that group.
 * - Click checkbox -> 1-click complete; Double-click task text -> edit inline.
 */
export function InlineNoteEditor({
  content,
  onChange,
  compact = false,
  maxHeightPx,
  addTaskSignal = 0,
}: InlineNoteEditorProps) {
  const [blocks, setBlocks] = useState<NoteBlock[]>(() =>
    parseNoteBlocks(content),
  );
  const [editingTarget, setEditingTarget] = useState<{
    blockIdx: number;
    itemIdx: number;
  } | null>(null);

  const cursorRef = useRef<CursorPos | null>(null);
  const lastPropContent = useRef(content);
  const lastSignal = useRef(addTaskSignal);

  // Sync external updates (drawer <-> desktop real-time sync)
  useEffect(() => {
    if (content !== lastPropContent.current) {
      lastPropContent.current = content;
      setBlocks(parseNoteBlocks(content));
    }
  }, [content]);

  const ensureTrailingText = (list: NoteBlock[]): NoteBlock[] => {
    if (list.length === 0) return [{ kind: "text", text: "" }];
    if (list[list.length - 1].kind !== "text") {
      return [...list, { kind: "text", text: "" }];
    }
    return list;
  };

  const commit = (nextBlocks: NoteBlock[]) => {
    const normalized = ensureTrailingText(nextBlocks);
    const serialized = serializeNoteBlocks(normalized);
    lastPropContent.current = serialized;
    setBlocks(normalized);
    onChange(serialized);
  };

  const addTodoToBlock = (blockIdx: number) => {
    const target = blocks[blockIdx];
    if (!target || target.kind !== "tasks") return;
    const newItem: TodoItem = {
      id: `t-${Date.now()}`,
      checked: false,
      text: "",
    };
    const next = blocks.map((b, i) =>
      i === blockIdx && b.kind === "tasks"
        ? { kind: "tasks" as const, items: [...b.items, newItem] }
        : b,
    );
    cursorRef.current = { kind: "tasks", blockIdx };
    commit(next);
    setEditingTarget({ blockIdx, itemIdx: target.items.length });
  };

  // Smart cursor-aware insert triggered by header "+"
  useEffect(() => {
    if (addTaskSignal === lastSignal.current) return;
    lastSignal.current = addTaskSignal;

    const newItem: TodoItem = {
      id: `t-${Date.now()}`,
      checked: false,
      text: "",
    };
    const cursor = cursorRef.current;

    // 1. Cursor is inside an existing task group -> append to that task group
    if (cursor?.kind === "tasks") {
      const target = blocks[cursor.blockIdx];
      if (target && target.kind === "tasks") {
        addTodoToBlock(cursor.blockIdx);
        return;
      }
    }

    // 2. Cursor is inside a text block
    if (cursor?.kind === "text") {
      const idx = cursor.blockIdx;
      const target = blocks[idx];
      if (target && target.kind === "text") {
        const offset = Math.max(0, Math.min(cursor.offset, target.text.length));
        const beforeRaw = target.text.slice(0, offset);
        const afterRaw = target.text.slice(offset);

        // If cursor is right under an existing task group (nothing typed before cursor), append to that nearest task group
        if (
          beforeRaw.trim() === "" &&
          idx > 0 &&
          blocks[idx - 1].kind === "tasks"
        ) {
          addTodoToBlock(idx - 1);
          return;
        }

        // Split at line boundary near cursor for clean visual separation
        const before = beforeRaw.replace(/\n$/, "");
        const after = afterRaw.replace(/^\n/, "");

        const replacement: NoteBlock[] = [];
        if (before.length > 0) {
          replacement.push({ kind: "text", text: before });
        }
        const newTaskBlockIdx = idx + replacement.length;
        replacement.push({ kind: "tasks", items: [newItem] });
        if (after.length > 0 || idx === blocks.length - 1) {
          replacement.push({ kind: "text", text: after });
        }

        const next = [
          ...blocks.slice(0, idx),
          ...replacement,
          ...blocks.slice(idx + 1),
        ];
        cursorRef.current = { kind: "tasks", blockIdx: newTaskBlockIdx };
        commit(next);
        setEditingTarget({ blockIdx: newTaskBlockIdx, itemIdx: 0 });
        return;
      }
    }

    // 3. No active cursor yet: if the last non-empty block is a task group, append to it; else create a new task group
    const lastIdx = blocks.length - 1;
    const last = blocks[lastIdx];
    if (
      last?.kind === "text" &&
      last.text.trim() === "" &&
      lastIdx > 0 &&
      blocks[lastIdx - 1].kind === "tasks"
    ) {
      addTodoToBlock(lastIdx - 1);
      return;
    }

    const insertIdx =
      last?.kind === "text" && last.text.trim() === ""
        ? lastIdx
        : blocks.length;
    const next = [
      ...blocks.slice(0, insertIdx),
      { kind: "tasks" as const, items: [newItem] },
      ...blocks.slice(insertIdx),
    ];
    cursorRef.current = { kind: "tasks", blockIdx: insertIdx };
    commit(next);
    setEditingTarget({ blockIdx: insertIdx, itemIdx: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addTaskSignal]);

  const handleTextChange = (blockIdx: number, val: string) => {
    const next = blocks.map((b, i) =>
      i === blockIdx && b.kind === "text"
        ? { kind: "text" as const, text: val }
        : b,
    );
    commit(next);
  };

  const handleToggleTodo = (blockIdx: number, itemIdx: number) => {
    cursorRef.current = { kind: "tasks", blockIdx };
    const next = blocks.map((b, i) => {
      if (i !== blockIdx || b.kind !== "tasks") return b;
      return {
        kind: "tasks" as const,
        items: b.items.map((item, j) =>
          j === itemIdx ? { ...item, checked: !item.checked } : item,
        ),
      };
    });
    commit(next);
  };

  const handleTodoTextChange = (
    blockIdx: number,
    itemIdx: number,
    val: string,
  ) => {
    const next = blocks.map((b, i) => {
      if (i !== blockIdx || b.kind !== "tasks") return b;
      return {
        kind: "tasks" as const,
        items: b.items.map((item, j) =>
          j === itemIdx ? { ...item, text: val } : item,
        ),
      };
    });
    commit(next);
  };

  const removeTodoAndMerge = (blockIdx: number, itemIdx: number) => {
    const nextRaw: NoteBlock[] = [];
    blocks.forEach((b, i) => {
      if (i !== blockIdx) {
        nextRaw.push(b);
      } else if (b.kind === "tasks") {
        const remaining = b.items.filter((_, j) => j !== itemIdx);
        if (remaining.length > 0) {
          nextRaw.push({ kind: "tasks", items: remaining });
        }
      }
    });
    // Merge adjacent text blocks if a task group between them was completely deleted
    const merged: NoteBlock[] = [];
    for (const b of nextRaw) {
      const prev = merged[merged.length - 1];
      if (b.kind === "text" && prev && prev.kind === "text") {
        prev.text = prev.text && b.text ? `${prev.text}\n${b.text}` : prev.text || b.text;
      } else {
        merged.push(b);
      }
    }
    commit(merged);
  };

  const handleFinishTodoEdit = (
    blockIdx: number,
    itemIdx: number,
    finalValue?: string,
  ) => {
    const block = blocks[blockIdx];
    if (block?.kind === "tasks") {
      const item = block.items[itemIdx];
      const text = finalValue !== undefined ? finalValue : (item?.text ?? "");
      if (text.trim() === "") {
        setEditingTarget(null);
        removeTodoAndMerge(blockIdx, itemIdx);
        return;
      }
      if (finalValue !== undefined && item && finalValue !== item.text) {
        handleTodoTextChange(blockIdx, itemIdx, finalValue);
      }
    }
    setEditingTarget(null);
  };

  return (
    <div
      data-note-interactive="true"
      onWheel={(e) => e.stopPropagation()}
      style={maxHeightPx ? { maxHeight: `${maxHeightPx}px` } : undefined}
      className="note-scroll block min-h-0 flex-1 space-y-1.5 pr-1 pb-2 select-text"
    >
      {blocks.map((block, blockIdx) =>
        block.kind === "text" ? (
          <AutoResizeTextarea
            key={`text-${blockIdx}`}
            value={block.text}
            onChange={(val) => handleTextChange(blockIdx, val)}
            onCursorUpdate={(offset) => {
              cursorRef.current = { kind: "text", blockIdx, offset };
            }}
            placeholder={
              blocks.length === 1
                ? "点击此处随手记录文字，右上角 + 在光标处插入任务..."
                : blockIdx === blocks.length - 1
                  ? "继续记录文字..."
                  : ""
            }
            compact={compact}
            isOnlyBlock={blocks.length === 1}
          />
        ) : (
          <div key={`tasks-${blockIdx}`} className="my-0.5 shrink-0">
            {/* Top dashed divider with right-aligned "+" for this task group */}
            <div className="mb-1 flex items-center gap-1.5">
              <div className="note-todo-divider h-px flex-1 border-t border-dashed border-[#cbb99f]" />
              <button
                type="button"
                onClick={() => addTodoToBlock(blockIdx)}
                title="在此任务区域添加待办"
                className="note-todo-add-btn flex h-4 w-4 shrink-0 items-center justify-center rounded text-[#8d7657] transition-colors hover:bg-[#efe4d2] hover:text-stone-900"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>

            {/* Tasks in this group */}
            <div className="space-y-0.5">
              {block.items.map((item, itemIdx) => {
                const isEditing =
                  editingTarget?.blockIdx === blockIdx &&
                  editingTarget?.itemIdx === itemIdx;
                return (
                  <div
                    key={`${item.id}-${itemIdx}`}
                    className="note-todo-row group/todo flex items-center gap-1.5 rounded px-1 py-0.5 transition-colors hover:bg-[#f5ede0]/75"
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleTodo(blockIdx, itemIdx)}
                      title={item.checked ? "标为未完成" : "一键完成"}
                      className={`flex shrink-0 items-center justify-center rounded-[4px] border transition-colors ${
                        compact ? "h-3.5 w-3.5" : "h-4 w-4"
                      } ${
                        item.checked
                          ? "note-todo-checkbox-checked border-amber-700 bg-amber-700 text-white"
                          : "note-todo-checkbox border-stone-400 bg-white hover:border-amber-700"
                      }`}
                    >
                      {item.checked && (
                        <Check
                          className={
                            compact
                              ? "h-2.5 w-2.5 stroke-[3]"
                              : "h-3 w-3 stroke-[3]"
                          }
                        />
                      )}
                    </button>

                    {isEditing ? (
                      <InlineTodoInput
                        value={item.text}
                        compact={compact}
                        onChange={(val) =>
                          handleTodoTextChange(blockIdx, itemIdx, val)
                        }
                        onFinish={(finalVal) =>
                          handleFinishTodoEdit(blockIdx, itemIdx, finalVal)
                        }
                      />
                    ) : (
                      <span
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          cursorRef.current = { kind: "tasks", blockIdx };
                          setEditingTarget({ blockIdx, itemIdx });
                        }}
                        title="双击修改待办内容"
                        className={`min-w-0 flex-1 cursor-text break-words ${
                          compact
                            ? "text-[11.5px] leading-5"
                            : "text-[13px] leading-6"
                        } ${
                          item.checked
                            ? "note-todo-text-done text-stone-400 line-through"
                            : "note-todo-text text-stone-800"
                        }`}
                      >
                        {item.text || "（空白待办，双击编辑）"}
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        if (isEditing) setEditingTarget(null);
                        removeTodoAndMerge(blockIdx, itemIdx);
                      }}
                      tabIndex={-1}
                      title="删除待办"
                      className="note-todo-del-btn rounded p-0.5 text-stone-300 opacity-0 transition-opacity group-hover/todo:opacity-100 hover:bg-stone-200/70 hover:text-stone-600"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Bottom dashed divider closing this task group */}
            <div className="note-todo-divider mt-1.5 h-px w-full border-t border-dashed border-[#cbb99f]" />
          </div>
        ),
      )}
    </div>
  );
}
