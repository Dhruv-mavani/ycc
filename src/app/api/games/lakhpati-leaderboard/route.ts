import { NextResponse } from "next/server";
import { getLakhpatiStandings } from "@/lib/public-leaderboard";

// Public — Kaun Banega Lakhpati's standings for today (India time). Pass
// ?source=&player= to also get that player's own rank, however low it is.
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const source = params.get("source");
  const player = params.get("player");
  return NextResponse.json(
    await getLakhpatiStandings(source && player ? `${source}:${player}` : undefined),
  );
}
