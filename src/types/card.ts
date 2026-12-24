export type CardKind = "pin" | "drop" | "window" | "action";
export type DrawerFilter = "all" | "window" | "note" | "image" | "drop";
export type CardLocation = "drawer" | "desktop" | "workspace";
export type EdgeSide = "left" | "right";

export interface CssRectDip {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ScreenRectPx {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WorkspaceRectPx {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface StickerHitRect {
  card_id: string;
  rect: ScreenRectPx;
}

export interface WindowIdentity {
  hwnd: number;
  pid: number;
  process_creation_time: string;
  exe_path: string;
  class_name: string;
  normal_position: WorkspaceRectPx;
  show_cmd: number;
  flags: number;
}

export type ImageStatus =
  | "pending"
  | "downloading"
  | "ready"
  | "failed"
  | "unavailable";

export type CardPayload =
  | {
      type: "pin_image";
      blob_hash: string;
      thumbnail_blob_hash?: string | null;
      mime: string;
      width: number;
      height: number;
      desktop_rect: CssRectDip | null;
      opacity: number;
      preview_data_url?: string | null;
      source_url?: string | null;
      source_page?: string | null;
      status?: ImageStatus;
      error?: string | null;
    }
  | {
      type: "pin_note";
      content: string;
      language: string | null;
      desktop_rect: CssRectDip | null;
      opacity: number;
      drawer_width?: number | null;
      drawer_height?: number | null;
    }
  | {
      type: "drop_file";
      file_path: string;
      display_name: string;
      is_dir: boolean;
      icon_data_url?: string | null;
    }
  | {
      type: "drop_text";
      content: string;
      is_url: boolean;
      icon_hash?: string | null;
    }
  | {
      type: "window";
      identity: WindowIdentity;
      title: string;
      thumbnail_hash: string | null;
      preview_data_url?: string | null;
      icon_data_url?: string | null;
      eco_throttled?: boolean;
    }
  | {
      type: "action";
      executable_path: string;
      args: string[];
      working_dir: string | null;
      timeout_ms: number;
      max_output_bytes: number;
    };

export interface DrawerBox {
  id: string;
  name: string;
  pile_x: number;
  pile_y: number;
  z_index: number;
  created_at: number;
  updated_at: number;
}

export interface DrawerCard {
  id: string;
  title: string;
  kind: CardKind;
  location: CardLocation;
  workspace_id: string | null;
  box_id?: string | null;
  box_entered_at?: number | null;
  sort_order: number;
  pile_x: number;
  pile_y: number;
  z_index: number;
  rotation: number;
  scale: number;
  created_at: number;
  updated_at: number;
  is_starred: boolean;
  expires_at: number | null;
  payload: CardPayload;
  justArrived?: boolean;
}
