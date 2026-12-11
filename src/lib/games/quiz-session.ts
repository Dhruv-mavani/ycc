import "server-only";
import { createHmac, timingSafeEqual } from "crypto";
import { revalidateTag } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { lookupGameTeamById, getPlayStatus, maxPlaysFor, isUnlimitedTestPlayer, type GameTeamSource, type GameSlug } from "@/lib/game-plays";
import {
  QUESTION_TIERS,
  AI_TRAP_QUESTIONS,
  LEVELS_PER_TIER,
  TOTAL_LEVELS,
  type QuizQuestion,
} from "@/lib/quiz-game-questions";
import type { QuizLang } from "@/lib/quiz-ui-strings";
import * as hiTranslations from "@/lib/quiz-translations/hi";
import * as guTranslations from "@/lib/quiz-translations/gu";

// The last 3 questions of every run (levels 12-14 of 15) are drawn from
// AI_TRAP_QUESTIONS instead of the normal escalating tiers — see that
// pool's own doc comment in quiz-game-questions.ts for why. Tier 5 (the
// hardest general-trivia tier, which these 3 slots would otherwise have
// come from) is simply not drawn from for now; its content is untouched
// and ready to use again if the question count or slot count changes.
const TRAP_LEVELS_FROM = TOTAL_LEVELS - 3;

// ---------------------------------------------------------------------------
// Server-authoritative counterpart to Quiz Champion's former fully
// client-side game loop. The old version imported the whole question bank
// (text, options, AND correctIndex) straight into the browser bundle — so
// the "security fix" for it isn't just about blocking a forged network
// request (like Level Up/Mystery Box needed), it's that the answer key was
// readable in plain JS via devtools regardless of what any request said.
// The question data now never leaves the server at all (quiz-game-questions.ts
// is "server-only"); the client only ever gets a question's text and its 4
// options already shuffled into display order, never which one is correct.
//
// State (which question is live, the correct slot, lifelines used, etc.)
// lives in a signed, opaque token the client round-trips with every call —
// not a DB table. The token is tamper-evident (HMAC-SHA256, keyed off the
// service-role secret so only this server can mint or trust one) but not
// encrypted: nothing in it is secret FROM the holder except the single
// `correctSlot` field, and revealing "which slot number was correct" for a
// question already being shown is unavoidable once the round ends anyway —
// what matters is the client can't forge or edit it. This mirrors the
// "write at decision time, not after" principle from rollAndRecordLevelUpPlay
// (src/lib/game-plays.ts): the only DB write happens once, when a run
// actually ends (won or lost), not per-question.
// ---------------------------------------------------------------------------

const OPTION_LABELS = ["A", "B", "C", "D"] as const;

// This session lib is shared by every KBC-style (15-question, 4-lifeline)
// game — Quiz Champion and Kaun Banega Lakhpati today, both running the
// exact same question bank and mechanics, differing only in branding and
// which game_slug their plays/leaderboard are tracked under.
export type QuizGameSlug = Extract<GameSlug, "quiz-champion" | "kaun-banega-lakhpati">;

interface QuizTokenPayload {
  v: 1;
  gameSlug: QuizGameSlug;
  lang: QuizLang;
  source: GameTeamSource;
  teamRefId: string;
  playerRefId: string;
  levelIndex: number;
  // Pre-planned pool index (into QUESTION_TIERS[tier].questions) for every
  // level of the whole game, same upfront-assignment approach the old
  // client-side assignAllLevels() used — guarantees no repeated question in
  // one playthrough. Flip Question mutates only the current level's entry.
  assignedIndexByLevel: Record<number, number>;
  // Correct slot (0-3) for the CURRENT (levelIndex) question's shuffled
  // display — the one piece of this payload that's a genuine secret from
  // the client holding it, until they answer or a lifeline reveals it.
  correctSlot: number;
  hiddenSlots: number[];
  questionsCorrect: number;
  lifelinesUsed: { fiftyFifty: boolean; audiencePoll: boolean; askGenius: boolean; flip: boolean };
}

export type Lifeline = "fiftyFifty" | "audiencePoll" | "askGenius" | "flip";

export interface QuizQuestionView {
  text: string;
  options: [string, string, string, string];
}

function tokenSecret(): string {
  // Dual-purposes the service-role key as HMAC entropy rather than adding a
  // new env var for a single internal use — it's already a securely-held
  // server-only secret never exposed to the client, and this doesn't weaken
  // its primary purpose (Supabase auth).
  return `${process.env.SUPABASE_SERVICE_ROLE_KEY}:quiz-session-v1`;
}

function signToken(payload: QuizTokenPayload): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = createHmac("sha256", tokenSecret()).update(body).digest("base64url");
  return `${body}.${sig}`;
}

function verifyToken(token: string): QuizTokenPayload | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = createHmac("sha256", tokenSecret()).update(body).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expected);
  if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) return null;
  try {
    return JSON.parse(Buffer.from(body, "base64url").toString()) as QuizTokenPayload;
  } catch {
    return null;
  }
}

function tierForLevel(levelIndex: number): number {
  return Math.floor(levelIndex / LEVELS_PER_TIER);
}

// Which pool a given level's question comes from — the normal escalating
// tier, or AI_TRAP_QUESTIONS for the last 3 levels. See TRAP_LEVELS_FROM.
function questionPoolFor(levelIndex: number): QuizQuestion[] {
  return levelIndex >= TRAP_LEVELS_FROM
    ? AI_TRAP_QUESTIONS
    : QUESTION_TIERS[tierForLevel(levelIndex)].questions;
}

// Hindi/Gujarati text for a question, falling back to the English entry
// whenever the translation file doesn't (yet) have that index — bounds-
// checked, not a try/catch, so a translation file can be filled in
// incrementally (tier by tier) without ever showing a blank/broken
// question in the meantime. correctIndex always comes from the English
// QuizQuestion regardless of language; only question/options text differs.
function localizedText(levelIndex: number, poolIndex: number, lang: QuizLang): { question: string; options: [string, string, string, string] } {
  const english = questionPoolFor(levelIndex)[poolIndex];
  if (lang === "en") return english;

  const translations = lang === "hi" ? hiTranslations : guTranslations;
  const translated =
    levelIndex >= TRAP_LEVELS_FROM
      ? translations.TRAP[poolIndex]
      : translations.TIERS[tierForLevel(levelIndex)]?.[poolIndex];

  return translated ?? english;
}

function pickIndexExcluding(poolLength: number, exclude: number[]): number {
  const candidates = Array.from({ length: poolLength }, (_, i) => i).filter((i) => !exclude.includes(i));
  const pool = candidates.length > 0 ? candidates : Array.from({ length: poolLength }, (_, i) => i);
  return pool[Math.floor(Math.random() * pool.length)];
}

function assignAllLevels(): Record<number, number> {
  const assigned: Record<number, number> = {};
  QUESTION_TIERS.forEach((tier, tierIdx) => {
    const shuffled = Array.from({ length: tier.questions.length }, (_, i) => i).sort(() => Math.random() - 0.5);
    for (let slot = 0; slot < LEVELS_PER_TIER; slot++) {
      const levelIndex = tierIdx * LEVELS_PER_TIER + slot;
      if (levelIndex >= TRAP_LEVELS_FROM) continue; // assigned from AI_TRAP_QUESTIONS below instead
      assigned[levelIndex] = shuffled[slot % shuffled.length];
    }
  });
  const trapShuffled = Array.from({ length: AI_TRAP_QUESTIONS.length }, (_, i) => i).sort(() => Math.random() - 0.5);
  for (let levelIndex = TRAP_LEVELS_FROM; levelIndex < TOTAL_LEVELS; levelIndex++) {
    assigned[levelIndex] = trapShuffled[(levelIndex - TRAP_LEVELS_FROM) % trapShuffled.length];
  }
  return assigned;
}

// Builds the client-safe view of a question (text + options already
// shuffled into display order) plus the correct slot for that shuffle —
// the shuffle happens fresh per question (unlike the old client-side
// version, which shuffled once for the whole game) since there's no
// downside to it now that the server controls it.
function buildQuestion(levelIndex: number, poolIndex: number, lang: QuizLang): { view: QuizQuestionView; correctSlot: number } {
  const correctIndex = questionPoolFor(levelIndex)[poolIndex].correctIndex;
  const text = localizedText(levelIndex, poolIndex, lang);
  const slotOrder = [0, 1, 2, 3].sort(() => Math.random() - 0.5); // slotOrder[slot] = true option index shown at that slot
  const options = slotOrder.map((trueIndex) => text.options[trueIndex]) as [string, string, string, string];
  const correctSlot = slotOrder.indexOf(correctIndex);
  return { view: { text: text.question, options }, correctSlot };
}

function correctAnswerTextFor(levelIndex: number, poolIndex: number, lang: QuizLang): string {
  const correctIndex = questionPoolFor(levelIndex)[poolIndex].correctIndex;
  return localizedText(levelIndex, poolIndex, lang).options[correctIndex];
}

function generateAudiencePoll(correctSlot: number, hidden: number[]): number[] {
  const visible = [0, 1, 2, 3].filter((i) => !hidden.includes(i));
  const weights = visible.map((i) => (i === correctSlot ? 40 + Math.random() * 35 : Math.random() * 30));
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  const percentages = new Array(4).fill(0);
  visible.forEach((slot, idx) => {
    percentages[slot] = Math.round((weights[idx] / total) * 100);
  });
  const sum = percentages.reduce((a: number, b: number) => a + b, 0);
  if (sum !== 100 && visible.length > 0) {
    const maxIdx = visible.reduce((best, i) => (percentages[i] > percentages[best] ? i : best), visible[0]);
    percentages[maxIdx] += 100 - sum;
  }
  return percentages;
}

async function recordQuizResult(
  payload: QuizTokenPayload,
  result: "won" | "lost",
  questionsCorrect: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const roster = await lookupGameTeamById(payload.source, payload.teamRefId);
  const player = roster?.players.find((p) => p.id === payload.playerRefId);
  if (!roster || !player) return { ok: false, error: "Team not found" };

  const admin = createAdminClient();
  const { error } = await admin.from("game_plays").insert({
    game_slug: payload.gameSlug,
    source: payload.source,
    team_ref_id: roster.teamRefId,
    player_ref_id: player.id,
    player_name: player.name,
    team_label: roster.teamLabel,
    is_captain: player.isCaptain,
    result,
    detail: { questionsCorrect, totalQuestions: TOTAL_LEVELS },
  });

  if (error) return { ok: false, error: "Could not record play" };
  // Expire the cached public leaderboards right away so the player's own
  // result is on the end screen's live leaderboard straight after they
  // finish, instead of up to 15s later (the cache's normal revalidate).
  revalidateTag("game-plays", { expire: 0 });
  return { ok: true };
}

export type StartQuizResult =
  | { ok: true; token: string; levelIndex: number; question: QuizQuestionView; attemptNumber: number }
  | { ok: false; error: string };

export async function startQuizSession(input: {
  gameSlug: QuizGameSlug;
  lang: QuizLang;
  source: GameTeamSource;
  teamRefId: string;
  playerRefId: string;
}): Promise<StartQuizResult> {
  const roster = await lookupGameTeamById(input.source, input.teamRefId);
  if (!roster) return { ok: false, error: "Team not found" };
  const player = roster.players.find((p) => p.id === input.playerRefId);
  if (!player) return { ok: false, error: "Player not found on this team" };

  // Kaun Banega Lakhpati is a paid, ticketed competition — the real,
  // unbypassable gate (team-lookup's own check is just the earlier,
  // friendlier failure). Quiz Champion has no such restriction. The
  // standing unlimited-play test identities bypass this, same reasoning
  // as team-lookup's own copy of this check.
  if (
    input.gameSlug === "kaun-banega-lakhpati" &&
    !(roster.source === "registration" && roster.eventSlug === "kaun-banega-lakhpati") &&
    !isUnlimitedTestPlayer(roster.source, player.id)
  ) {
    return {
      ok: false,
      error: "This code isn't a Kaun Banega Lakhpati registration — register and pay first, then use the code from your receipt.",
    };
  }

  const status = await getPlayStatus([input.gameSlug], input.source, player.id);
  if (!status.allowed) {
    const max = maxPlaysFor([input.gameSlug]);
    return {
      ok: false,
      error:
        max === 1
          ? "You've already used your one chance with this code."
          : `You've already used both your chances with this code — ${max} plays per code.`,
    };
  }

  const assignedIndexByLevel = assignAllLevels();
  const { view, correctSlot } = buildQuestion(0, assignedIndexByLevel[0], input.lang);

  const payload: QuizTokenPayload = {
    v: 1,
    gameSlug: input.gameSlug,
    lang: input.lang,
    source: input.source,
    teamRefId: roster.teamRefId,
    playerRefId: player.id,
    levelIndex: 0,
    assignedIndexByLevel,
    correctSlot,
    hiddenSlots: [],
    questionsCorrect: 0,
    lifelinesUsed: { fiftyFifty: false, audiencePoll: false, askGenius: false, flip: false },
  };

  return { ok: true, token: signToken(payload), levelIndex: 0, question: view, attemptNumber: status.attemptNumber };
}

export type AnswerQuizResult =
  | { ok: true; correct: true; gameOver: false; token: string; levelIndex: number; question: QuizQuestionView }
  | { ok: true; correct: true; gameOver: true; result: "won"; questionsCorrect: number }
  | {
      ok: true;
      correct: false;
      gameOver: true;
      result: "lost";
      questionsCorrect: number;
      correctSlot: number;
      correctAnswerText: string;
    }
  | { ok: false; error: string };

export async function answerQuizQuestion(input: {
  token: string;
  selectedSlot: number | null; // null = timed out with nothing selected
}): Promise<AnswerQuizResult> {
  const payload = verifyToken(input.token);
  if (!payload) return { ok: false, error: "Your session expired — please start a new game." };

  const poolIndex = payload.assignedIndexByLevel[payload.levelIndex];
  const isCorrect = input.selectedSlot !== null && input.selectedSlot === payload.correctSlot;

  if (!isCorrect) {
    const correctAnswerText = correctAnswerTextFor(payload.levelIndex, poolIndex, payload.lang);
    const recorded = await recordQuizResult(payload, "lost", payload.questionsCorrect);
    if (!recorded.ok) return { ok: false, error: recorded.error };
    return {
      ok: true,
      correct: false,
      gameOver: true,
      result: "lost",
      questionsCorrect: payload.questionsCorrect,
      correctSlot: payload.correctSlot,
      correctAnswerText,
    };
  }

  const questionsCorrect = payload.questionsCorrect + 1;
  const nextLevelIndex = payload.levelIndex + 1;
  if (nextLevelIndex >= TOTAL_LEVELS) {
    const recorded = await recordQuizResult(payload, "won", questionsCorrect);
    if (!recorded.ok) return { ok: false, error: recorded.error };
    return { ok: true, correct: true, gameOver: true, result: "won", questionsCorrect };
  }

  const { view, correctSlot } = buildQuestion(nextLevelIndex, payload.assignedIndexByLevel[nextLevelIndex], payload.lang);
  const newPayload: QuizTokenPayload = {
    ...payload,
    levelIndex: nextLevelIndex,
    correctSlot,
    hiddenSlots: [],
    questionsCorrect,
  };
  return { ok: true, correct: true, gameOver: false, token: signToken(newPayload), levelIndex: nextLevelIndex, question: view };
}

export type LifelineResult =
  | {
      ok: true;
      token: string;
      fiftyFifty?: { hiddenSlots: number[] };
      audiencePoll?: { poll: number[] };
      askGenius?: { correctLabel: string };
      flip?: { question: QuizQuestionView };
    }
  | { ok: false; error: string };

export async function applyQuizLifeline(input: { token: string; lifeline: Lifeline }): Promise<LifelineResult> {
  const payload = verifyToken(input.token);
  if (!payload) return { ok: false, error: "Your session expired — please start a new game." };
  if (payload.lifelinesUsed[input.lifeline]) return { ok: false, error: "That lifeline is already used" };

  const lifelinesUsed = { ...payload.lifelinesUsed, [input.lifeline]: true };

  if (input.lifeline === "fiftyFifty") {
    const wrongSlots = [0, 1, 2, 3].filter((i) => i !== payload.correctSlot);
    const hiddenSlots = [...wrongSlots].sort(() => Math.random() - 0.5).slice(0, 2);
    const newPayload: QuizTokenPayload = { ...payload, lifelinesUsed, hiddenSlots };
    return { ok: true, token: signToken(newPayload), fiftyFifty: { hiddenSlots } };
  }

  if (input.lifeline === "audiencePoll") {
    const poll = generateAudiencePoll(payload.correctSlot, payload.hiddenSlots);
    const newPayload: QuizTokenPayload = { ...payload, lifelinesUsed };
    return { ok: true, token: signToken(newPayload), audiencePoll: { poll } };
  }

  if (input.lifeline === "askGenius") {
    const correctLabel = OPTION_LABELS[payload.correctSlot];
    const newPayload: QuizTokenPayload = { ...payload, lifelinesUsed };
    return { ok: true, token: signToken(newPayload), askGenius: { correctLabel } };
  }

  // flip — swaps the current level's question for a different one from the
  // same pool (the normal tier, or AI_TRAP_QUESTIONS for the last 3
  // levels), excluding every pool index already assigned elsewhere among
  // the levels sharing that same pool (so it can't flip into a question
  // another level in this run will ask).
  const levelIndex = payload.levelIndex;
  const pool = questionPoolFor(levelIndex);
  const sameSourceLevels =
    levelIndex >= TRAP_LEVELS_FROM
      ? Array.from({ length: TOTAL_LEVELS - TRAP_LEVELS_FROM }, (_, i) => TRAP_LEVELS_FROM + i)
      : (() => {
          const tierStart = tierForLevel(levelIndex) * LEVELS_PER_TIER;
          return Array.from({ length: LEVELS_PER_TIER }, (_, i) => tierStart + i);
        })();
  const usedInPool = sameSourceLevels.map((lvl) => payload.assignedIndexByLevel[lvl]);
  const newPoolIndex = pickIndexExcluding(pool.length, usedInPool);
  const { view, correctSlot } = buildQuestion(levelIndex, newPoolIndex, payload.lang);
  const newPayload: QuizTokenPayload = {
    ...payload,
    assignedIndexByLevel: { ...payload.assignedIndexByLevel, [payload.levelIndex]: newPoolIndex },
    correctSlot,
    hiddenSlots: [],
    lifelinesUsed,
  };
  return { ok: true, token: signToken(newPayload), flip: { question: view } };
}
