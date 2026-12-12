import type { Metadata } from "next";
import { Admin } from "@/ui/admin/Admin";

export const metadata: Metadata = { title: "Admin · Dnevna utakmica", robots: { index: false } };

/** Admin screens. Every /api/admin route checks app_metadata.role = 'admin' itself. */
export default function AdminPage() {
  return <Admin />;
}
