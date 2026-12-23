import { useEffect, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  BookOpen,
  CheckCircle2,
  Circle,
  Keyboard,
  ListChecks,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import { HELP_FEATURES, ONBOARDING_TASK_LABELS } from "@/lib/helpRegistry";
import type { ShortcutConfig } from "@/lib/ipc";
import type { OnboardingState } from "@/lib/onboarding";

type HelpTab = "shortcuts" | "features" | "checklist";

interface HelpCenterModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialTab?: HelpTab;
  shortcuts: ShortcutConfig;
  onboarding: OnboardingState;
  onReplayOnboarding: () => void;
  onToggleChecklistBanner: (dismissed: boolean) => void;
}

export function HelpCenterModal({
  open,
  onOpenChange,
  initialTab = "features",
  shortcuts,
  onboarding,
  onReplayOnboarding,
  onToggleChecklistBanner,
}: HelpCenterModalProps) {
  const [tab, setTab] = useState<HelpTab>(initialTab);

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  const doneCount = ONBOARDING_TASK_LABELS.filter(
    (t) => onboarding.tasks_done[t.key],
  ).length;

  const builtInShortcuts: Array<{ label: string; keys: string }> = [
    { label: "打开 / 收起抽屉", keys: shortcuts.toggle_drawer },
    { label: "收纳鼠标指向的窗口", keys: shortcuts.stash_window },
    { label: "快捷截图 / 标注 / 贴图", keys: shortcuts.capture_screen },
    { label: "粘贴剪贴板图片 / 链接 / 文件", keys: "Ctrl + V" },
    { label: "复制选中或悬停的图片卡片", keys: "Ctrl + C" },
    { label: "将图片作为原图文件拖出到外部软件", keys: "Shift + 拖出边缘" },
    { label: "绕中心自由旋转卡片（Shift 按 15° 吸附）", keys: "右键按住拖动" },
    { label: "快速合上抽屉", keys: "空白处向边缘反划" },
    { label: "修改便签标题", keys: "双击便签顶部标题" },
    { label: "唤醒 30% 隐身点击穿透便签", keys: "双击桌面便签区域" },
  ];

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[10002] bg-stone-950/28" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-[10003] flex max-h-[82vh] w-[380px] max-w-[92vw] -translate-x-1/2 -translate-y-1/2 flex-col rounded-lg border border-[#c9b293] bg-[#fdfaf4] p-4 text-stone-800 shadow-2xl outline-none">
          <div className="mb-3 flex items-center justify-between">
            <Dialog.Title className="flex items-center gap-1.5 text-sm font-semibold text-stone-900">
              <BookOpen className="h-4 w-4 text-amber-800" />
              帮助中心与新手引导
            </Dialog.Title>
            <Dialog.Close className="rounded p-1 text-stone-400 hover:bg-stone-200/60 hover:text-stone-700">
              <X className="h-4 w-4" />
            </Dialog.Close>
          </div>

          {/* Tabs */}
          <div className="mb-3 grid grid-cols-3 gap-1 rounded-lg bg-[#efe5d5] p-1 text-[11.5px] font-medium">
            <button
              type="button"
              onClick={() => setTab("features")}
              className={`flex items-center justify-center gap-1 rounded-md py-1.5 transition-colors ${
                tab === "features"
                  ? "bg-white text-stone-900 shadow-2xs"
                  : "text-stone-600 hover:text-stone-900"
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              功能指南
            </button>
            <button
              type="button"
              onClick={() => setTab("shortcuts")}
              className={`flex items-center justify-center gap-1 rounded-md py-1.5 transition-colors ${
                tab === "shortcuts"
                  ? "bg-white text-stone-900 shadow-2xs"
                  : "text-stone-600 hover:text-stone-900"
              }`}
            >
              <Keyboard className="h-3.5 w-3.5" />
              快捷键
            </button>
            <button
              type="button"
              onClick={() => setTab("checklist")}
              className={`flex items-center justify-center gap-1 rounded-md py-1.5 transition-colors ${
                tab === "checklist"
                  ? "bg-white text-stone-900 shadow-2xs"
                  : "text-stone-600 hover:text-stone-900"
              }`}
            >
              <ListChecks className="h-3.5 w-3.5" />
              任务 ({doneCount}/{ONBOARDING_TASK_LABELS.length})
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="note-scroll min-h-0 flex-1 space-y-2.5 pr-1 text-xs">
            {tab === "features" &&
              HELP_FEATURES.map((feat) => (
                <div
                  key={feat.id}
                  className="rounded-lg border border-[#e5d8c5] bg-white/85 p-2.5"
                >
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="rounded bg-[#f3eadc] px-1.5 py-0.5 text-[10px] font-medium text-amber-900">
                        {feat.category}
                      </span>
                      <h4 className="font-semibold text-stone-900">
                        {feat.title}
                      </h4>
                    </div>
                    {feat.badge && (
                      <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[9.5px] font-semibold text-amber-800">
                        {feat.badge}
                      </span>
                    )}
                    {!feat.badge && feat.shortcutKey && (
                      <kbd className="shrink-0 rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[10px] text-stone-700">
                        {shortcuts[feat.shortcutKey]}
                      </kbd>
                    )}
                  </div>
                  <p className="mb-1.5 text-[11px] text-stone-500">
                    {feat.summary}
                  </p>
                  <ul className="space-y-1 text-[11px] leading-relaxed text-stone-700">
                    {feat.steps.map((line, i) => (
                      <li key={i}>• {line}</li>
                    ))}
                  </ul>
                </div>
              ))}

            {tab === "shortcuts" && (
              <div className="divide-y divide-[#ece2d3] rounded-lg border border-[#e5d8c5] bg-white/85">
                {builtInShortcuts.map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center justify-between gap-2 px-3 py-2"
                  >
                    <span className="text-[11.5px] text-stone-700">
                      {item.label}
                    </span>
                    <kbd className="shrink-0 rounded border border-stone-200 bg-[#f8f4ec] px-2 py-0.5 font-mono text-[10.5px] font-medium text-stone-800">
                      {item.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            )}

            {tab === "checklist" && (
              <div className="space-y-2.5">
                <div className="rounded-lg border border-[#e5d8c5] bg-white/85 p-2.5">
                  <div className="mb-2 flex items-center justify-between text-[11px]">
                    <span className="font-medium text-stone-700">
                      上手进度：{doneCount} / {ONBOARDING_TASK_LABELS.length}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onToggleChecklistBanner(!onboarding.checklist_dismissed)
                      }
                      className="text-amber-800 hover:underline"
                    >
                      {onboarding.checklist_dismissed
                        ? "在抽屉内显示清单"
                        : "隐藏抽屉内悬浮清单"}
                    </button>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-200">
                    <div
                      className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                      style={{
                        width: `${Math.round(
                          (doneCount / ONBOARDING_TASK_LABELS.length) * 100,
                        )}%`,
                      }}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  {ONBOARDING_TASK_LABELS.map((task) => {
                    const done = onboarding.tasks_done[task.key];
                    return (
                      <div
                        key={task.key}
                        className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 ${
                          done
                            ? "border-emerald-200/80 bg-emerald-50/60"
                            : "border-[#e5d8c5] bg-white/85"
                        }`}
                      >
                        {done ? (
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                        ) : (
                          <Circle className="mt-0.5 h-4 w-4 shrink-0 text-stone-300" />
                        )}
                        <div className="min-w-0">
                          <p
                            className={`text-xs font-medium ${
                              done
                                ? "text-emerald-900 line-through"
                                : "text-stone-800"
                            }`}
                          >
                            {task.title}
                          </p>
                          <p className="text-[10.5px] text-stone-500">
                            {task.hint}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Footer: Replay interactive onboarding */}
          <div className="mt-3 flex items-center justify-between border-t border-[#e5d8c5] pt-2.5">
            <button
              type="button"
              onClick={() => {
                onOpenChange(false);
                onReplayOnboarding();
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#d6c2a5] bg-[#faf3e6] px-2.5 py-1.5 text-[11.5px] font-medium text-stone-800 transition-colors hover:bg-[#f2e5ce]"
            >
              <RotateCcw className="h-3.5 w-3.5 text-amber-800" />
              重新播放新手教程
            </button>
            <Dialog.Close className="rounded-md bg-stone-800 px-3.5 py-1.5 text-[11.5px] font-medium text-amber-50 hover:bg-stone-700">
              关闭
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

interface OnboardingChecklistPillProps {
  onboarding: OnboardingState;
  onOpenChecklist: () => void;
  onDismiss: () => void;
}

export function OnboardingChecklistPill({
  onboarding,
  onOpenChecklist,
  onDismiss,
}: OnboardingChecklistPillProps) {
  if (
    onboarding.checklist_dismissed ||
    (onboarding.stage1_step !== "done" && !onboarding.stage1_skipped)
  ) {
    return null;
  }

  const doneCount = ONBOARDING_TASK_LABELS.filter(
    (t) => onboarding.tasks_done[t.key],
  ).length;
  if (doneCount >= ONBOARDING_TASK_LABELS.length) {
    return null;
  }

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="absolute bottom-4 left-4 z-[9994] flex items-center gap-1.5 rounded-full border border-[#cbb799] bg-[#fdfaf4]/94 py-1 pr-1.5 pl-2.5 text-[11px] text-stone-700 shadow-md backdrop-blur-xs"
    >
      <button
        type="button"
        onClick={onOpenChecklist}
        className="flex items-center gap-1.5 font-medium text-stone-800 hover:text-amber-900"
        title="查看新手任务清单与帮助中心"
      >
        <Sparkles className="h-3 w-3 text-amber-700" />
        <span>新手清单</span>
        <span className="rounded-full bg-amber-100 px-1.5 py-0.2 font-mono text-[10px] text-amber-900">
          {doneCount}/{ONBOARDING_TASK_LABELS.length}
        </span>
      </button>
      <button
        type="button"
        onClick={onDismiss}
        title="关闭新手任务清单（可在帮助中心重新开启）"
        className="rounded-full p-0.5 text-stone-400 transition-colors hover:bg-stone-200/70 hover:text-stone-700"
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  );
}
