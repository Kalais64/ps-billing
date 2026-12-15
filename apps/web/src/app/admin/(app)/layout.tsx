import { requireStaff } from "@/server/auth";
import AdminShell from "./AdminShell";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const staff = await requireStaff();
  return <AdminShell staff={{ name: staff.name, role: staff.role }}>{children}</AdminShell>;
}
