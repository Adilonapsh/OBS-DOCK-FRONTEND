'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Loader2,
  LogOut,
  ShieldCheck,
  Smartphone,
  User,
} from "lucide-react";
import AuthLayout from "../../components/AuthLayout";
import { createClient } from "@/utils/supabase/client";
import { logoutToLogin } from "@/utils/logout";

const STATE_PATTERN = /^[A-Za-z0-9_-]{16,200}$/;

type AccountInfo = {
  email: string;
  username: string;
};

type Phase = "loading" | "invalid" | "ready" | "approving" | "success" | "error";

const errorBox =
  "bg-red-50 border border-red-200 text-red-600 text-sm px-3.5 py-2.5 rounded-lg flex items-start gap-2";
const successBox =
  "bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm px-3.5 py-2.5 rounded-lg flex items-start gap-2";

function LoginWithKelunoContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const supabase = useMemo(() => createClient(), []);
  const state = (searchParams.get("state") || "").trim();
  const stateValid = STATE_PATTERN.test(state);
  const nextPath = `/kelunocam/login?state=${encodeURIComponent(state)}`;

  const [phase, setPhase] = useState<Phase>("loading");
  const [account, setAccount] = useState<AccountInfo | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    const init = async () => {
      if (!stateValid) {
        setPhase("invalid");
        return;
      }

      const { data: { session } } = await supabase.auth.getSession();
      if (cancelled) return;
      if (!session?.user) {
        router.replace(`/login?next=${encodeURIComponent(nextPath)}`);
        return;
      }

      const user = session.user;
      const metadata = (user.user_metadata || {}) as Record<string, unknown>;
      let username = typeof metadata.username === "string" ? metadata.username : "";
      let email = user.email || "";

      try {
        const { data: profile } = await supabase
          .from("profiles")
          .select("username, email")
          .eq("id", user.id)
          .maybeSingle();
        const row = profile as { username?: string | null; email?: string | null } | null;
        if (row?.username) username = row.username;
        if (row?.email) email = row.email;
      } catch {
        // Profil gagal dibaca tidak menghalangi login; email dari auth cukup.
      }

      if (cancelled) return;
      setAccount({ email, username });
      setPhase("ready");
    };

    void init();
    return () => {
      cancelled = true;
    };
  }, [nextPath, router, stateValid, supabase]);

  const approve = useCallback(async () => {
    if (!stateValid) return;
    setError("");
    setPhase("approving");

    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        router.replace(`/login?next=${encodeURIComponent(nextPath)}`);
        return;
      }

      const res = await fetch("/api/kelunocam/auth/approve", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ state }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        account?: Partial<AccountInfo>;
      };

      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Gagal menghubungkan akun Keluno.");
      }

      if (data.account) {
        setAccount((prev) => ({
          email: data.account?.email || prev?.email || "",
          username: data.account?.username || prev?.username || "",
        }));
      }
      setPhase("success");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menghubungkan akun Keluno.");
      setPhase("error");
    }
  }, [nextPath, router, state, stateValid, supabase]);

  const switchAccount = useCallback(async () => {
    await logoutToLogin(supabase, `/login?next=${encodeURIComponent(nextPath)}`);
  }, [nextPath, supabase]);

  const displayName = account?.username?.trim() || account?.email?.trim() || "";

  return (
    <AuthLayout
      title="Login with Keluno"
      subtitle="Hubungkan Keluno Cam ke akun Keluno tanpa menyalin private key."
      footer={
        <>
          <p>
            Bukan akun yang dimaksud?{" "}
            <button
              type="button"
              onClick={() => void switchAccount()}
              className="font-semibold text-brand-600 hover:text-brand-700 transition-colors"
            >
              Ganti akun
            </button>
          </p>
          <p className="mt-1">
            <Link href="/dashboard" className="font-medium text-slate-600 hover:text-slate-800 transition-colors">
              Kembali ke dashboard
            </Link>
          </p>
        </>
      }
    >
      <div className="space-y-5">
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-brand-600 text-white grid place-items-center shrink-0">
            <Smartphone className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900">Keluno Cam</p>
            <p className="text-xs text-slate-500 leading-relaxed">
              Aplikasi Android akan otomatis tersambung setelah kamu menekan tombol di bawah.
            </p>
          </div>
        </div>

        {phase === "loading" && (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin" />
            Memeriksa sesi Keluno...
          </div>
        )}

        {phase === "invalid" && (
          <div role="alert" className={errorBox}>
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Tautan login tidak valid atau tidak lengkap.</p>
              <p className="mt-1 text-xs leading-relaxed">
                Buka lagi aplikasi Keluno Cam lalu tekan <strong>Login with Keluno</strong>.
              </p>
            </div>
          </div>
        )}

        {phase !== "loading" && phase !== "invalid" && account && (
          <div className="rounded-xl border border-slate-200 p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <User className="w-3.5 h-3.5" /> Akun Keluno
            </div>
            <p className="text-sm font-bold text-slate-900 break-words">
              {displayName || "Akun Keluno"}
            </p>
            {account.email && account.email !== displayName && (
              <p className="text-xs text-slate-500 break-words">{account.email}</p>
            )}
          </div>
        )}

        {phase === "ready" && (
          <>
            <div className="rounded-xl border border-blue-100 bg-blue-50 p-3 text-xs text-blue-700 leading-relaxed flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Keluno Cam akan memakai private key akun ini untuk chat, OBS, dan sinkronisasi
                pengaturan cloud. Private key tidak ditampilkan atau dikirim lewat tautan.
              </span>
            </div>
            <button
              type="button"
              onClick={() => void approve()}
              className="w-full flex justify-center py-3 px-4 border border-transparent rounded-lg shadow-sm text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-brand-600 transition-all active:scale-[0.99] gap-2 items-center"
            >
              <KeyRound className="w-4 h-4" />
              Lanjutkan ke Keluno Cam
            </button>
          </>
        )}

        {phase === "approving" && (
          <div className="flex items-center justify-center gap-2 py-3 text-sm font-semibold text-slate-600">
            <Loader2 className="w-4 h-4 animate-spin" />
            Menghubungkan aplikasi...
          </div>
        )}

        {phase === "success" && (
          <div className={successBox}>
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Login berhasil.</p>
              <p className="mt-1 text-xs leading-relaxed">
                Kembali ke aplikasi Keluno Cam. Aplikasi akan tersambung otomatis; tab browser ini
                bisa ditutup.
              </p>
            </div>
          </div>
        )}

        {(phase === "error" || (error && phase !== "success")) && (
          <>
            <div role="alert" className={errorBox}>
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error || "Gagal menghubungkan akun Keluno."}</span>
            </div>
            <button
              type="button"
              onClick={() => void approve()}
              className="w-full flex justify-center py-2.5 px-4 border border-slate-300 rounded-lg text-sm font-semibold text-slate-700 bg-white hover:bg-slate-50 transition-colors"
            >
              Coba lagi
            </button>
          </>
        )}

        {phase !== "invalid" && (
          <button
            type="button"
            onClick={() => void switchAccount()}
            className="w-full flex justify-center items-center gap-2 py-2 text-xs font-medium text-slate-500 hover:text-slate-700 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Keluar & gunakan akun lain
          </button>
        )}
      </div>
    </AuthLayout>
  );
}

export default function LoginWithKelunoPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 grid place-items-center text-slate-500 text-sm">
          Memuat...
        </div>
      }
    >
      <LoginWithKelunoContent />
    </Suspense>
  );
}
