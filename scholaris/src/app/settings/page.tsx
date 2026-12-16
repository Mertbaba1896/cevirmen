"use client";
import { useEffect, useState } from "react";
import { Button, Dialog, Notice, Spinner } from "@/components/ui";
import { ProfileFields } from "@/components/workspace/ConfigPanel";
import { api, notifyDocsChanged } from "@/lib/client/api";
import type { EditingProfile } from "@/lib/options";

type Health = Awaited<ReturnType<typeof api.health>>;

export default function SettingsPage() {
  const [profile, setProfile] = useState<EditingProfile | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [msg, setMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [typed, setTyped] = useState("");

  useEffect(() => {
    api.getSettings().then(setProfile).catch((e) => setMsg({ tone: "error", text: e.message }));
    api.health().then(setHealth).catch(() => {});
  }, []);

  return (
    <div className="scrollbar-thin h-full overflow-y-auto">
      <div className="mx-auto max-w-2xl px-5 py-8 md:px-8 md:py-10">
        <h1 className="font-serif text-2xl font-semibold tracking-tight">Settings</h1>
        {msg && <div className="mt-4"><Notice tone={msg.tone} onClose={() => setMsg(null)}>{msg.text}</Notice></div>}

        <section className="mt-8">
          <h2 className="text-sm font-semibold text-ink-900">Default editing profile</h2>
          <p className="mb-4 text-xs text-ink-500">Used for new documents. Each document keeps its own settings afterwards.</p>
          {profile ? (
            <div className="rounded-lg border border-ink-150 bg-white p-4">
              <ProfileFields profile={profile} onProfile={setProfile} />
              <Button
                variant="primary"
                className="mt-4"
                onClick={async () => {
                  try {
                    await api.putSettings(profile);
                    setMsg({ tone: "success", text: "Default profile saved." });
                  } catch (e) {
                    setMsg({ tone: "error", text: (e as Error).message });
                  }
                }}
              >
                Save defaults
              </Button>
            </div>
          ) : (
            <Spinner />
          )}
        </section>

        <section className="mt-10">
          <h2 className="text-sm font-semibold text-ink-900">Claude configuration</h2>
          <p className="mb-3 text-xs text-ink-500">Configured on the server through environment variables (see README). Secrets are never shown here.</p>
          {health && (
            <dl className="grid grid-cols-[10rem_1fr] gap-y-1.5 rounded-lg border border-ink-150 bg-white p-4 text-sm">
              <dt className="text-ink-500">API credential</dt>
              <dd>{health.credentialConfigured ? "Configured" : <span className="text-amber-700">Not set (ANTHROPIC_API_KEY)</span>}</dd>
              <dt className="text-ink-500">Editing model</dt>
              <dd className="font-mono text-xs leading-5">{health.model}</dd>
              <dt className="text-ink-500">Review model</dt>
              <dd className="font-mono text-xs leading-5">{health.reviewModel}</dd>
              <dt className="text-ink-500">Refusal fallback</dt>
              <dd>{health.serverFallbacks ? "On (server-side)" : "Off"}</dd>
              <dt className="text-ink-500">Limit per edit</dt>
              <dd>{health.maxChars.toLocaleString()} characters</dd>
              <dt className="text-ink-500">Access password</dt>
              <dd>{health.authEnabled ? "Enabled" : <span className="text-ink-500">Off — only run on a trusted machine or network</span>}</dd>
            </dl>
          )}
        </section>

        <section className="mt-10">
          <h2 className="text-sm font-semibold text-ink-900">Privacy &amp; data</h2>
          <div className="mt-2 space-y-2 text-xs leading-relaxed text-ink-600">
            <p>Documents, versions and edit runs are stored only in this server&apos;s local SQLite database. They are never published or shared.</p>
            <p>Text is sent to the Anthropic API only when you start an edit. Under Anthropic&apos;s commercial terms, API inputs and outputs are not used to train models by default; check your organisation&apos;s agreement for retention details.</p>
            <p>Server logs record identifiers, sizes and timings only — never document text.</p>
          </div>
          <Button variant="danger" className="mt-4" onClick={() => setConfirm(true)}>
            Delete all documents…
          </Button>
        </section>
      </div>
      <Dialog
        open={confirm}
        onClose={() => { setConfirm(false); setTyped(""); }}
        title="Delete all documents?"
        footer={
          <>
            <Button onClick={() => { setConfirm(false); setTyped(""); }}>Cancel</Button>
            <Button
              variant="danger"
              disabled={typed !== "DELETE"}
              onClick={async () => {
                try {
                  const r = await api.deleteAll();
                  setMsg({ tone: "success", text: `${r.deleted} document(s) and all their versions and edit runs were deleted.` });
                  notifyDocsChanged();
                } catch (e) {
                  setMsg({ tone: "error", text: (e as Error).message });
                }
                setConfirm(false);
                setTyped("");
              }}
            >
              Delete everything
            </Button>
          </>
        }
      >
        <p>Every document, version and edit run is permanently removed from this server. Type <b>DELETE</b> to confirm.</p>
        <input value={typed} onChange={(e) => setTyped(e.target.value)} className="mt-3 h-9 w-full rounded-md border border-ink-200 px-2.5 text-sm" aria-label="Type DELETE to confirm" />
      </Dialog>
    </div>
  );
}
