import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import {
  Activity,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Globe,
  Hash,
  KeyRound,
  Lock,
  Mail,
  Save,
  Server,
  User,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { HelpTip } from "@/components/HelpTip";
import { SectionAudioExplainer } from "@/components/SectionAudioExplainer";
import { Spinner } from "@/components/Spinner";
import { apiCall, getApiBase, liveApiCall, setApiBase } from "@/lib/api";

export const Route = createFileRoute("/settings")({
  ssr: false,
  component: SettingsPage,
});

interface HealthStatus {
  status?: string;
  pocketbase?: string;
  groq_configured?: boolean;
  autopilot_running?: boolean;
}

function SettingsPage() {
  const [backendUrl, setBackendUrl] = useState(() => getApiBase());
  const [testingBackend, setTestingBackend] = useState(false);
  const [healthResult, setHealthResult] = useState<{
    ok: boolean;
    msg: string;
  } | null>(null);

  const [smtp, setSmtp] = useState({
    host: "",
    port: "587",
    username: "",
    password: "",
    from_email: "",
  });
  const [keys, setKeys] = useState({ minimax: "", openai: "" });
  const [showKeys, setShowKeys] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ kind: "ok" | "err"; msg: string } | null>(null);

  const testBackend = async () => {
    const cleaned = setApiBase(backendUrl);
    setBackendUrl(cleaned);
    setTestingBackend(true);
    setHealthResult(null);
    try {
      const data = await liveApiCall<HealthStatus>("GET", "/api/health");
      setHealthResult({
        ok: true,
        msg: `Connected (${cleaned || "built-in Node.js API"}) · PocketBase: ${
          data.pocketbase ?? "ok"
        } · Groq: ${data.groq_configured ? "Ready" : "Missing key in .env"}`,
      });
    } catch (err) {
      setHealthResult({
        ok: false,
        msg: err instanceof Error ? err.message : "Could not reach backend",
      });
    } finally {
      setTestingBackend(false);
    }
  };

  const save = async () => {
    setSaving(true);
    setToast(null);
    const cleaned = setApiBase(backendUrl);
    setBackendUrl(cleaned);
    try {
      await apiCall("POST", "/api/settings", { smtp, api_keys: keys });
      setToast({ kind: "ok", msg: "Settings saved" });
    } catch (err) {
      setToast({ kind: "err", msg: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell title="Settings">
      <div className="max-w-xl space-y-8">
        <SectionAudioExplainer sectionId="settings" />

        <section className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-5 space-y-3">
          <h2 className="font-display font-semibold flex items-center gap-2">
            <Globe className="h-4 w-4 text-[var(--color-cyan)]" aria-hidden="true" />
            <span>Step 0 — VPS Backend Server URL</span>
          </h2>
          <p className="text-xs text-[var(--color-text-secondary)]">
            Point the dashboard to your FastAPI server running on port 8080 (e.g.{" "}
            <code className="font-mono text-[var(--color-text-primary)]">
              http://YOUR_VPS_IP:8080
            </code>
            ).
          </p>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Server
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
                aria-hidden="true"
              />
              <input
                type="url"
                className={inputCls}
                placeholder="Built-in API (same-origin) or http://YOUR_VPS_IP:8080"
                value={backendUrl}
                onChange={(e) => setBackendUrl(e.target.value)}
                aria-label="FastAPI Backend URL"
              />
            </div>
            <button
              type="button"
              onClick={testBackend}
              disabled={testingBackend}
              className="btn-outline inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              {testingBackend ? (
                <Spinner className="h-3.5 w-3.5" />
              ) : (
                <Activity className="h-3.5 w-3.5 text-[var(--color-cyan)]" aria-hidden="true" />
              )}
              <span>{testingBackend ? "Testing…" : "Save & Test Connection"}</span>
            </button>
          </div>
          {healthResult && (
            <div
              className={`flex items-start gap-2 text-xs ${
                healthResult.ok ? "text-[var(--color-success)]" : "text-[var(--color-error)]"
              }`}
            >
              {healthResult.ok ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <XCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <span>{healthResult.msg}</span>
            </div>
          )}
        </section>

        <section>
          <h2 className="font-display font-semibold flex items-center gap-2">
            <Mail className="h-4 w-4 text-[var(--color-gold)]" aria-hidden="true" />
            <span>Step 1 — Your Email Account (SMTP)</span>
          </h2>
          <p className="text-xs text-[var(--color-text-secondary)] mt-1 mb-4">
            Enter your email server details so the app can send your messages.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field
              label="Server Host"
              icon={Server}
              helpText="Your email provider's server name, like smtp.gmail.com."
            >
              <input
                className={inputCls}
                placeholder="smtp.example.com"
                value={smtp.host}
                onChange={(e) => setSmtp({ ...smtp, host: e.target.value })}
              />
            </Field>
            <Field
              label="Port"
              icon={Hash}
              helpText="The connection port number—587 is standard for almost all email accounts."
            >
              <input
                className={inputCls}
                placeholder="587"
                value={smtp.port}
                onChange={(e) => setSmtp({ ...smtp, port: e.target.value })}
              />
            </Field>
            <Field
              label="Username"
              icon={User}
              helpText="Your email login name, usually your full email address."
            >
              <input
                className={inputCls}
                placeholder="you@domain.com"
                value={smtp.username}
                onChange={(e) => setSmtp({ ...smtp, username: e.target.value })}
              />
            </Field>
            <Field
              label="Password"
              icon={Lock}
              helpText="Your mailbox password or app-specific password."
            >
              <input
                type="password"
                className={inputCls}
                placeholder="••••••••"
                value={smtp.password}
                onChange={(e) => setSmtp({ ...smtp, password: e.target.value })}
              />
            </Field>
            <div className="sm:col-span-2">
              <Field
                label="From Email Address"
                icon={Mail}
                helpText="The email address people see as the sender when they receive your email."
              >
                <input
                  type="email"
                  className={inputCls}
                  placeholder="hello@yourdomain.com"
                  value={smtp.from_email}
                  onChange={(e) => setSmtp({ ...smtp, from_email: e.target.value })}
                />
              </Field>
            </div>
          </div>
        </section>

        <section>
          <button
            type="button"
            onClick={() => setShowKeys((v) => !v)}
            className="inline-flex items-center gap-1.5 text-sm text-[var(--color-cyan)] font-mono hover:underline cursor-pointer whitespace-nowrap shrink-0"
          >
            {showKeys ? (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            )}
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Step 2 — AI Model API Keys (Optional)</span>
          </button>
          {showKeys && (
            <div className="mt-3 grid grid-cols-1 gap-4">
              <Field
                label="MiniMax API Key"
                icon={KeyRound}
                helpText="Optional secret key if you want to connect your own MiniMax AI account."
              >
                <input
                  type="password"
                  className={inputCls}
                  placeholder="Enter MiniMax key"
                  value={keys.minimax}
                  onChange={(e) => setKeys({ ...keys, minimax: e.target.value })}
                />
              </Field>
              <Field
                label="OpenAI API Key"
                icon={KeyRound}
                helpText="Optional secret key if you want to connect your own OpenAI account."
              >
                <input
                  type="password"
                  className={inputCls}
                  placeholder="Enter OpenAI key"
                  value={keys.openai}
                  onChange={(e) => setKeys({ ...keys, openai: e.target.value })}
                />
              </Field>
            </div>
          )}
        </section>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="btn-gold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {saving ? (
              <Spinner className="h-4 w-4" />
            ) : (
              <Save className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{saving ? "Saving…" : "Save Settings"}</span>
          </button>
          {toast && (
            <span
              className={`text-sm ${
                toast.kind === "ok" ? "text-[var(--color-success)]" : "text-[var(--color-error)]"
              }`}
            >
              {toast.msg}
            </span>
          )}
        </div>
      </div>
    </AppShell>
  );
}

const inputCls =
  "w-full pl-8 pr-3 py-2 rounded-md bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] text-sm focus:outline-none focus:border-[var(--color-cyan)]";

function Field({
  label,
  icon: Icon,
  helpText,
  children,
}: {
  label: string;
  icon: LucideIcon;
  helpText?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <div className="flex items-center gap-1.5 text-xs uppercase tracking-wider text-[var(--color-text-secondary)] mb-1 font-mono">
        <span>{label}</span>
        {helpText && <HelpTip label={label} text={helpText} />}
      </div>
      <div className="relative">
        <Icon
          className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
          aria-hidden="true"
        />
        {children}
      </div>
    </label>
  );
}
