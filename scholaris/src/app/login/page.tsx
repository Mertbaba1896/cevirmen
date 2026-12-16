"use client";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/client/api";
import { Button, Notice } from "@/components/ui";

function LoginForm() {
  const search = useSearchParams();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="w-full max-w-sm rounded-xl border border-ink-150 bg-white p-6 shadow-sm"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await api.login(password);
          const next = search.get("next");
          window.location.href = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="mb-5 flex items-center gap-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-ink-900 font-serif font-semibold text-white">S</div>
        <div className="text-lg font-semibold tracking-tight">Scholaris</div>
      </div>
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-ink-500">Access password</span>
        <input
          type="password"
          autoFocus
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="h-10 w-full rounded-md border border-ink-200 px-3 text-sm focus:border-accent-500 focus:outline-none focus:ring-2 focus:ring-accent-100"
        />
      </label>
      {error && <div className="mt-3"><Notice tone="error">{error}</Notice></div>}
      <Button variant="primary" type="submit" className="mt-4 w-full" disabled={busy || !password}>
        Sign in
      </Button>
    </form>
  );
}

export default function LoginPage() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-ink-50 p-4">
      <Suspense>
        <LoginForm />
      </Suspense>
    </div>
  );
}
