import { stationBoard } from "@/server/admin";
import { listPackages } from "@/server/billing";
import { requireStaff } from "@/server/auth";
import { getDb } from "@/server/db";
import BoardClient from "./BoardClient";

export const dynamic = "force-dynamic";

export default async function AdminHome() {
  const staff = await requireStaff();
  const db = await getDb();
  const [board, packages] = await Promise.all([stationBoard(db), listPackages(db)]);
  return (
    <BoardClient
      initial={board}
      packages={packages.map((p) => ({ id: p.id, name: p.name, minutes: p.minutes, price: p.price }))}
      canCustom={staff.role !== "cashier"}
    />
  );
}
