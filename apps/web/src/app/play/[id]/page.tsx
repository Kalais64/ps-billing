import { notFound } from "next/navigation";
import { getSessionView, listPackages } from "@/server/billing";
import { getDb } from "@/server/db";
import PlayClient from "./PlayClient";

export const dynamic = "force-dynamic";

export default async function PlayPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = await getDb();
  const [s, pkgs] = await Promise.all([getSessionView(db, id), listPackages(db)]);
  if (!s) notFound();
  const packages = pkgs.map((p) => ({ id: p.id, name: p.name, minutes: p.minutes, price: p.price }));
  return <PlayClient initial={s} packages={packages} />;
}
