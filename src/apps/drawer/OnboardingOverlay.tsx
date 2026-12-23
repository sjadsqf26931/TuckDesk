import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FolderInput,
  Hand,
  Sparkles,
  X,
} from "lucide-react";
import type { ShortcutConfig } from "@/lib/ipc";
import type { OnboardingState, Stage1Step } from "@/lib/onboarding";
import type { EdgeSide } from "@/types/card";

interface OnboardingOverlayProps {
  state: OnboardingState;
  side: EdgeSide;
  shortcuts: ShortcutConfig;
  waitingForReopen: boolean;
  onStartReopenPractice: () => void;
  onAdvanceStep: (next: Stage1Step) => void;
  onSkip: () => void;
  onFinish: () => void;
}

const STEP_INDEX: Record<Exclude<Stage1Step, "done">, number> = {
  welcome: 1,
  spotlight: 2,
  open_drawer: 3,
  drop_item: 4,
  complete: 5,
};

export function OnboardingOverlay({
  state,
  side,
  shortcuts,
  waitingForReopen,
  onStartReopenPractice,
  onAdvanceStep,
  onSkip,
  onFinish,
}: OnboardingOverlayProps) {
  if (state.stage1_skipped || state.stage1_step === "done") {
    return null;
  }

  const step = state.stage1_step;
  const stepNum = STEP_INDEX[step];
  const isRight = side === "right";
  const isDropStep = step === "drop_item";
  const isSpotlight = step === "spotlight";

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className={`pointer-events-none absolute inset-0 z-[9996] flex flex-col ${
        isDropStep
          ? "items-center justify-end pb-20"
          : "items-center justify-center bg-stone-950/22 backdrop-blur-[1px]"
      }`}
    >
      {/* Spotlight visual cue pointing toward the drawer edge & exterior knob */}
      {isSpotlight && (
        <div
          className={`pointer-events-none absolute top-1/2 flex -translate-y-1/2 items-center gap-2 ${
            isRight ? "left-3 flex-row" : "right-3 flex-row-reverse"
          }`}
        >
          <div className="flex h-9 w-9 animate-pulse items-center justify-center rounded-full border-2 border-amber-400 bg-amber-500/25 text-amber-950 shadow-[0_0_0_6px_rgba(245,158,11,0.22)]">
            {isRight ? (
              <ArrowLeft className="h-4.5 w-4.5" />
            ) : (
              <ArrowRight className="h-4.5 w-4.5" />
            )}
          </div>
          <span className="rounded-full bg-stone-900/88 px-2.5 py-1 text-[11px] font-medium text-amber-100 shadow-lg">
            拉手可调宽 · 边缘连撞 2 次呼出
          </span>
        </div>
      )}

      {/* Compact warm-oak onboarding card */}
      <div
        className={`pointer-events-auto relative w-[308px] max-w-[90%] rounded-xl border border-[#cbb492] bg-[#fdfaf4]/98 p-4 text-stone-800 shadow-[0_18px_42px_rgba(48,30,12,0.34)] ${
          isDropStep ? "ring-2 ring-amber-500/45" : ""
        }`}
      >
        {/* Header: progress dots + skip */}
        <div className="mb-2.5 flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <span
                key={n}
                className={`h-1.5 rounded-full transition-all ${
                  n === stepNum
                    ? "w-5 bg-amber-700"
                    : n < stepNum
                      ? "w-1.5 bg-emerald-600"
                      : "w-1.5 bg-stone-300"
                }`}
              />
            ))}
            <span className="ml-1 font-mono text-[10px] text-stone-400">
              {stepNum}/5
            </span>
          </div>
          <button
            type="button"
            onClick={onSkip}
            className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] text-stone-400 transition-colors hover:bg-stone-200/60 hover:text-stone-700"
          >
            跳过
            <X className="h-3 w-3" />
          </button>
        </div>

        {/* Step 1: Welcome */}
        {step === "welcome" && (
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-100 text-amber-800">
                <Sparkles className="h-4.5 w-4.5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-stone-900">
                  欢迎使用 TuckDesk
                </h3>
                <p className="text-[11px] text-stone-500">
                  藏在屏幕边缘的桌面收纳抽屉
                </p>
              </div>
            </div>
            <p className="text-xs leading-relaxed text-stone-600">
              你可以把暂时不用的<strong className="text-stone-800">软件窗口、网页图片、本地文件、截图和便签</strong>随手收进抽屉，需要时一拉即出，让桌面始终清爽专注。
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onSkip}
                className="rounded-md px-2.5 py-1.5 text-xs text-stone-500 hover:bg-stone-200/60"
              >
                跳过教程
              </button>
              <button
                type="button"
                onClick={() => onAdvanceStep("spotlight")}
                className="rounded-md bg-stone-800 px-3.5 py-1.5 text-xs font-medium text-amber-50 transition-colors hover:bg-stone-700"
              >
                开始 30 秒上手
              </button>
            </div>
          </div>
        )}

        {/* Step 2: Spotlight drawer position */}
        {step === "spotlight" && (
          <div className="space-y-2.5">
            <h3 className="text-sm font-semibold text-stone-900">
              认识你的桌面抽屉
            </h3>
            <p className="text-xs leading-relaxed text-stone-600">
              抽屉当前停靠在屏幕<strong className="text-stone-800">{isRight ? "右侧" : "左侧"}</strong>：
            </p>
            <ul className="space-y-1 text-xs text-stone-600">
              <li>
                • 鼠标快速撞击屏幕{isRight ? "右" : "左"}边缘 2 次，或按{" "}
                <kbd className="rounded bg-stone-200/80 px-1 py-0.5 font-mono text-[10.5px] text-stone-800">
                  {shortcuts.toggle_drawer}
                </kbd>{" "}
                随时开关
              </li>
              <li>• 按住外侧黑色圆拉手左右拖动，可调节抽屉宽度</li>
              <li>• 空白处向边缘方向快速一划，抽屉自动合上</li>
            </ul>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => onAdvanceStep("open_drawer")}
                className="rounded-md bg-stone-800 px-3.5 py-1.5 text-xs font-medium text-amber-50 transition-colors hover:bg-stone-700"
              >
                下一步：亲手试一下
              </button>
            </div>
          </div>
        )}

        {/* Step 3: Interactive — Open the drawer once */}
        {step === "open_drawer" && (
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-100 text-amber-800">
                <Hand className="h-4 w-4" />
              </div>
              <h3 className="text-sm font-semibold text-stone-900">
                动手试试：打开抽屉
              </h3>
            </div>
            <p className="text-xs leading-relaxed text-stone-600">
              点击下方按钮先合上抽屉，然后用鼠标快速撞击屏幕{isRight ? "右" : "左"}边缘 2 次，或按下{" "}
              <kbd className="rounded bg-stone-200/80 px-1 py-0.5 font-mono text-[10.5px] text-stone-800">
                {shortcuts.toggle_drawer}
              </kbd>{" "}
              把它重新拉开。
            </p>
            {waitingForReopen && (
              <p className="rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-900">
                已就绪，请尝试呼出抽屉，打开后会自动进入下一步…
              </p>
            )}
            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => onAdvanceStep("drop_item")}
                className="rounded-md px-2 py-1.5 text-xs text-stone-500 hover:bg-stone-200/60"
              >
                我已经会了
              </button>
              <button
                type="button"
                onClick={onStartReopenPractice}
                className="rounded-md bg-stone-800 px-3.5 py-1.5 text-xs font-medium text-amber-50 transition-colors hover:bg-stone-700"
              >
                先收起抽屉试一次
              </button>
            </div>
          </div>
        )}

        {/* Step 4: Interactive — Drop a file or image */}
        {step === "drop_item" && (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-100 text-sky-800">
                <FolderInput className="h-4 w-4" />
              </div>
              <h3 className="text-sm font-semibold text-stone-900">
                动手试试：拖入文件或图片
              </h3>
            </div>
            <p className="text-xs leading-relaxed text-stone-600">
              从桌面或浏览器直接<strong className="text-stone-800">拖入任意文件 / 网页图片</strong>到上方木板区域，或直接按{" "}
              <kbd className="rounded bg-stone-200/80 px-1 py-0.5 font-mono text-[10.5px] text-stone-800">
                Ctrl+V
              </kbd>{" "}
              粘贴图片，成功后将自动完成本步。
            </p>
            <div className="flex items-center justify-between pt-0.5">
              <span className="text-[11px] text-amber-800">
                等待拖入或粘贴…
              </span>
              <button
                type="button"
                onClick={() => onAdvanceStep("complete")}
                className="rounded-md px-2.5 py-1 text-xs text-stone-500 hover:bg-stone-200/60"
              >
                跳过此步
              </button>
            </div>
          </div>
        )}

        {/* Step 5: Complete */}
        {step === "complete" && (
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-stone-900">
                  太棒了，你已掌握核心用法！
                </h3>
                <p className="text-[11px] text-stone-500">
                  随时可在「设置 → 帮助中心」重温教程或查快捷键
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-1 rounded-lg bg-[#f5efe4] p-2.5 text-[11px] text-stone-700">
              <div className="flex items-center justify-between">
                <span>开关抽屉</span>
                <kbd className="rounded bg-white px-1.5 py-0.5 font-mono text-[10.5px] shadow-2xs">
                  {shortcuts.toggle_drawer}
                </kbd>
              </div>
              <div className="flex items-center justify-between">
                <span>收纳指向软件窗口</span>
                <kbd className="rounded bg-white px-1.5 py-0.5 font-mono text-[10.5px] shadow-2xs">
                  {shortcuts.stash_window}
                </kbd>
              </div>
              <div className="flex items-center justify-between">
                <span>快捷截图与贴图</span>
                <kbd className="rounded bg-white px-1.5 py-0.5 font-mono text-[10.5px] shadow-2xs">
                  {shortcuts.capture_screen}
                </kbd>
              </div>
            </div>
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={onFinish}
                className="rounded-md bg-stone-800 px-4 py-1.5 text-xs font-medium text-amber-50 transition-colors hover:bg-stone-700"
              >
                开始使用 TuckDesk
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
