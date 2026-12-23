import { notFound } from "next/navigation";
import { DEV_PLAYER, setDevLeague } from "@/server/rushDeps";
import { DevRush } from "./DevRush";

export const instant = false;

/** "Put do vrha" on this computer only: a made-up player, and nothing is written to the database. ?liga=1…99 picks the league a run starts in. */
export default async function Page({ searchParams }: { searchParams: Promise<{ liga?: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  setDevLeague(Number((await searchParams).liga ?? 1));
  return <DevRush club={DEV_PLAYER} />;
}
