import "server-only";

import { timingSafeEqual } from "node:crypto";
import { GameError } from "./game";

/** Background jobs are called with `Authorization: Bearer <CRON_SECRET>`. */
export function requireCron(request: Request): void {
  const secret = process.env.CRON_SECRET ?? "";
  const given = (request.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  if (!secret || a.length !== b.length || !timingSafeEqual(a, b)) throw new GameError("unauthorized", 401);
}
