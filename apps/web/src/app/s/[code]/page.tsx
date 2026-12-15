import { notFound } from "next/navigation";
import { getActiveSession, getStationByCode, listPackages, sweep } from "@/server/billing";
import { getDb } from "@/server/db";
import { getCafe, getLoyalty } from "@/server/settings";
import StationClient from "./StationClient";

export const dynamic = "force-dynamic";

export default async function StationPage({ params, searchParams }: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ t?: string }>;
}) {
  const { code } = await params;
  const { t } = await searchParams;
  const db = await getDb();
  await sweep(db, new Date());
  const station = await getStationByCode(db, code);
  if (!station || !station.active) notFound();
  const [packages, active, cafe, loyalty] = await Promise.all([
    listPackages(db),
    getActiveSession(db, station.id),
    getCafe(db),
    getLoyalty(db),
  ]);
  return (
    <StationClient
      cafeName={cafe.name}
      station={{ code: station.code, name: station.name }}
      token={t ?? null}
      busy={active ? { endsAt: active.ends_at.toISOString() } : null}
      packages={packages.map((p) => ({ id: p.id, name: p.name, minutes: p.minutes, price: p.price }))}
      loyalty={loyalty}
    />
  );
}
