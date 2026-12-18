"use client";

/**
 * Loads the plant data from the Signal backend when the website opens, and again
 * whenever someone signs in or out (the backend only gives data to signed-in people).
 *
 * The screens wait (showing the logo) until the backend answers, then render with live
 * data. If the backend cannot be reached, they render with the saved copy instead and
 * the header says so. reload() fetches again, for example after a new upload.
 */
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Logo } from "@/components/brand/logo";
import { apiFetch } from "@/lib/auth";
import { applyLiveSnapshot, applySavedSnapshot, type Snapshot } from "@/lib/data";
import { useSession } from "@/lib/session";

export type DataSource = "loading" | "live" | "saved";

interface LiveDataValue {
  source: DataSource;
  /** When the backend last loaded the plant data (ISO time), if live */
  loadedAt: string | null;
  reload: () => Promise<void>;
}

const LiveDataContext = createContext<LiveDataValue | null>(null);

class NotSignedIn extends Error {}

async function fetchJson<T>(url: string, ms: number): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await apiFetch(url, { signal: ctrl.signal });
    if (res.status === 401 || res.status === 403) throw new NotSignedIn(url);
    if (!res.ok) throw new Error(`${url} answered ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(t);
  }
}

export function DataProvider({ children }: { children: React.ReactNode }) {
  const { ready, role, email, signOut } = useSession();
  const [source, setSource] = useState<DataSource>("loading");
  const [loadedAt, setLoadedAt] = useState<string | null>(null);
  /** Changes on every load, so every screen re-renders with the new data */
  const [version, setVersion] = useState(0);

  const load = useCallback(async () => {
    setSource("loading"); // never show one person's screen with the previous data
    try {
      const [live, health] = await Promise.all([
        fetchJson<Snapshot>("/api/snapshot", 15000),
        fetchJson<{ loaded_at: string | null }>("/api/health", 15000),
      ]);
      applyLiveSnapshot(live);
      setLoadedAt(health.loaded_at);
      setSource("live");
    } catch (e) {
      // Not allowed (sign-in on, and nobody or no valid account signed in): back to the login page.
      if (e instanceof NotSignedIn && role) signOut();
      applySavedSnapshot();
      setLoadedAt(null);
      setSource("saved");
    }
    setVersion((v) => v + 1);
  }, [role, signOut]);

  useEffect(() => {
    // Runs in the browser when the website opens and when someone signs in or out.
    if (!ready) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, role, email]);

  useEffect(() => {
    // Showing the saved copy because the backend was not reachable (for example it was still starting):
    // keep checking every 10 seconds, and switch to live data (or to the sign-in page) once it answers.
    if (source !== "saved") return;
    const t = setInterval(() => {
      fetch("/api/health", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((h: { status?: string } | null) => {
          if (h?.status === "ok") void load();
        })
        .catch(() => {});
    }, 10_000);
    return () => clearInterval(t);
  }, [source, load]);

  if (source === "loading") {
    return (
      <div className="grid min-h-screen place-items-center">
        <Logo size={32} animated />
      </div>
    );
  }

  return (
    <LiveDataContext.Provider value={{ source, loadedAt, reload: load }}>
      <div key={version} className="contents">
        {children}
      </div>
    </LiveDataContext.Provider>
  );
}

export function useLiveData(): LiveDataValue {
  const v = useContext(LiveDataContext);
  if (!v) throw new Error("useLiveData must be used inside DataProvider");
  return v;
}
