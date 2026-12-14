"use client";

/**
 * Session: who is signed in, their role, the shift filter and the theme.
 *
 * With Cognito sign-in on, the role comes from the signed-in person's group (lib/auth.ts).
 * In preview mode (sign-in off on the backend), the role is picked on the login page.
 */
import { createContext, useCallback, useContext, useMemo, useSyncExternalStore } from "react";
import type { ShiftFilter } from "@/lib/data";
import { clearTokens, currentUser, type Role } from "@/lib/auth";
import { emit, subscribe } from "@/lib/store";
import { safeStorage } from "@/lib/utils";

export type { Role };

export const ROLE_LABEL: Record<Role, string> = {
  manager: "Manager",
  operator: "Operator",
  admin: "Admin",
};

export const DEMO_USERS: Record<Role, { name: string; email: string; title: string }> = {
  manager: { name: "Plant Manager", email: "manager@biw-works.demo", title: "Production & quality" },
  operator: { name: "Cell Operator", email: "operator@biw-works.demo", title: "Shop floor, C01–C10" },
  admin: { name: "Data Admin", email: "admin@biw-works.demo", title: "IT and data owner" },
};

const readRole = (): Role | null => {
  const u = currentUser();
  if (u) return u.role; // signed in with Cognito: the group decides
  const r = safeStorage.get("signal.role");
  return r === "manager" || r === "operator" || r === "admin" ? r : null;
};
const readShift = (): ShiftFilter => {
  const s = safeStorage.get("signal.shift");
  return s === "1" || s === "2" ? s : "all";
};
const readTheme = (): "light" | "dark" =>
  document.documentElement.classList.contains("dark") ? "dark" : "light";

interface SessionValue {
  /** False during server render and hydration, true once the browser state is readable */
  ready: boolean;
  role: Role | null;
  /** Signed-in person (Cognito), or null in preview mode */
  email: string | null;
  name: string | null;
  shift: ShiftFilter;
  theme: "light" | "dark";
  signIn: (role: Role) => void;
  signOut: () => void;
  setShift: (s: ShiftFilter) => void;
  toggleTheme: () => void;
  setTheme: (t: "light" | "dark") => void;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  const role = useSyncExternalStore(subscribe, readRole, () => null);
  const email = useSyncExternalStore(subscribe, () => currentUser()?.email ?? null, () => null);
  const name = useSyncExternalStore(subscribe, () => currentUser()?.name ?? null, () => null);
  const shift = useSyncExternalStore(subscribe, readShift, () => "all" as ShiftFilter);
  const theme = useSyncExternalStore(subscribe, readTheme, () => "dark" as const);

  const signIn = useCallback((r: Role) => {
    safeStorage.set("signal.role", r);
    emit();
  }, []);

  const signOut = useCallback(() => {
    safeStorage.remove("signal.role");
    clearTokens();
    emit();
  }, []);

  const setShift = useCallback((s: ShiftFilter) => {
    safeStorage.set("signal.shift", s);
    emit();
  }, []);

  const setTheme = useCallback((next: "light" | "dark") => {
    document.documentElement.classList.toggle("dark", next === "dark");
    safeStorage.set("signal.theme", next);
    emit();
  }, []);

  const toggleTheme = useCallback(() => setTheme(readTheme() === "dark" ? "light" : "dark"), [setTheme]);

  const value = useMemo(
    () => ({ ready, role, email, name, shift, theme, signIn, signOut, setShift, toggleTheme, setTheme }),
    [ready, role, email, name, shift, theme, signIn, signOut, setShift, toggleTheme, setTheme],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside SessionProvider");
  return ctx;
}
