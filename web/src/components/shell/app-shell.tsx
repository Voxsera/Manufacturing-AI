"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BookOpen,
  Database,
  Factory,
  FileBarChart,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Radar,
  X,
} from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Badge, Segmented } from "@/components/ui";
import { ThemeSwitch } from "@/components/theme-switch";
import { dateLabel, snapshot, type ShiftFilter } from "@/lib/data";
import { DEMO_USERS, ROLE_LABEL, useSession, type Role } from "@/lib/session";
import { useLiveData } from "@/lib/live-data";
import { cn } from "@/lib/utils";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: Role[];
}

const NAV: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, roles: ["manager", "admin"] },
  { href: "/ask", label: "Ask Signal", icon: MessageSquare, roles: ["manager", "operator", "admin"] },
  { href: "/cells", label: "Cells", icon: Factory, roles: ["manager", "operator", "admin"] },
  { href: "/reports", label: "Reports", icon: FileBarChart, roles: ["manager", "operator", "admin"] },
  { href: "/early-warnings", label: "Early warnings", icon: Radar, roles: ["manager", "admin"] },
  { href: "/documents", label: "Documents", icon: BookOpen, roles: ["manager", "operator", "admin"] },
  { href: "/admin", label: "Admin", icon: Database, roles: ["admin"] },
];

export const ROLE_HOME: Record<Role, string> = {
  manager: "/dashboard",
  operator: "/ask",
  admin: "/dashboard",
};

const SHIFTS: { value: ShiftFilter; label: string }[] = [
  { value: "all", label: "All shifts" },
  { value: "1", label: "Shift 1" },
  { value: "2", label: "Shift 2" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { ready, role, email, name, shift, setShift, signOut } = useSession();
  const { source } = useLiveData();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  const items = role ? NAV.filter((n) => n.roles.includes(role)) : [];
  const allowed = role ? items.some((n) => pathname === n.href || pathname.startsWith(n.href + "/")) : false;

  useEffect(() => {
    if (!ready) return;
    if (!role) router.replace("/login");
    else if (!allowed) router.replace(ROLE_HOME[role]);
  }, [ready, role, allowed, router]);

  if (!ready || !role || !allowed) {
    return (
      <div className="grid min-h-screen place-items-center">
        <Logo size={32} animated />
      </div>
    );
  }

  // Signed in with Cognito: show the real person. Preview mode: the demo profile.
  const user = email ? { name: name ?? email, email, title: ROLE_LABEL[role] } : DEMO_USERS[role];
  const { week_start, week_end } = snapshot.meta;


  const sidebar = (
    <nav className="flex h-full flex-col gap-1 p-3" aria-label="Main">
      <div className="px-2 pb-4 pt-2">
        <Link href={ROLE_HOME[role]} aria-label="Signal home">
          <Logo size={28} />
        </Link>
      </div>
      {items.map((item) => {
        const active = pathname === item.href || pathname.startsWith(item.href + "/");
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              active ? "bg-signal-soft text-signal-strong" : "text-ink-2 hover:bg-surface-2 hover:text-ink",
            )}
            aria-current={active ? "page" : undefined}
            onClick={() => setMobileOpen(false)}
          >
            <Icon className="size-4 shrink-0" />
            {item.label}
          </Link>
        );
      })}

      <div className="mt-auto space-y-3 border-t border-line px-2 pt-4">
        <div className="text-xs">
          <p className="font-medium text-ink">{snapshot.meta.plant}</p>
          <p className="text-ink-3">
            {snapshot.meta.cells} cells · {snapshot.meta.robots} robots
          </p>
        </div>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 text-xs">
            <p className="truncate font-medium text-ink">{user.name}</p>
            <p className="truncate text-ink-3">{ROLE_LABEL[role]}</p>
          </div>
          <button
            onClick={() => {
              signOut();
              router.replace("/login");
            }}
            className="rounded-md p-1.5 text-ink-3 hover:bg-surface-2 hover:text-ink"
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </div>
    </nav>
  );

  return (
    <div className="flex min-h-screen">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 border-r border-line bg-surface lg:block">{sidebar}</aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button className="absolute inset-0 bg-black/40" aria-label="Close menu" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 border-r border-line bg-surface">{sidebar}</aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-surface/85 px-4 backdrop-blur sm:px-6">
          <button
            className="rounded-md p-1.5 text-ink-2 hover:bg-surface-2 lg:hidden"
            onClick={() => setMobileOpen((o) => !o)}
            aria-label="Open menu"
          >
            {mobileOpen ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
          <div className="hidden min-w-0 items-center gap-2 text-sm sm:flex">
            <span className="font-medium text-ink">{snapshot.meta.plant}</span>
            <span className="text-ink-3">·</span>
            <span className="truncate text-ink-2">
              Week {dateLabel(week_start).slice(4)} – {dateLabel(week_end).slice(4)} 2026
            </span>
            {source === "live" ? (
              <Badge tone="good" className="ml-1" title="Numbers come from the Signal backend">Live data</Badge>
            ) : (
              <Badge tone="warn" className="ml-1" title="The backend could not be reached, so the saved copy is shown">
                Saved copy · backend offline
              </Badge>
            )}
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Segmented value={shift} onChange={setShift} options={SHIFTS} size="sm" ariaLabel="Shift filter" />
            <ThemeSwitch />
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6">{children}</main>
      </div>
    </div>
  );
}
