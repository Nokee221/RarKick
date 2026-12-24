import { notFound } from "next/navigation";
import { Clasico } from "@/ui/screens/Clasico";

export const instant = false;

/** "El Clasico" on this computer only. Both players side by side, or one per window with ?igrac=1 and ?igrac=2 (&kod=… as from a friend's link). */
export default async function Page({ searchParams }: { searchParams: Promise<{ igrac?: string; kod?: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { igrac, kod } = await searchParams;
  if (igrac === "1" || igrac === "2") {
    return (
      <div className="mx-auto flex min-h-dvh max-w-[540px] flex-col">
        <Clasico player={igrac === "1" ? 1 : 2} invite={kod ?? null} />
      </div>
    );
  }
  return (
    <div className="flex min-h-dvh items-center justify-center gap-6 p-4">
      {([1, 2] as const).map((p) => (
        // The transform keeps the full-screen goal scene inside its own "phone".
        <div key={p} className="flex h-[780px] w-[390px] flex-none [transform:translateZ(0)] flex-col overflow-hidden rounded-[32px] border-4 border-line bg-bg [&_.against-title]:text-[44px]! [&_.goal-title]:text-[72px]!">
          <Clasico player={p} sound={p === 1} />
        </div>
      ))}
    </div>
  );
}
