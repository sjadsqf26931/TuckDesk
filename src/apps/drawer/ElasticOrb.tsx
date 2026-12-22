import { useRef, useState } from "react";
import * as Tooltip from "@radix-ui/react-tooltip";

interface ElasticOrbProps {
  label: string;
  badge?: number | string;
  active?: boolean;
  onDoubleActivate: () => void;
  children: React.ReactNode;
}

const MAX_PULL_DISTANCE = 68;
const VISCOSITY_SCALE = 76;

/**
 * Immersive turned-oak wooden marble resting quietly on the drawer floor:
 * - Same natural wood palette as the drawer so it blends seamlessly;
 * - Radial asymptotic viscous damping: resistance rises smoothly with distance
 *   and asymptotically clings near MAX_PULL_DISTANCE without a hard box wall;
 * - Snaps back immediately with an elastic spring on release;
 * - Double-click activates its function.
 */
export function ElasticOrb({
  label,
  badge,
  active,
  onDoubleActivate,
  children,
}: ElasticOrbProps) {
  const [offset, setOffset] = useState({ x: 0, y: 0, tension: 0 });
  const [dragging, setDragging] = useState(false);
  const [bouncing, setBouncing] = useState(false);
  const originRef = useRef<{ x: number; y: number } | null>(null);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    originRef.current = { x: e.clientX, y: e.clientY };
    setDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragging || !originRef.current) return;
    const rawDx = e.clientX - originRef.current.x;
    const rawDy = e.clientY - originRef.current.y;
    const rawDist = Math.hypot(rawDx, rawDy);
    if (rawDist < 0.01) {
      setOffset({ x: 0, y: 0, tension: 0 });
      return;
    }
    // Asymptotic exponential resistance: smooth follow near center, progressively
    // heavier viscous drag as distance grows, clinging asymptotically at MAX_PULL_DISTANCE.
    const ratio = 1 - Math.exp(-rawDist / VISCOSITY_SCALE);
    const pulledDist = MAX_PULL_DISTANCE * ratio;
    const scale = pulledDist / rawDist;
    setOffset({
      x: rawDx * scale,
      y: rawDy * scale,
      tension: ratio,
    });
  };

  const snapBack = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragging) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    originRef.current = null;
    setDragging(false);
    setOffset({ x: 0, y: 0, tension: 0 });
  };

  const handleDoubleClick = () => {
    setBouncing(true);
    setTimeout(() => setBouncing(false), 220);
    onDoubleActivate();
  };

  const activeScale = dragging
    ? 1.06 + offset.tension * 0.05
    : bouncing
      ? 0.91
      : 1;

  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <button
          type="button"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={snapBack}
          onPointerCancel={snapBack}
          onLostPointerCapture={snapBack}
          onDoubleClick={handleDoubleClick}
          style={{
            transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${activeScale})`,
          }}
          className={`wood-peg-orb ${
            dragging ? "dragging cursor-grabbing" : "cursor-grab"
          } relative flex h-9 w-9 items-center justify-center rounded-full text-[#6f583f] select-none outline-none hover:text-[#4a3723] ${
            active
              ? "ring-1 ring-[#8b6c4a] ring-offset-2 ring-offset-[#e6dac8]"
              : ""
          }`}
          aria-label={label}
        >
          <span className="relative z-10">{children}</span>

          {badge !== undefined && badge !== 0 && (
            <span className="absolute -top-1 -right-1 z-20 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#6f583f] px-1 text-[9px] font-semibold text-[#faf6ee] shadow-xs">
              {badge}
            </span>
          )}
        </button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          side="top"
          sideOffset={8}
          className="z-[10002] rounded bg-[#4a3b2c]/92 px-2 py-1 text-[11px] text-[#faf6ee] shadow-md"
        >
          {label}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
