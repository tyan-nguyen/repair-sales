import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/login-form";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export default async function LoginPage() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (session) {
    redirect("/dashboard");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <section className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-6">
          <p className="text-sm font-semibold uppercase tracking-wide text-teal-700">Phase 0</p>
          <h1 className="mt-2 text-2xl font-semibold text-slate-950">Login</h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Đăng nhập bằng tài khoản Supabase Auth để vào dashboard nội bộ.
          </p>
        </div>
        <LoginForm />
      </section>
    </main>
  );
}
