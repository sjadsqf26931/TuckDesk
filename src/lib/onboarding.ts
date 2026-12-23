import {
  ipcGetOnboardingState,
  ipcSetOnboardingState,
  isTauriRuntime,
} from "./ipc";

export type Stage1Step =
  | "welcome"
  | "spotlight"
  | "open_drawer"
  | "drop_item"
  | "complete"
  | "done";

export interface OnboardingTasksDone {
  opened_drawer: boolean;
  dropped_item: boolean;
  used_capture: boolean;
  stashed_window: boolean;
  dragged_web_image: boolean;
}

export interface OnboardingTipsSeen {
  capture_tooltip: boolean;
  window_stash_anim: boolean;
  web_image_hint: boolean;
}

export interface OnboardingState {
  version: number;
  stage1_step: Stage1Step;
  stage1_skipped: boolean;
  checklist_dismissed: boolean;
  tasks_done: OnboardingTasksDone;
  tips_seen: OnboardingTipsSeen;
  hotspots_seen: string[];
}

export const ONBOARDING_SCHEMA_VERSION = 1;
const LOCAL_STORAGE_KEY = "tuckdesk_onboarding_v2_state";

export const DEFAULT_ONBOARDING_STATE: OnboardingState = {
  version: ONBOARDING_SCHEMA_VERSION,
  stage1_step: "welcome",
  stage1_skipped: false,
  checklist_dismissed: false,
  tasks_done: {
    opened_drawer: false,
    dropped_item: false,
    used_capture: false,
    stashed_window: false,
    dragged_web_image: false,
  },
  tips_seen: {
    capture_tooltip: false,
    window_stash_anim: false,
    web_image_hint: false,
  },
  hotspots_seen: [],
};

export function parseOnboardingState(raw?: string | null): OnboardingState {
  if (!raw || !raw.trim()) {
    return {
      ...DEFAULT_ONBOARDING_STATE,
      tasks_done: { ...DEFAULT_ONBOARDING_STATE.tasks_done },
      tips_seen: { ...DEFAULT_ONBOARDING_STATE.tips_seen },
      hotspots_seen: [],
    };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<OnboardingState>;
    return {
      version:
        typeof parsed.version === "number"
          ? parsed.version
          : ONBOARDING_SCHEMA_VERSION,
      stage1_step: parsed.stage1_step ?? "welcome",
      stage1_skipped: Boolean(parsed.stage1_skipped),
      checklist_dismissed: Boolean(parsed.checklist_dismissed),
      tasks_done: {
        ...DEFAULT_ONBOARDING_STATE.tasks_done,
        ...(parsed.tasks_done ?? {}),
      },
      tips_seen: {
        ...DEFAULT_ONBOARDING_STATE.tips_seen,
        ...(parsed.tips_seen ?? {}),
      },
      hotspots_seen: Array.isArray(parsed.hotspots_seen)
        ? parsed.hotspots_seen.filter((s): s is string => typeof s === "string")
        : [],
    };
  } catch {
    return {
      ...DEFAULT_ONBOARDING_STATE,
      tasks_done: { ...DEFAULT_ONBOARDING_STATE.tasks_done },
      tips_seen: { ...DEFAULT_ONBOARDING_STATE.tips_seen },
      hotspots_seen: [],
    };
  }
}

export async function loadOnboardingState(): Promise<OnboardingState> {
  if (isTauriRuntime()) {
    try {
      const raw = await ipcGetOnboardingState();
      return parseOnboardingState(raw);
    } catch {
      return parseOnboardingState(null);
    }
  }
  try {
    return parseOnboardingState(window.localStorage.getItem(LOCAL_STORAGE_KEY));
  } catch {
    return parseOnboardingState(null);
  }
}

export async function saveOnboardingState(state: OnboardingState): Promise<void> {
  const json = JSON.stringify(state);
  if (isTauriRuntime()) {
    try {
      await ipcSetOnboardingState(json);
    } catch {
      // Ignore persistence errors during shutdown
    }
  } else {
    try {
      window.localStorage.setItem(LOCAL_STORAGE_KEY, json);
    } catch {
      // Ignore storage quota errors
    }
  }
}

export async function patchOnboardingState(
  updater: (prev: OnboardingState) => OnboardingState,
): Promise<OnboardingState> {
  const current = await loadOnboardingState();
  const next = updater(current);
  await saveOnboardingState(next);
  return next;
}
