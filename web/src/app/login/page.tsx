"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, HardHat, LayoutDashboard, Lock, Mail, ShieldCheck } from "lucide-react";
import { Logo, LogoMark } from "@/components/brand/logo";
import { Button } from "@/components/ui";
import { ThemeSwitch } from "@/components/theme-switch";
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
          <p className="mt-1 text-sm text-ink-2">{snapshot.meta.plant} · sample workspace</p>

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
            Preview sign-in. Secure accounts with passwords, roles and company single sign-on arrive with the backend
            release.
          </p>
        </div>
      </section>
    </div>
  );
}
