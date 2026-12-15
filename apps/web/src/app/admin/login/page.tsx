import { redirect } from "next/navigation";
import { currentStaff } from "@/server/auth";
import LoginClient from "./LoginClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "Masuk — Dashboard PS Corner" };

export default async function LoginPage() {
  if (await currentStaff()) redirect("/admin");
  return <LoginClient demo={process.env.NODE_ENV !== "production" || process.env.DEMO_MODE === "1"} />;
}
