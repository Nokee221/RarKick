import { notFound } from "next/navigation";
import { PROBA } from "@/server/proba";
import { ProbaMenu } from "./ProbaMenu";

export const instant = false;

/** Start page of `npm run proba`; does not exist anywhere else. */
export default function Page() {
  if (!PROBA) notFound();
  return <ProbaMenu />;
}
