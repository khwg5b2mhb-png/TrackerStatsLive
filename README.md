# TrackerStatsLive
// lib/types.ts
export type SportKey =
  | "nfl" | "nba" | "mlb" | "wnba" | "mls"
  | "fifa_world_cup" | "ufc" | "boxing"
  | "cricket" | "cfl" | "ufl" | "kbo";

export type GameRecord = {
  id: string;
  sport: SportKey;
  league: string;
  homeTeam: string;
  awayTeam: string;
  status: string;
  homeScore?: number;
  awayScore?: number;
  period?: string;
  startTime?: string;
  updatedAt: string;
  source: string;
};

export type PlayerStat = {
  playerId: string;
  playerName: string;
  team: string;
  statLine: Record<string, number | string>;
  updatedAt: string;
};

export type OddsRecord = {
  book: string;
  sport: SportKey;
  eventId: string;
  market: string;
  line: string;
  price: number;
  updatedAt: string;
};

// lib/normalize.ts
import { z } from "zod";

const GameSchema = z.object({
  id: z.string(),
  sport: z.string(),
  league: z.string(),
  homeTeam: z.string(),
  awayTeam: z.string(),
  status: z.string(),
  homeScore: z.number().optional(),
  awayScore: z.number().optional(),
  period: z.string().optional(),
  startTime: z.string().optional(),
  updatedAt: z.string(),
  source: z.string()
});

export function safeParseGames(input: unknown) {
  const result = z.array(GameSchema).safeParse(input);
  if (!result.success) return { ok: false,  [], error: result.error.flatten() };
  return { ok: true,  result.data, error: null };
}

export function normalizeGame(raw: any, sport: string, source: string) {
  return {
    id: String(raw.id ?? raw.eventId ?? crypto.randomUUID()),
    sport,
    league: String(raw.league ?? ""),
    homeTeam: String(raw.homeTeam ?? raw.home?.name ?? ""),
    awayTeam: String(raw.awayTeam ?? raw.away?.name ?? ""),
    status: String(raw.status ?? "unknown"),
    homeScore: typeof raw.homeScore === "number" ? raw.homeScore : undefined,
    awayScore: typeof raw.awayScore === "number" ? raw.awayScore : undefined,
    period: raw.period ? String(raw.period) : undefined,
    startTime: raw.startTime ? String(raw.startTime) : undefined,
    updatedAt: new Date().toISOString(),
    source
  };
}// lib/fetchers.ts
const CACHE_TTL_MS = 15_000;

const cache = new Map<string, { ts: number;  any }>();

async function fetchJSON(url: string, timeoutMs = 8000) {
  const cached = cache.get(url);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) return cached.data;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "accept": "application/json" }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    cache.set(url, { ts: Date.now(), data });
    return data;
  } finally {
    clearTimeout(timeout);
  }
}

export async function getEspnScoreboard(path: string) {
  const url = `https://site.api.espn.com/apis/site/v2/sports/${path}/scoreboard`;
  return fetchJSON(url);
}

export async function getOddsFeed(url: string) {
  return fetchJSON(url);
}// pages/api/live.ts
import type { NextApiRequest, NextApiResponse } from "next";
import { normalizeGame } from "../../lib/normalize";

const SOURCES: Record<string, { path: string; league: string }> = {
  nfl: { path: "football/nfl", league: "NFL" },
  nba: { path: "basketball/nba", league: "NBA" },
  mlb: { path: "baseball/mlb", league: "MLB" },
  wnba: { path: "basketball/wnba", league: "WNBA" },
  mls: { path: "soccer/usa.1", league: "MLS" },
  fifa_world_cup: { path: "soccer/fifa.world", league: "FIFA World Cup" }
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  try {
    const sport = String(req.query.sport || "");
    const cfg = SOURCES[sport];
    if (!cfg) return res.status(400).json({ error: "Unsupported sport" });

    const espnUrl = `https://site.api.espn.com/apis/site/v2/sports/${cfg.path}/scoreboard`;
    const response = await fetch(espnUrl);
    if (!response.ok) throw new Error(`ESPN HTTP ${response.status}`);
    const json = await response.json();

    const games = (json.events ?? []).map((event: any) => {
      const competition = event.competitions?.[0];
      const competitors = competition?.competitors ?? [];
      const home = competitors.find((c: any) => c.homeAway === "home");
      const away = competitors.find((c: any) => c.homeAway === "away");

      return normalizeGame({
        id: event.id,
        league: cfg.league,
        homeTeam: home?.team?.displayName,
        awayTeam: away?.team?.displayName,
        status: competition?.status?.type?.description,
        homeScore: Number(home?.score),
        awayScore: Number(away?.score),
        period: competition?.status?.period,
        startTime: event.date
      }, sport, "espn");
    });

    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({ sport, updatedAt: new Date().toISOString(), games });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || "Unknown error" });
  }
}
// components/SportSection.tsx
import useSWR from "swr";

const fetcher = (url: string) => fetch(url).then(r => r.json());

export function SportSection({ sport }: { sport: string }) {
  const { data, error, isLoading } = useSWR(`/api/live?sport=${sport}`, fetcher, {
    refreshInterval: 15000,
    revalidateOnFocus: true
  });

  if (isLoading) return <div>Loading {sport}...</div>;
  if (error || data?.error) return <div>Failed to load {sport}</div>;

  return (
    <div className="rounded-xl border p-4">
      <h2 className="text-xl font-bold mb-3">{sport.toUpperCase()}</h2>
      <div className="overflow-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr>
              <th>Game</th>
              <th>Status</th>
              <th>Score</th>
              <th>Updated</th>
            </tr>
          </thead>
          <tbody>
            {data.games.map((g: any) => (
              <tr key={g.id}>
                <td>{g.awayTeam} @ {g.homeTeam}</td>
                <td>{g.status}</td>
                <td>{g.awayScore ?? "-"} - {g.homeScore ?? "-"}</td>
                <td>{new Date(g.updatedAt).toLocaleTimeString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}


