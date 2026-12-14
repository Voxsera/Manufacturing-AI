"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, HardHat, KeyRound, LayoutDashboard, Lock, Mail, ShieldCheck } from "lucide-react";
import { Logo, LogoMark } from "@/components/brand/logo";
import { Button } from "@/components/ui";
import { ThemeSwitch } from "@/components/theme-switch";
import {
  AuthError,
  clearTokens,
  currentUser,
  loadAuthConfig,
  resetPassword,
  sendResetCode,
  setNewPassword,
  signInWithPassword,
} from "@/lib/auth";
import { num, pct, snapshot } from "@/lib/data";
import { DEMO_USERS, useSession, type Role } from "@/lib/session";
import { ROLE_HOME } from "@/components/shell/app-shell";
import { cn } from "@/lib/utils";

const ROLES: { role: Role; icon: React.ComponentType<{ className?: string }>; blurb: string }[] = [
  { role: "manager", icon: LayoutDashboard, blurb: "KPIs, cells and early warnings" },
  { role: "operator", icon: HardHat, blurb: "Ask about alarms, stops and SOPs" },
  { role: "admin", icon: ShieldCheck, blurb: "Data vault, checks and users" },
];

export default function LoginPage() {
  const { ready, role, signIn } = useSession();
  const router = useRouter();
  const [selected, setSelected] = useState<Role>("manager");
  const [email, setEmail] = useState(DEMO_USERS.manager.email);
  /** cognito = real sign-in (set in backend/.env); preview = role picker */
  const [mode, setMode] = useState<"checking" | "preview" | "cognito">("checking");

  useEffect(() => {
    let live = true;
    void loadAuthConfig().then((c) => live && setMode(c.enabled ? "cognito" : "preview"));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (ready && role) router.replace(ROLE_HOME[role]);
  }, [ready, role, router]);

  const enter = (r: Role) => {
    signIn(r);
    router.replace(ROLE_HOME[r]);
  };

  const k = snapshot.plant.all;

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      {/* Brand panel */}
      <section className="relative hidden overflow-hidden border-r border-white/5 bg-black p-12 text-white lg:flex lg:flex-col">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              "linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)",
            backgroundSize: "48px 48px",
          }}
          aria-hidden
        />
        <div className="relative flex items-center gap-3">
          <LogoMark size={40} />
          <span className="text-2xl font-semibold tracking-[-0.03em]">signal</span>
        </div>

        <div className="relative mt-auto max-w-lg">
          <svg viewBox="0 0 520 120" className="mb-10 w-full" aria-hidden>
            <path
              d="M0 70 H150 L175 68 L190 72 L210 69 H250 L272 18 L300 104 L318 70 H470"
              fill="none"
              stroke="#ffffff"
              strokeOpacity="0.85"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="signal-draw-long"
            />
            <circle cx="492" cy="70" r="8" fill="#ffffff" />
            <circle cx="492" cy="70" r="18" fill="#ffffff" fillOpacity="0.15" />
          </svg>
          <h1 className="text-4xl font-semibold leading-[1.1] tracking-[-0.03em]">
            Plant intelligence,
            <br />
            in plain words.
          </h1>
          <p className="mt-4 text-base text-white/70">
            Ask what happened on the line and get the exact answer from your own records, with every source shown.
          </p>
          <dl className="mt-10 grid grid-cols-3 gap-6 border-t border-white/10 pt-6 text-sm">
            <div>
              <dt className="text-white/50">Records</dt>
              <dd className="num mt-1 text-xl font-semibold">{num(snapshot.meta.records)}</dd>
            </div>
            <div>
              <dt className="text-white/50">Robots</dt>
              <dd className="num mt-1 text-xl font-semibold">{snapshot.meta.robots}</dd>
            </div>
            <div>
              <dt className="text-white/50">Week OEE</dt>
              <dd className="num mt-1 text-xl font-semibold">{pct(k.oee)}</dd>
            </div>
          </dl>
        </div>
      </section>

      {/* Sign-in */}
      <section className="relative flex items-center justify-center p-6 sm:p-12">
        <ThemeSwitch className="absolute right-6 top-6" />
        <div className="w-full max-w-sm">
          <div className="mb-10 lg:hidden">
            <Logo size={32} />
          </div>
          <h2 className="text-2xl font-semibold tracking-tight">Sign in</h2>
          <p className="mt-1 text-sm text-ink-2">
            {snapshot.meta.plant}
            {mode === "preview" && " · preview workspace"}
          </p>

          {mode === "checking" && <div className="mt-8 h-40" aria-busy="true" />}
          {mode === "cognito" && <CognitoSignIn />}
          {mode === "preview" && (
          <>
          <form
            className="mt-8 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              enter(selected);
            }}
          >
            <label className="block">
              <span className="text-xs font-medium text-ink-2">Work email</span>
              <div className="mt-1.5 flex h-10 items-center gap-2 rounded-lg border border-line-strong bg-surface px-3 focus-within:border-signal focus-within:ring-2 focus-within:ring-signal/20">
                <Mail className="size-4 text-ink-3" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-transparent text-sm outline-none"
                  autoComplete="email"
                />
              </div>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-ink-2">Password</span>
              <div className="mt-1.5 flex h-10 items-center gap-2 rounded-lg border border-line-strong bg-surface px-3 focus-within:border-signal focus-within:ring-2 focus-within:ring-signal/20">
                <Lock className="size-4 text-ink-3" />
                <input
                  type="password"
                  defaultValue="preview"
                  className="w-full bg-transparent text-sm outline-none"
                  autoComplete="current-password"
                />
              </div>
            </label>

            <fieldset>
              <legend className="text-xs font-medium text-ink-2">Preview as</legend>
              <div className="mt-1.5 grid gap-2">
                {ROLES.map(({ role: r, icon: Icon, blurb }) => (
                  <button
                    type="button"
                    key={r}
                    onClick={() => {
                      setSelected(r);
                      setEmail(DEMO_USERS[r].email);
                    }}
                    className={cn(
                      "flex items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors",
                      selected === r
                        ? "border-signal bg-signal-soft"
                        : "border-line bg-surface hover:border-line-strong",
                    )}
                    aria-pressed={selected === r}
                  >
                    <Icon className={cn("size-4", selected === r ? "text-signal" : "text-ink-3")} />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-ink">{DEMO_USERS[r].name}</span>
                      <span className="block text-xs text-ink-3">{blurb}</span>
                    </span>
                  </button>
                ))}
              </div>
            </fieldset>

            <Button type="submit" size="lg" className="w-full">
              Continue <ArrowRight className="size-4" />
            </Button>
          </form>

          <p className="mt-6 text-xs leading-relaxed text-ink-3">
            Preview sign-in: passwords are switched off on this backend. Set COGNITO_USER_POOL_ID and
            COGNITO_CLIENT_ID in backend/.env to require real accounts.
          </p>
          </>
          )}
        </div>
      </section>
    </div>
  );
}

/* ---------- Real sign-in (Amazon Cognito) ---------- */

type Step = "signin" | "new-password" | "forgot" | "reset";

function Field({
  label,
  icon: Icon,
  ...input
}: { label: string; icon: React.ComponentType<{ className?: string }> } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block">
      <span className="text-xs font-medium text-ink-2">{label}</span>
      <div className="mt-1.5 flex h-10 items-center gap-2 rounded-lg border border-line-strong bg-surface px-3 focus-within:border-signal focus-within:ring-2 focus-within:ring-signal/20">
        <Icon className="size-4 text-ink-3" />
        <input {...input} className="w-full bg-transparent text-sm outline-none" />
      </div>
    </label>
  );
}

function CognitoSignIn() {
  const [step, setStep] = useState<Step>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPw] = useState("");
  const [code, setCode] = useState("");
  const [session, setSession] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof AuthError ? e.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  /** Signed in: make sure the account has a role. The login page then moves on by itself. */
  const afterSignIn = () => {
    if (!currentUser()?.role) {
      clearTokens();
      throw new AuthError("Your account has no role yet. Ask a Signal admin to add you to a group.");
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (step === "signin")
      void run(async () => {
        const r = await signInWithPassword(email, password);
        if (r.done) afterSignIn();
        else {
          setSession(r.session);
          setStep("new-password");
          setInfo("Welcome! This is your first sign-in, so please choose your own password.");
        }
      });
    else if (step === "new-password")
      void run(async () => {
        const r = await setNewPassword(email, newPassword, session);
        if (r.done) afterSignIn();
      });
    else if (step === "forgot")
      void run(async () => {
        await sendResetCode(email);
        setStep("reset");
        setInfo("If that email has an account, a 6-digit code is on its way. Check your inbox.");
      });
    else
      void run(async () => {
        await resetPassword(email, code, newPassword);
        setStep("signin");
        setPassword("");
        setInfo("Password changed. Sign in with your new password.");
      });
  };

  return (
    <form className="mt-8 space-y-4" onSubmit={submit}>
      <Field
        label="Work email"
        icon={Mail}
        type="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        autoComplete="username"
        required
        disabled={step === "new-password" || step === "reset"}
      />
      {step === "signin" && (
        <Field
          label="Password"
          icon={Lock}
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          required
        />
      )}
      {step === "reset" && (
        <Field
          label="Code from the email"
          icon={KeyRound}
          inputMode="numeric"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoComplete="one-time-code"
          required
        />
      )}
      {(step === "new-password" || step === "reset") && (
        <Field
          label="New password"
          icon={Lock}
          type="password"
          value={newPassword}
          onChange={(e) => setNewPw(e.target.value)}
          autoComplete="new-password"
          minLength={8}
          required
        />
      )}

      {info && <p className="rounded-lg bg-signal-soft px-3 py-2 text-xs text-signal-strong">{info}</p>}
      {error && (
        <p role="alert" className="rounded-lg bg-bad-soft px-3 py-2 text-xs text-bad">
          {error}
        </p>
      )}

      <Button type="submit" size="lg" className="w-full" disabled={busy}>
        {busy
          ? "Please wait…"
          : step === "signin"
            ? "Sign in"
            : step === "forgot"
              ? "Send reset code"
              : step === "reset"
                ? "Change password"
                : "Save password and sign in"}
        {!busy && <ArrowRight className="size-4" />}
      </Button>

      <div className="flex justify-between text-xs">
        {step === "signin" ? (
          <button type="button" className="text-ink-2 hover:text-ink" onClick={() => (setStep("forgot"), setError(null), setInfo(null))}>
            Forgot password?
          </button>
        ) : (
          <button
            type="button"
            className="text-ink-2 hover:text-ink"
            onClick={() => (setStep("signin"), setError(null), setInfo(null))}
          >
            Back to sign in
          </button>
        )}
      </div>

      <p className="pt-2 text-xs leading-relaxed text-ink-3">
        Accounts are created by your Signal admin. Your role (Admin, Manager or Operator) decides what you can see.
      </p>
    </form>
  );
}
