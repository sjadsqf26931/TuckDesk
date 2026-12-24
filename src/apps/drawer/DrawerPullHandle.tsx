import type React from "react";
import type { DrawerSkinId } from "@/lib/ipc";

interface DrawerPullHandleProps {
  skin: DrawerSkinId;
  isRight: boolean;
  isPulling: boolean;
  nearEdge: boolean;
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => void;
}

/**
 * Signature exterior physical drawer pull handle protruding outside the front faceplate.
 * Every skin renders a distinct, unmistakable real-world or next-gen drawer hardware piece
 * while sharing the exact same pull-to-resize (1/3..2/3 screen) interaction.
 */
export function DrawerPullHandle({
  skin,
  isRight,
  isPulling,
  nearEdge,
  onPointerDown,
  onPointerMove,
  onPointerUp,
}: DrawerPullHandleProps) {
  const hoverNudge = isRight
    ? isPulling
      ? "-translate-x-1 scale-105"
      : "hover:-translate-x-0.5 hover:scale-105"
    : isPulling
      ? "translate-x-1 scale-105"
      : "hover:translate-x-0.5 hover:scale-105";

  const wrapperClass = `pointer-events-auto flex items-center py-4 transition-transform duration-150 ${
    isPulling ? "cursor-grabbing" : "cursor-grab"
  } ${isRight ? "flex-row pl-1" : "flex-row-reverse pr-1"} ${
    nearEdge ? "scale-110" : hoverNudge
  }`;

  const commonProps = {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel: onPointerUp,
    title: "按住向外或向内拖动，自由调节抽屉拉出宽度（1/3 ~ 2/3 屏）",
    className: wrapperClass,
  };

  // 1. Nordic Oak: Classic matte cast-iron round knob + short metal stem
  if (skin === "oak") {
    return (
      <div {...commonProps}>
        <div className="real-knob-head h-5 w-4 rounded-full" />
        <div className="real-knob-stem -mx-0.5 h-2.5 w-2.5" />
      </div>
    );
  }

  // 2. Walnut & Brass: Vintage antique brass arch / D-cup pull with dual mounting collars
  if (skin === "walnut") {
    return (
      <div {...commonProps}>
        <div className="relative flex h-12 w-5 items-center">
          <div
            className={`handle-walnut-arch h-11 w-4 ${
              isRight
                ? "rounded-l-full border-y-[3.5px] border-l-[3.5px]"
                : "ml-auto rounded-r-full border-y-[3.5px] border-r-[3.5px]"
            }`}
          />
          <span
            className={`handle-walnut-post absolute top-0.5 h-2.5 w-2 ${
              isRight ? "right-0 rounded-l-xs" : "left-0 rounded-r-xs"
            }`}
          />
          <span
            className={`handle-walnut-post absolute bottom-0.5 h-2.5 w-2 ${
              isRight ? "right-0 rounded-l-xs" : "left-0 rounded-r-xs"
            }`}
          />
        </div>
      </div>
    );
  }

  // 3. Industrial Steel: Brushed stainless-steel vertical U-bar pull with knurled grip & hex bolts
  if (skin === "steel") {
    return (
      <div {...commonProps}>
        <div className="relative flex h-16 w-5 items-center">
          <div
            className={`handle-steel-bar relative flex h-14 w-2.5 flex-col items-center justify-center gap-[3px] rounded-full ${
              isRight ? "ml-0.5" : "mr-0.5 ml-auto"
            }`}
          >
            <span className="h-[1px] w-1.5 bg-slate-900/45" />
            <span className="h-[1px] w-1.5 bg-slate-900/45" />
            <span className="h-[1px] w-1.5 bg-slate-900/45" />
            <span className="h-[1px] w-1.5 bg-slate-900/45" />
          </div>
          <span
            className={`handle-steel-post absolute top-2 h-2 w-2.5 ${
              isRight ? "right-0" : "left-0"
            }`}
          />
          <span
            className={`handle-steel-post absolute bottom-2 h-2 w-2.5 ${
              isRight ? "right-0" : "left-0"
            }`}
          />
        </div>
      </div>
    );
  }

  // 4. Library Apothecary: Brass card-index label-holder pull with protruding finger lip
  if (skin === "library") {
    return (
      <div {...commonProps}>
        <div className="relative flex h-12 w-5 items-center">
          <div
            className={`handle-library-pull flex h-11 w-4 items-center justify-center ${
              isRight
                ? "rounded-l-md border-y-[3px] border-l-[3px]"
                : "ml-auto rounded-r-md border-y-[3px] border-r-[3px]"
            }`}
          >
            <span className="h-5 w-[2px] rounded-full bg-[#fff2cc]/45" />
          </div>
          <span
            className={`handle-library-plate absolute top-0.5 h-11 w-1.5 ${
              isRight ? "right-0" : "left-0"
            }`}
          />
        </div>
      </div>
    );
  }

  // 5. Cream Lacquer: Saddle-tan vegetable-tanned leather strap loop with gleaming brass stud
  if (skin === "cream") {
    return (
      <div {...commonProps}>
        <div className="relative flex h-11 w-5.5 items-center">
          <div
            className={`handle-cream-strap flex h-8 w-5 items-center ${
              isRight
                ? "rounded-l-full border-y-[4px] border-l-[4px] pl-1"
                : "ml-auto justify-end rounded-r-full border-y-[4px] border-r-[4px] pr-1"
            }`}
          />
          <span
            className={`handle-cream-stud absolute top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full ${
              isRight ? "right-0" : "left-0"
            }`}
          />
        </div>
      </div>
    );
  }

  // 6. Cyberpunk 2077: Glowing cyan neon tactical pull bar + magenta energy anchors
  if (skin === "cyberpunk") {
    return (
      <div {...commonProps}>
        <div className="relative flex h-18 w-5.5 items-center">
          <div
            className={`handle-cyber-bar relative flex h-15 w-2.5 flex-col items-center justify-center gap-1 rounded-xs ${
              isRight ? "ml-0.5" : "mr-0.5 ml-auto"
            }`}
          >
            <span className="h-3 w-[2px] rounded-full bg-cyan-200 shadow-[0_0_6px_#00f0ff]" />
            <span className="h-1.5 w-[2px] rounded-full bg-fuchsia-400 shadow-[0_0_6px_#ff2a85]" />
          </div>
          <span
            className={`handle-cyber-post absolute top-2 h-2 w-3 ${
              isRight ? "right-0" : "left-0"
            }`}
          />
          <span
            className={`handle-cyber-post absolute bottom-2 h-2 w-3 ${
              isRight ? "right-0" : "left-0"
            }`}
          />
        </div>
      </div>
    );
  }

  // 7. Surreal Liquid Glass: Floating iridescent mercury/crystal capsule pull
  if (skin === "liquid") {
    return (
      <div {...commonProps}>
        <div className="relative flex h-15 w-5.5 items-center">
          <div
            className={`handle-liquid-capsule relative flex h-13 w-3.5 items-center justify-center rounded-full ${
              isRight ? "ml-0.5" : "mr-0.5 ml-auto"
            }`}
          >
            <span className="h-6 w-[2px] rounded-full bg-white/85 blur-[0.3px]" />
          </div>
          <span
            className={`handle-liquid-bridge absolute top-1/2 h-4 w-2 -translate-y-1/2 ${
              isRight ? "right-0 rounded-l-full" : "left-0 rounded-r-full"
            }`}
          />
        </div>
      </div>
    );
  }

  // 8. Abstract Bauhaus: Bold primary red/yellow/blue geometric block pull with crisp black outline
  if (skin === "abstract") {
    return (
      <div {...commonProps}>
        <div className="relative flex h-14 w-5.5 items-center">
          <div
            className={`handle-abstract-block flex h-12 w-3.5 flex-col overflow-hidden border-2 border-neutral-950 ${
              isRight ? "ml-0.5" : "mr-0.5 ml-auto"
            }`}
          >
            <span className="h-4 w-full bg-[#e11d48]" />
            <span className="h-4 w-full border-y-2 border-neutral-950 bg-[#facc15]" />
            <span className="h-4 w-full bg-[#1d4ed8]" />
          </div>
          <span
            className={`absolute top-1/2 h-3 w-2 -translate-y-1/2 border-y-2 border-neutral-950 bg-neutral-950 ${
              isRight ? "right-0" : "left-0"
            }`}
          />
        </div>
      </div>
    );
  }

  // 9. Chinese Carved Rosewood: Traditional bronze ring knock-pull (古铜如意雕花拉环)
  return (
    <div {...commonProps}>
      <div className="relative flex h-12 w-6 items-center">
        {/* Hanging antique bronze ring pull */}
        <div
          className={`handle-carved-ring h-9 w-4.5 rounded-full border-[3.5px] ${
            isRight ? "ml-0.5" : "mr-0.5 ml-auto"
          }`}
        />
        {/* Ruyi cloud bronze back-stud anchored to carved rosewood front plate */}
        <span
          className={`handle-carved-stud absolute top-1/2 h-4 w-2 -translate-y-1/2 rounded-full ${
            isRight ? "right-0" : "left-0"
          }`}
        />
      </div>
    </div>
  );
}
