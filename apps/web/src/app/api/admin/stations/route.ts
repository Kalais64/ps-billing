import { stationBoard } from "@/server/admin";
import { getDb } from "@/server/db";
import { handle } from "@/lib/http";
import { staffOrThrow } from "@/lib/adminApi";

export const dynamic = "force-dynamic";

export async function GET() {
  return handle(async () => {
    await staffOrThrow();
    return stationBoard(await getDb());
  });
}
