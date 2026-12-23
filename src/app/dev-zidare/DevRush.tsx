"use client";

import type { Club } from "@/server/repo";
import { RushGame } from "@/ui/Game";

export function DevRush({ club }: { club: Club }) {
  return <RushGame club={club} />;
}
