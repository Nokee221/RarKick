import type { Metadata } from "next";
import { Admin } from "@/ui/admin/Admin";

export const metadata: Metadata = { title: "Admin · Dnevna utakmica", robots: { index: false } };

/** Admin screens. Every /api/admin route checks app_metadata.role = 'admin' itself. */
export default function AdminPage() {
  // Same condition as the game's demo login (src/app/page.tsx).
  const demo = process.env.NODE_ENV === "development" && Boolean(process.env.DEMO_EMAIL);
  return <Admin demo={demo} />;
}
