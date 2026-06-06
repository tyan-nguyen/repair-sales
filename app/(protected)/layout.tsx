import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export default async function ProtectedLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: roleRows } = await supabase
    .from("user_profile_roles")
    .select("role_code")
    .eq("user_id", user.id);
  const userRoles = (roleRows ?? []).map((row) => row.role_code as string);

  return <DashboardShell userEmail={user.email} userId={user.id} userRoles={userRoles}>{children}</DashboardShell>;
}
