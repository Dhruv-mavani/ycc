"use client";

import Image from "next/image";
import { Loader2 } from "lucide-react";

export interface KblLeaderboardRow {
  rank: number;
  playerName: string;
  teamLabel: string;
  questionsCorrect: number;
  totalQuestions: number;
}

// The long pointed "lozenge" the show uses for its question and answer bars.
const HEXAGON = "polygon(16px 0, calc(100% - 16px) 0, 100% 50%, calc(100% - 16px) 100%, 16px 100%, 0 50%)";

const MEDALS = [
  "from-yellow-200 to-amber-500 text-amber-950",
  "from-slate-100 to-slate-400 text-slate-900",
  "from-orange-300 to-orange-700 text-orange-950",
];

function Row({ row, mine }: { row: KblLeaderboardRow; mine: boolean }) {
  return (
    <div className="relative">
      {/* Thin gold line running off both ends of the bar, as on the show. */}
      <div className="absolute -inset-x-3 top-1/2 h-px bg-amber-400/40 sm:-inset-x-8" />
      <div
        className={`relative p-[2px] ${mine ? "bg-amber-200" : "bg-gradient-to-r from-amber-500 via-amber-200 to-amber-500"}`}
        style={{ clipPath: HEXAGON }}
      >
        <div
          className={`flex items-center gap-3 px-6 py-2 ${
            mine
              ? "bg-gradient-to-b from-amber-300 to-amber-500 text-indigo-950"
              : "bg-gradient-to-b from-[#1b2a6b] to-[#070b2e] text-white"
          }`}
          style={{ clipPath: HEXAGON }}
        >
          <span
            className={`flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-black ${
              row.rank <= 3
                ? `bg-gradient-to-b ${MEDALS[row.rank - 1]}`
                : mine
                  ? "bg-indigo-950 text-amber-300"
                  : "border border-amber-400/60 text-amber-300"
            }`}
          >
            {row.rank}
          </span>
          <span className="min-w-0 flex-1 text-left leading-tight">
            <span className="block truncate text-sm font-bold sm:text-base">{row.playerName}</span>
            <span className={`block truncate text-xs ${mine ? "text-indigo-950/70" : "text-sky-200/70"}`}>
              {row.teamLabel}
            </span>
          </span>
          <span className={`shrink-0 text-base font-black tabular-nums ${mine ? "" : "text-amber-300"}`}>
            {row.questionsCorrect}/{row.totalQuestions}
          </span>
        </div>
      </div>
    </div>
  );
}

// Kaun Banega Lakhpati's own end-of-game board. Presentation only — the
// fetching and refreshing stays in solo-quiz-game.tsx's EndLeaderboard.
export function KblLeaderboardBoard({
  logoSrc,
  title,
  rankText,
  emptyText,
  linkText,
  rows,
  mineBelow,
  isMine,
}: {
  logoSrc?: string;
  title: string;
  /** e.g. "You are #214 of 1,830 today" */
  rankText?: string;
  emptyText: string;
  linkText: string;
  /** null while the first fetch is in flight. */
  rows: KblLeaderboardRow[] | null;
  mineBelow?: KblLeaderboardRow;
  isMine: (row: KblLeaderboardRow) => boolean;
}) {
  return (
    <div className="mt-8 w-full max-w-xl px-3 sm:px-8">
      <div className="mb-4 flex flex-col items-center gap-2">
        {logoSrc ? <Image src={logoSrc} alt="" width={72} height={72} className="size-16 object-contain" /> : null}
        <h2 className="bg-gradient-to-b from-yellow-100 to-amber-400 bg-clip-text text-center text-xl font-black uppercase tracking-wide text-transparent sm:text-2xl">
          {title}
        </h2>
        <div className="h-px w-48 bg-gradient-to-r from-transparent via-amber-300 to-transparent" />
        {rankText ? <p className="text-center text-sm font-bold text-white sm:text-base">{rankText}</p> : null}
      </div>

      {rows === null ? (
        <div className="flex justify-center py-6">
          <Loader2 className="size-7 animate-spin text-amber-300" />
        </div>
      ) : rows.length === 0 ? (
        <p className="py-4 text-center text-sm text-white/70">{emptyText}</p>
      ) : (
        <div className="space-y-2">
          {rows.map((r) => (
            <Row key={r.rank} row={r} mine={isMine(r)} />
          ))}
          {mineBelow ? (
            <>
              <p className="text-center text-amber-300/60">⋮</p>
              <Row row={mineBelow} mine />
            </>
          ) : null}
        </div>
      )}

      <a
        href="/games/leaderboard"
        target="_blank"
        rel="noopener noreferrer"
        className="mt-4 block text-center text-xs font-semibold text-amber-300/90 underline-offset-2 hover:underline"
      >
        {linkText}
      </a>
    </div>
  );
}
