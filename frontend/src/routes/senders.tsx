import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  Flame,
  FlaskConical,
  Gauge,
  Hash,
  Lock,
  Mail,
  Pause,
  Percent,
  Play,
  Plus,
  RefreshCw,
  Save,
  Server,
  Tag,
  User,
  Clock,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { HelpTip } from "@/components/HelpTip";
import { SectionAudioExplainer } from "@/components/SectionAudioExplainer";
import { Spinner } from "@/components/Spinner";
import { apiCall } from "@/lib/api";
import {
  calcEffectiveLimit,
  errMsg,
  getWarmupDay,
  listSenders,
  updateSenderWarmup,
  type Sender,
} from "@/lib/senders";

export const Route = createFileRoute("/senders")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "SMTP Senders — Income Engine" },
      { name: "description", content: "Add, list and test SMTP senders for campaign delivery." },
      { property: "og:title", content: "SMTP Senders — Income Engine" },
      {
        property: "og:description",
        content: "Add, list and test SMTP senders for campaign delivery.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SendersPage,
});

const empty = {
  label: "",
  host: "",
  port: 587,
  username: "",
  password: "",
  from_email: "",
  from_name: "",
  daily_cap: 50,
  starting_daily_limit: 20,
  daily_ramp_percentage: 20,
  min_delay_seconds: 45,
  max_delay_seconds: 120,
  warmup_enabled: true,
};

type WarmupDraft = {
  starting_daily_limit: number;
  daily_ramp_percentage: number;
  min_delay_seconds: number;
  max_delay_seconds: number;
};

type TestResult = { ok: boolean; error?: string };

function SendersPage() {
  const [form, setForm] = useState(empty);
  const [saving, setSaving] = useState(false);
  const [senders, setSenders] = useState<Sender[]>([]);
  const [drafts, setDrafts] = useState<Record<string, WarmupDraft>>({});
  const [loading, setLoading] = useState(false);
  const [testing, setTesting] = useState<string | null>(null);
  const [updatingWarmup, setUpdatingWarmup] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, TestResult>>({});

  const load = async () => {
    setLoading(true);
    try {
      const items = await listSenders();
      setSenders(items);
      setDrafts(
        Object.fromEntries(
          items.map((s) => [
            s.id,
            {
              starting_daily_limit: Number(s.starting_daily_limit ?? 20),
              daily_ramp_percentage: Number(s.daily_ramp_percentage ?? 20),
              min_delay_seconds: Number(s.min_delay_seconds ?? 45),
              max_delay_seconds: Number(s.max_delay_seconds ?? 120),
            },
          ]),
        ),
      );
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const minDelay = Math.max(0, Number(form.min_delay_seconds));
      const maxDelay = Math.max(minDelay, Number(form.max_delay_seconds));
      const warmupStartedAt = form.warmup_enabled ? new Date().toISOString() : undefined;
      const created = await apiCall<Record<string, unknown>>("POST", "/api/senders", {
        ...form,
        port: Number(form.port),
        daily_cap: Number(form.daily_cap),
        starting_daily_limit: Number(form.starting_daily_limit),
        daily_ramp_percentage: Number(form.daily_ramp_percentage),
        min_delay_seconds: minDelay,
        max_delay_seconds: maxDelay,
        warmup_enabled: form.warmup_enabled,
        ...(warmupStartedAt ? { warmup_started_at: warmupStartedAt } : {}),
      });
      const createdObj =
        created && typeof created === "object" && "sender" in created
          ? (created.sender as Record<string, unknown>)
          : created;
      const createdId = String(createdObj?.id ?? createdObj?._id ?? "");
      if (createdId) {
        await updateSenderWarmup(
          { id: createdId },
          {
            daily_cap: Number(form.daily_cap),
            starting_daily_limit: Number(form.starting_daily_limit),
            daily_ramp_percentage: Number(form.daily_ramp_percentage),
            min_delay_seconds: minDelay,
            max_delay_seconds: maxDelay,
            warmup_enabled: form.warmup_enabled,
            warmup_started_at: warmupStartedAt,
          },
        );
      }
      toast.success("Sender added");
      setForm(empty);
      load();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  const test = async (id: string) => {
    setTesting(id);
    try {
      const r = await apiCall<TestResult>("POST", `/api/senders/${id}/test`, {});
      setResults((m) => ({ ...m, [id]: { ok: !!r?.ok, error: r?.error } }));
    } catch (err) {
      setResults((m) => ({ ...m, [id]: { ok: false, error: errMsg(err) } }));
    } finally {
      setTesting(null);
    }
  };

  const saveWarmup = async (sender: Sender, mode: "save" | "start" | "pause") => {
    const d = drafts[sender.id] ?? {
      starting_daily_limit: Number(sender.starting_daily_limit ?? 20),
      daily_ramp_percentage: Number(sender.daily_ramp_percentage ?? 20),
      min_delay_seconds: Number(sender.min_delay_seconds ?? 45),
      max_delay_seconds: Number(sender.max_delay_seconds ?? 120),
    };
    const minDelay = Math.max(0, Number(d.min_delay_seconds));
    const maxDelay = Math.max(minDelay, Number(d.max_delay_seconds));
    const enable =
      mode === "start" ? true : mode === "pause" ? false : Boolean(sender.warmup_enabled);

    setUpdatingWarmup(sender.id);
    try {
      const res = await updateSenderWarmup(sender, {
        daily_cap: Number(sender.daily_cap ?? 50),
        starting_daily_limit: Number(d.starting_daily_limit),
        daily_ramp_percentage: Number(d.daily_ramp_percentage),
        min_delay_seconds: minDelay,
        max_delay_seconds: maxDelay,
        warmup_enabled: enable,
        warmup_started_at: enable
          ? (sender.warmup_started_at ?? new Date().toISOString())
          : sender.warmup_started_at,
      });
      setSenders((prev) => prev.map((item) => (item.id === sender.id ? res.sender : item)));
      toast.success(
        mode === "start"
          ? "Warm-up started"
          : mode === "pause"
            ? "Warm-up paused"
            : "Warm-up settings saved",
      );
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setUpdatingWarmup(null);
    }
  };

  const set = (k: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form, [k]: e.target.value });

  const setDraft =
    (id: string, k: keyof WarmupDraft) => (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = Number(e.target.value);
      setDrafts((prev) => ({
        ...prev,
        [id]: {
          ...(prev[id] ?? {
            starting_daily_limit: 20,
            daily_ramp_percentage: 20,
            min_delay_seconds: 45,
            max_delay_seconds: 120,
          }),
          [k]: value,
        },
      }));
    };

  return (
    <AppShell title="Email Accounts (SMTP)">
      <div className="max-w-5xl space-y-8">
        <SectionAudioExplainer sectionId="senders" />

        <form
          onSubmit={submit}
          className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-6 space-y-4"
        >
          <div>
            <h2 className="font-display font-semibold flex items-center gap-2">
              <Mail className="h-4 w-4 text-[var(--color-cyan)]" aria-hidden="true" />
              Step 1 — Add an Email Account
            </h2>
            <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
              Connect an email inbox so the app can send messages from it.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <F
              label="Account nickname"
              icon={Tag}
              helpText="Give this email account a friendly nickname so you recognize it later."
            >
              <input
                required
                placeholder="e.g. Main Sales Inbox"
                className={inpIcon}
                value={form.label}
                onChange={set("label")}
              />
            </F>
            <F
              label="Mail server (Host)"
              icon={Server}
              helpText="Your email provider's server address, like smtp.gmail.com."
            >
              <input
                required
                placeholder="e.g. smtp.gmail.com"
                className={inpIcon}
                value={form.host}
                onChange={set("host")}
              />
            </F>
            <F
              label="Port number"
              icon={Hash}
              helpText="The mail server door number—587 works for almost every inbox."
            >
              <input
                required
                type="number"
                className={inpIcon}
                value={form.port}
                onChange={set("port")}
              />
            </F>
            <F
              label="Username"
              icon={User}
              helpText="Usually your full email address used to log into your mailbox."
            >
              <input
                required
                className={inpIcon}
                value={form.username}
                onChange={set("username")}
              />
            </F>
            <F
              label="Password / App key"
              icon={Lock}
              helpText="Your email password or special app password so we can send safely."
            >
              <input
                required
                type="password"
                className={inpIcon}
                value={form.password}
                onChange={set("password")}
              />
            </F>
            <F
              label="From email"
              icon={Mail}
              helpText="The exact email address people will see in their inbox."
            >
              <input
                required
                type="email"
                placeholder="you@yourdomain.com"
                className={inpIcon}
                value={form.from_email}
                onChange={set("from_email")}
              />
            </F>
            <F
              label="From name"
              icon={User}
              helpText="Your name or company name shown next to your email address."
            >
              <input
                placeholder="e.g. Alex from Acme"
                className={inpIcon}
                value={form.from_name}
                onChange={set("from_name")}
              />
            </F>
            <F
              label="Max emails per day"
              icon={Gauge}
              helpText="The highest number of emails this account is allowed to send in one day."
            >
              <input
                required
                type="number"
                min={1}
                className={inpIcon}
                value={form.daily_cap}
                onChange={set("daily_cap")}
              />
            </F>
            <F
              label="Day 1 starting limit"
              icon={Flame}
              helpText="How many emails to send on the very first day while warming up."
            >
              <input
                required
                type="number"
                min={1}
                className={inpIcon}
                value={form.starting_daily_limit}
                onChange={set("starting_daily_limit")}
              />
            </F>
            <F
              label="Daily boost (%)"
              icon={Percent}
              helpText="How much to grow your daily sending limit each day automatically."
            >
              <input
                required
                type="number"
                min={0}
                className={inpIcon}
                value={form.daily_ramp_percentage}
                onChange={set("daily_ramp_percentage")}
              />
            </F>
            <F
              label="Min wait (seconds)"
              icon={Clock}
              helpText="The shortest pause between each email so you look like a real human."
            >
              <input
                required
                type="number"
                min={0}
                className={inpIcon}
                value={form.min_delay_seconds}
                onChange={set("min_delay_seconds")}
              />
            </F>
            <F
              label="Max wait (seconds)"
              icon={Clock}
              helpText="The longest pause between each email so your sending stays natural."
            >
              <input
                required
                type="number"
                min={0}
                className={inpIcon}
                value={form.max_delay_seconds}
                onChange={set("max_delay_seconds")}
              />
            </F>
          </div>
          <div className="flex items-center gap-2">
            <label className="inline-flex items-center gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={form.warmup_enabled}
                onChange={(e) => setForm({ ...form, warmup_enabled: e.target.checked })}
                className="h-4 w-4 accent-[var(--color-gold)] rounded cursor-pointer"
              />
              <span>Slowly warm up this inbox automatically (recommended to avoid Spam)</span>
            </label>
            <HelpTip
              label="Slowly warm up this inbox"
              text="Starts with a few emails a day and grows slowly so your emails stay out of Spam."
            />
          </div>
          <div>
            <button
              type="submit"
              disabled={saving}
              className="btn-gold inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              {saving ? <Spinner /> : <Plus className="h-4 w-4" aria-hidden="true" />}{" "}
              {saving ? "Saving…" : "Add Email Account"}
            </button>
          </div>
        </form>

        <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[var(--color-border-subtle)]">
            <div>
              <h2 className="font-display font-semibold flex items-center gap-2">
                <Server className="h-4 w-4 text-[var(--color-gold)]" aria-hidden="true" />
                Your Email Accounts &amp; Warm-Up
              </h2>
              <p className="text-xs text-[var(--color-text-secondary)]">
                Adjust daily limits, test connections, or pause warm-up per inbox.
              </p>
            </div>
            <div className="flex items-center gap-4">
              <Link
                to="/warmup"
                className="text-xs font-mono text-[var(--color-gold)] hover:underline inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                Warm-up Schedule
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </Link>
              <button
                onClick={load}
                className="text-xs font-mono text-[var(--color-cyan)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                {loading ? (
                  <Spinner className="h-3 w-3" />
                ) : (
                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                )}{" "}
                Refresh
              </button>
            </div>
          </div>
          <table className="w-full text-sm">
            <thead className="bg-[var(--color-bg-elevated)] text-left text-xs uppercase tracking-wider text-[var(--color-text-secondary)] font-mono">
              <tr>
                <th className="px-4 py-2">Sender</th>
                <th className="px-4 py-2">Warm-up &amp; Throttling</th>
                <th className="px-4 py-2">Today&apos;s Effective Limit</th>
                <th className="px-4 py-2">Status</th>
                <th className="px-4 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {senders.map((s) => {
                const r = results[s.id];
                const d = drafts[s.id] ?? {
                  starting_daily_limit: Number(s.starting_daily_limit ?? 20),
                  daily_ramp_percentage: Number(s.daily_ramp_percentage ?? 20),
                  min_delay_seconds: Number(s.min_delay_seconds ?? 45),
                  max_delay_seconds: Number(s.max_delay_seconds ?? 120),
                };
                const maxCap = Number(s.daily_cap ?? 50);
                const day = getWarmupDay(s.warmup_started_at);
                const computedLimit = calcEffectiveLimit(
                  maxCap,
                  d.starting_daily_limit,
                  d.daily_ramp_percentage,
                  day,
                );
                const isEdited =
                  d.starting_daily_limit !== Number(s.starting_daily_limit ?? 20) ||
                  d.daily_ramp_percentage !== Number(s.daily_ramp_percentage ?? 20);
                const effectiveLimit = s.warmup_enabled
                  ? isEdited || s.effective_daily_limit == null
                    ? computedLimit
                    : Number(s.effective_daily_limit)
                  : maxCap;

                return (
                  <tr key={s.id} className="border-t border-[var(--color-border-subtle)] align-top">
                    <td className="px-4 py-3 space-y-1">
                      <div className="font-medium">{s.label}</div>
                      <div className="font-mono text-xs text-[var(--color-text-secondary)]">
                        {s.from_email}
                      </div>
                      <div className="font-mono text-[11px] text-[var(--color-text-secondary)]">
                        {s.host} · Max cap {maxCap}/day
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="grid grid-cols-2 gap-2 max-w-xs">
                        <label className="block">
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase text-[var(--color-text-secondary)] mb-0.5">
                            <span>Start limit</span>
                            <HelpTip
                              label="Start limit"
                              text="How many emails this inbox sends on Day 1."
                            />
                          </span>
                          <div className="relative">
                            <Gauge
                              className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-[var(--color-text-secondary)]"
                              aria-hidden="true"
                            />
                            <input
                              type="number"
                              min={1}
                              className={`${inp} pl-7 py-1 text-xs`}
                              value={d.starting_daily_limit}
                              onChange={setDraft(s.id, "starting_daily_limit")}
                            />
                          </div>
                        </label>
                        <label className="block">
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase text-[var(--color-text-secondary)] mb-0.5">
                            <span>Boost %/day</span>
                            <HelpTip
                              label="Daily boost percentage"
                              text="How much the daily limit grows each day."
                            />
                          </span>
                          <div className="relative">
                            <Percent
                              className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-[var(--color-text-secondary)]"
                              aria-hidden="true"
                            />
                            <input
                              type="number"
                              min={0}
                              className={`${inp} pl-7 py-1 text-xs`}
                              value={d.daily_ramp_percentage}
                              onChange={setDraft(s.id, "daily_ramp_percentage")}
                            />
                          </div>
                        </label>
                        <label className="block">
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase text-[var(--color-text-secondary)] mb-0.5">
                            <span>Min wait (s)</span>
                            <HelpTip
                              label="Minimum wait seconds"
                              text="Shortest pause in seconds between sending two emails."
                            />
                          </span>
                          <div className="relative">
                            <Clock
                              className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-[var(--color-text-secondary)]"
                              aria-hidden="true"
                            />
                            <input
                              type="number"
                              min={0}
                              className={`${inp} pl-7 py-1 text-xs`}
                              value={d.min_delay_seconds}
                              onChange={setDraft(s.id, "min_delay_seconds")}
                            />
                          </div>
                        </label>
                        <label className="block">
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase text-[var(--color-text-secondary)] mb-0.5">
                            <span>Max wait (s)</span>
                            <HelpTip
                              label="Maximum wait seconds"
                              text="Longest pause in seconds between sending two emails."
                            />
                          </span>
                          <div className="relative">
                            <Clock
                              className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-[var(--color-text-secondary)]"
                              aria-hidden="true"
                            />
                            <input
                              type="number"
                              min={0}
                              className={`${inp} pl-7 py-1 text-xs`}
                              value={d.max_delay_seconds}
                              onChange={setDraft(s.id, "max_delay_seconds")}
                            />
                          </div>
                        </label>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums">
                      <div className="text-[var(--color-cyan)] font-medium">
                        {effectiveLimit} / {maxCap} emails today
                      </div>
                      <div className="mt-1 text-[11px] text-[var(--color-text-secondary)]">
                        {s.warmup_enabled
                          ? `Warming · Day ${day} · +${d.daily_ramp_percentage}%/day`
                          : `Idle · starts at ${d.starting_daily_limit}/day`}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[var(--color-text-secondary)]">
                      {s.status ?? (s.warmup_enabled ? "Warming" : "Ready")}
                    </td>
                    <td className="px-4 py-3 text-right space-y-2">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {s.warmup_enabled ? (
                          <>
                            <button
                              type="button"
                              onClick={() => saveWarmup(s, "save")}
                              disabled={updatingWarmup === s.id}
                              className="btn-gold px-2.5 py-1 text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                            >
                              {updatingWarmup === s.id ? (
                                <Spinner className="h-3 w-3" />
                              ) : (
                                <Save className="h-3 w-3" aria-hidden="true" />
                              )}
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => saveWarmup(s, "pause")}
                              disabled={updatingWarmup === s.id}
                              className="rounded-md border border-[var(--color-border-subtle)] px-2.5 py-1 text-xs text-[var(--color-gold)] hover:bg-[var(--color-bg-elevated)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                            >
                              <Pause className="h-3 w-3" aria-hidden="true" />
                              Pause Warm-up
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => saveWarmup(s, "start")}
                            disabled={updatingWarmup === s.id}
                            className="btn-gold px-3 py-1 text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                          >
                            {updatingWarmup === s.id ? (
                              <Spinner className="h-3 w-3" />
                            ) : (
                              <Play className="h-3 w-3" aria-hidden="true" />
                            )}
                            Start Warm-up
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => test(s.id)}
                          disabled={testing === s.id}
                          className="rounded-md border border-[var(--color-border-subtle)] px-3 py-1 text-xs hover:bg-[var(--color-bg-elevated)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                        >
                          {testing === s.id ? (
                            <Spinner className="h-3 w-3" />
                          ) : (
                            <FlaskConical className="h-3 w-3" aria-hidden="true" />
                          )}
                          Test
                        </button>
                      </div>
                      {r && (
                        <div
                          className={`text-xs rounded px-2 py-1 text-left ${
                            r.ok
                              ? "bg-[var(--color-success)]/15 text-[var(--color-success)]"
                              : "bg-[var(--color-error)]/15 text-[var(--color-error)]"
                          }`}
                        >
                          {r.ok
                            ? "Connection Successful"
                            : `Failed${r.error ? `: ${r.error}` : ""}`}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
              {!loading && senders.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-8 text-center text-[var(--color-text-secondary)]"
                  >
                    No email accounts added yet. Add your first inbox above!
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}

const inp =
  "w-full px-3 py-2 rounded-md bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] text-sm focus:outline-none focus:border-[var(--color-cyan)]";
const inpIcon =
  "w-full pl-8 pr-3 py-2 rounded-md bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] text-sm focus:outline-none focus:border-[var(--color-cyan)]";

function F({
  label,
  icon: Icon,
  helpText,
  children,
}: {
  label: string;
  icon?: LucideIcon;
  helpText?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <div className="flex items-center gap-1.5 text-xs uppercase tracking-wider text-[var(--color-text-secondary)] mb-1 font-mono">
        <span>{label}</span>
        {helpText && <HelpTip label={label} text={helpText} />}
      </div>
      {Icon ? (
        <div className="relative">
          <Icon
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-secondary)]"
            aria-hidden="true"
          />
          {children}
        </div>
      ) : (
        children
      )}
    </label>
  );
}
