import { notFound } from "next/navigation";
import { DEV_PLAYER } from "@/server/rushDeps";
import { DevRush } from "./DevRush";

/** Zidare on this computer only: a made-up player, and nothing is written to the database. */
export default function Page() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <DevRush club={DEV_PLAYER} />;
}
