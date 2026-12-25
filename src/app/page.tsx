import { PROBA } from "@/server/proba";
import { Game } from "@/ui/Game";

export default function Home() {
  // The demo login exists only in `npm run dev` with DEMO_EMAIL set (see src/server/dev.ts).
  const demo = process.env.NODE_ENV === "development" && (PROBA || Boolean(process.env.DEMO_EMAIL));
  return <Game demo={demo} />;
}
