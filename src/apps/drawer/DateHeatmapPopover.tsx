import { useMemo, useState } from "react";
import { CalendarDays, X } from "lucide-react";
import type { DrawerCard } from "@/types/card";

export type DateFilterMode = "today" | string; // string = "YYYY-MM-DD"

const WEEKDAYS_CN = ["日", "一", "二", "三", "四", "五", "六"];
const WEEKS_TO_SHOW = 16;

export function toLocalDateKey(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function getTodayDateKey(): string {
  return toLocalDateKey(Date.now());
}

export function formatDateWithWeekday(dateKey: string): string {
  const parts = dateKey.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return dateKey;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return `${dateKey} 周${WEEKDAYS_CN[d.getDay()]}`;
}

export function formatCompactDate(dateKey: string): string {
  const parts = dateKey.split("-");
  if (parts.length !== 3) return dateKey;
  return `${Number(parts[1])}/${Number(parts[2])}`;
}

interface DayStats {
  notes: number;
  images: number;
  total: number;
}

interface GridCell {
  dateKey: string;
  month: number;
  day: number;
  isFuture: boolean;
  isToday: boolean;
  stats: DayStats;
}

function getHeatColor(count: number): string {
  if (count <= 0) return "#ece5d9";
  if (count === 1) return "#c6e5c8";
  if (count <= 3) return "#7ac784";
  if (count <= 6) return "#3d9b58";
  return "#1f6d3a";
}

interface DateHeatmapPopoverProps {
  cards: DrawerCard[];
  todayKey: string;
  dateFilter: DateFilterMode;
  onSelectDateFilter: (next: DateFilterMode) => void;
  onClose: () => void;
}

export function DateHeatmapPopover({
  cards,
  todayKey,
  dateFilter,
  onSelectDateFilter,
  onClose,
}: DateHeatmapPopoverProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const { statsByDate, totalDatedCount, activeDays } = useMemo(() => {
    const map = new Map<string, DayStats>();
    let total = 0;
    for (const c of cards) {
      if (c.location !== "drawer") continue;
      if (c.payload.type !== "pin_note" && c.payload.type !== "pin_image") {
        continue;
      }
      const key = toLocalDateKey(c.created_at);
      const cur = map.get(key) ?? { notes: 0, images: 0, total: 0 };
      if (c.payload.type === "pin_note") {
        cur.notes += 1;
      } else {
        cur.images += 1;
      }
      cur.total += 1;
      total += 1;
      map.set(key, cur);
    }
    return {
      statsByDate: map,
      totalDatedCount: total,
      activeDays: map.size,
    };
  }, [cards]);

  // Build a 16-week x 7-day (Mon -> Sun) grid ending in the current week
  const { weeks, monthLabels } = useMemo(() => {
    const parts = todayKey.split("-").map(Number);
    const todayDate = new Date(parts[0], parts[1] - 1, parts[2]);
    // Monday = 0, ..., Sunday = 6
    const todayDow = (todayDate.getDay() + 6) % 7;
    const endOfWeek = new Date(todayDate);
    endOfWeek.setDate(todayDate.getDate() + (6 - todayDow));

    const start = new Date(endOfWeek);
    start.setDate(endOfWeek.getDate() - (WEEKS_TO_SHOW * 7 - 1));

    const cols: GridCell[][] = [];
    const labels: Array<{ colIdx: number; text: string }> = [];
    let lastMonth = -1;

    for (let w = 0; w < WEEKS_TO_SHOW; w++) {
      const col: GridCell[] = [];
      for (let d = 0; d < 7; d++) {
        const cur = new Date(start);
        cur.setDate(start.getDate() + w * 7 + d);
        const key = toLocalDateKey(cur.getTime());
        const isFuture = cur.getTime() > todayDate.getTime();
        const stats = statsByDate.get(key) ?? { notes: 0, images: 0, total: 0 };
        col.push({
          dateKey: key,
          month: cur.getMonth() + 1,
          day: cur.getDate(),
          isFuture,
          isToday: key === todayKey,
          stats,
        });
      }

      // Label month on the first column where a new month appears
      const firstVisible = col.find((c) => !c.isFuture);
      if (firstVisible && firstVisible.month !== lastMonth) {
        if (w === 0 || firstVisible.day <= 7) {
          labels.push({ colIdx: w, text: `${firstVisible.month}月` });
          lastMonth = firstVisible.month;
        }
      }
      cols.push(col);
    }

    return { weeks: cols, monthLabels: labels };
  }, [todayKey, statsByDate]);

  const activeDateKey =
    hoveredKey ?? (dateFilter === "today" ? todayKey : dateFilter);
  const activeStats = statsByDate.get(activeDateKey) ?? {
    notes: 0,
    images: 0,
    total: 0,
  };

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="absolute right-0 bottom-12 z-[9998] w-[312px] rounded-xl border border-[#cbb799] bg-[#fdfaf4]/97 p-3 shadow-[0_14px_34px_rgba(48,32,14,0.32)] backdrop-blur-sm"
    >
      {/* Header */}
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <CalendarDays className="h-3.5 w-3.5 text-emerald-700" />
          <span className="text-xs font-semibold text-stone-800">
            时间热力图
          </span>
          <span className="rounded bg-[#efe6d8] px-1.5 py-0.5 font-mono text-[10px] text-stone-600">
            {activeDays}天 · {totalDatedCount}条
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onSelectDateFilter("today")}
            className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
              dateFilter === "today"
                ? "bg-stone-800 text-amber-50"
                : "bg-[#efe6d8] text-stone-700 hover:bg-[#e5d8c4]"
            }`}
          >
            今天
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-0.5 text-stone-400 hover:bg-stone-200/70 hover:text-stone-700"
            title="关闭"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Month header row */}
      <div className="mb-1 flex pl-5">
        <div className="relative h-3.5 flex-1 text-[9.5px] text-stone-500">
          {monthLabels.map((m) => (
            <span
              key={`${m.colIdx}-${m.text}`}
              style={{ left: `${m.colIdx * 16}px` }}
              className="absolute top-0 whitespace-nowrap"
            >
              {m.text}
            </span>
          ))}
        </div>
      </div>

      {/* Heatmap matrix: weekday axis + 16 week columns */}
      <div className="flex items-start gap-1.5">
        <div className="flex w-3.5 shrink-0 flex-col gap-[3px] text-[9px] leading-[13px] text-stone-400 select-none">
          <span>一</span>
          <span className="opacity-0">二</span>
          <span>三</span>
          <span className="opacity-0">四</span>
          <span>五</span>
          <span className="opacity-0">六</span>
          <span>日</span>
        </div>

        <div className="flex gap-[3px]">
          {weeks.map((col, wIdx) => (
            <div key={wIdx} className="flex flex-col gap-[3px]">
              {col.map((cell) => {
                if (cell.isFuture) {
                  return (
                    <span
                      key={cell.dateKey}
                      className="h-[13px] w-[13px] rounded-[2.5px] bg-transparent"
                    />
                  );
                }

                const isSelected =
                  (dateFilter === "today" && cell.isToday) ||
                  dateFilter === cell.dateKey;

                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    onMouseEnter={() => setHoveredKey(cell.dateKey)}
                    onMouseLeave={() => setHoveredKey(null)}
                    onClick={() => {
                      if (cell.isToday) {
                        onSelectDateFilter("today");
                      } else if (dateFilter === cell.dateKey) {
                        onSelectDateFilter("today");
                      } else {
                        onSelectDateFilter(cell.dateKey);
                      }
                    }}
                    style={{ backgroundColor: getHeatColor(cell.stats.total) }}
                    className={`h-[13px] w-[13px] rounded-[2.5px] transition-transform hover:scale-125 ${
                      isSelected
                        ? "ring-[1.5px] ring-stone-900 ring-offset-1 ring-offset-[#fdfaf4]"
                        : cell.isToday
                          ? "ring-1 ring-amber-600/80"
                          : "border border-stone-900/5"
                    }`}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Footer: live date detail + GitHub legend */}
      <div className="mt-2.5 flex items-center justify-between border-t border-[#e7dbc8] pt-2 text-[10.5px]">
        <div className="min-w-0 truncate text-stone-600">
          <span className="font-medium text-stone-800">
            {formatDateWithWeekday(activeDateKey)}
          </span>
          <span className="ml-1.5 text-stone-500">
            {activeStats.total > 0
              ? `${activeStats.notes}便签 · ${activeStats.images}截图`
              : "无记录"}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1 text-[9.5px] text-stone-400">
          <span>少</span>
          {[0, 1, 2, 4, 7].map((lvl) => (
            <span
              key={lvl}
              style={{ backgroundColor: getHeatColor(lvl) }}
              className="h-2.5 w-2.5 rounded-[2px] border border-stone-900/5"
            />
          ))}
          <span>多</span>
        </div>
      </div>
    </div>
  );
}
