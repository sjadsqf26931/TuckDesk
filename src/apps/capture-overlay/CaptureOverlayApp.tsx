import { useState } from "react";

interface SelectionBox {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}

/**
 * Full-screen capture overlay created AFTER Rust xcap captures the monitor frame.
 */
export function CaptureOverlayApp() {
  const [box, setBox] = useState<SelectionBox | null>(null);
  const [dragging, setDragging] = useState(false);

  const left = box ? Math.min(box.startX, box.endX) : 0;
  const top = box ? Math.min(box.startY, box.endY) : 0;
  const width = box ? Math.abs(box.endX - box.startX) : 0;
  const height = box ? Math.abs(box.endY - box.startY) : 0;

  return (
    <div
      className="relative h-screen w-screen bg-black/35"
      onMouseDown={(e) => {
        setDragging(true);
        setBox({
          startX: e.clientX,
          startY: e.clientY,
          endX: e.clientX,
          endY: e.clientY,
        });
      }}
      onMouseMove={(e) => {
        if (!dragging || !box) return;
        setBox({ ...box, endX: e.clientX, endY: e.clientY });
      }}
      onMouseUp={() => setDragging(false)}
    >
      {box && width > 2 && height > 2 && (
        <div
          style={{ left, top, width, height }}
          className="absolute border-2 border-indigo-400 bg-indigo-400/10"
        >
          <span className="absolute -top-6 left-0 rounded bg-zinc-900/90 px-1.5 py-0.5 font-mono text-[11px] text-zinc-200">
            {width} × {height}
          </span>
        </div>
      )}
    </div>
  );
}
