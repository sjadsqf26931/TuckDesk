use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum EdgeDrawerState {
    Closed,
    Pending,
    Opening,
    Open,
    Closing,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum EdgeSide {
    Left,
    Right,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EdgeTriggerConfig {
    pub hotzone_width_px: u32,
    pub hover_delay_ms: u64,
    pub leave_close_delay_ms: u64,
    pub animation_duration_ms: u64,
    pub drag_wake_immediate: bool,
}

impl Default for EdgeTriggerConfig {
    fn default() -> Self {
        Self {
            hotzone_width_px: 4,
            hover_delay_ms: 150,
            leave_close_delay_ms: 450,
            animation_duration_ms: 160,
            drag_wake_immediate: true,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EdgeEvent {
    HotzoneEntered,
    DragEnteredHotzone,
    HotkeyToggled,
    HoverDelayElapsed,
    AnimationFinished,
    CursorLeftDrawer,
    CursorReenteredDrawer,
    CloseDelayElapsed,
    ForceSilent,
}

pub struct EdgeStateMachine {
    pub state: EdgeDrawerState,
    pub active_side: EdgeSide,
    pub config: EdgeTriggerConfig,
}

impl EdgeStateMachine {
    pub fn new(config: EdgeTriggerConfig) -> Self {
        Self {
            state: EdgeDrawerState::Closed,
            active_side: EdgeSide::Right,
            config,
        }
    }

    pub fn transition(&mut self, event: EdgeEvent, is_silenced: bool) -> EdgeDrawerState {
        if is_silenced && matches!(event, EdgeEvent::HotzoneEntered | EdgeEvent::HoverDelayElapsed) {
            self.state = EdgeDrawerState::Closed;
            return self.state;
        }

        self.state = match (self.state, event) {
            (_, EdgeEvent::ForceSilent) => EdgeDrawerState::Closed,
            (EdgeDrawerState::Closed, EdgeEvent::HotzoneEntered) => EdgeDrawerState::Pending,
            (EdgeDrawerState::Closed, EdgeEvent::DragEnteredHotzone)
                if self.config.drag_wake_immediate =>
            {
                EdgeDrawerState::Opening
            }
            (EdgeDrawerState::Closed, EdgeEvent::HotkeyToggled) => EdgeDrawerState::Opening,
            (EdgeDrawerState::Pending, EdgeEvent::HoverDelayElapsed) => EdgeDrawerState::Opening,
            (EdgeDrawerState::Pending, EdgeEvent::CursorLeftDrawer) => EdgeDrawerState::Closed,
            (EdgeDrawerState::Opening, EdgeEvent::AnimationFinished) => EdgeDrawerState::Open,
            (EdgeDrawerState::Open, EdgeEvent::CursorLeftDrawer) => EdgeDrawerState::Closing,
            (EdgeDrawerState::Open, EdgeEvent::HotkeyToggled) => EdgeDrawerState::Closing,
            (EdgeDrawerState::Closing, EdgeEvent::CursorReenteredDrawer)
            | (EdgeDrawerState::Closing, EdgeEvent::HotzoneEntered) => EdgeDrawerState::Open,
            (EdgeDrawerState::Closing, EdgeEvent::CloseDelayElapsed)
            | (EdgeDrawerState::Closing, EdgeEvent::AnimationFinished) => EdgeDrawerState::Closed,
            (current, _) => current,
        };

        self.state
    }
}
