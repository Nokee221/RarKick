import { requireCron } from "@/server/cron";
import { handle } from "@/server/http";
import { sendReminders } from "@/server/push";

export const maxDuration = 60;

/** Daily reminder at 18:00 to players who have not played yet. */
export async function POST(request: Request) {
  return handle(async () => {
    requireCron(request);
    return sendReminders();
  });
}
