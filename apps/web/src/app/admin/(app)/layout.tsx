import { requireStaff } from "@/server/auth";
import { getDb } from "@/server/db";
import { getCafe } from "@/server/settings";
import AdminShell from "./AdminShell";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const staff = await requireStaff();
  const cafe = await getCafe(await getDb());
  return <AdminShell staff={{ name: staff.name, role: staff.role }} cafeName={cafe.name}>{children}</AdminShell>;
}
