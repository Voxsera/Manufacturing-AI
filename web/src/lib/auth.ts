/**
 * Sign-in with Amazon Cognito (email + password).
 *
 * The browser talks to Cognito's public sign-in service directly; no AWS keys are
 * involved. Cognito returns signed tokens, kept in this browser, and the ID token is sent
 * with every request to the backend, which checks it (backend/signal_api/auth.py).
 *
 * The Cognito pool and app client come from the backend (GET /api/auth/config), so they
 * are set in one place: backend/.env. If sign-in is off there, the login page shows the
 * preview role picker instead.
 */
import { emit } from "@/lib/store";
import { safeStorage } from "@/lib/utils";

export type Role = "manager" | "operator" | "admin";

export interface AuthConfig {
  enabled: boolean;
  region: string | null;
  user_pool_id: string | null;
  client_id: string | null;
}

export interface SignedInUser {
  email: string;
  name: string;
  role: Role | null;
  exp: number;
}

interface Tokens {
  idToken: string;
  refreshToken: string;
}

const KEY = "signal.auth";
let config: AuthConfig | null = null;

export async function loadAuthConfig(): Promise<AuthConfig> {
  if (config) return config;
  try {
    const res = await fetch("/api/auth/config", { cache: "no-store" });
    if (!res.ok) throw new Error(String(res.status));
    config = (await res.json()) as AuthConfig;
  } catch {
    // Backend unreachable: nothing to sign in against, so the preview picker is shown.
    return { enabled: false, region: null, user_pool_id: null, client_id: null };
  }
  return config;
}

/* ---------- tokens kept in this browser ---------- */

function readTokens(): Tokens | null {
  try {
    const raw = safeStorage.get(KEY);
    return raw ? (JSON.parse(raw) as Tokens) : null;
  } catch {
    return null;
  }
}

function saveTokens(t: Tokens) {
  safeStorage.set(KEY, JSON.stringify(t));
  emit();
}

export function clearTokens() {
  safeStorage.remove(KEY);
  emit();
}

function decode(jwt: string): Record<string, unknown> {
  const part = jwt.split(".")[1] ?? "";
  const bin = atob(part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "="));
  const json = new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)));
  return JSON.parse(json) as Record<string, unknown>;
}

const ROLE_ORDER: Role[] = ["admin", "manager", "operator"];

/** Who is signed in, read from the stored ID token (display only; the backend re-checks it). */
export function currentUser(): SignedInUser | null {
  const t = readTokens();
  if (!t) return null;
  try {
    const c = decode(t.idToken);
    const groups = ((c["cognito:groups"] as string[] | undefined) ?? []).map((g) => g.toLowerCase());
    const email = String(c.email ?? "");
    return {
      email,
      name: String(c.name ?? email),
      role: ROLE_ORDER.find((r) => groups.includes(r)) ?? null,
      exp: Number(c.exp ?? 0),
    };
  } catch {
    return null;
  }
}

/* ---------- Cognito calls ---------- */

export class AuthError extends Error {}

const MESSAGES: Record<string, string> = {
  NotAuthorizedException: "Wrong email or password.",
  UserNotFoundException: "Wrong email or password.",
  UserNotConfirmedException: "This account is not confirmed yet. Ask a Signal admin.",
  PasswordResetRequiredException: "You need to set a new password. Use \"Forgot password?\".",
  InvalidPasswordException: "That password is too weak. Use at least 8 characters with upper and lower case letters, a number and a symbol.",
  CodeMismatchException: "That code is not right. Check the email and try again.",
  ExpiredCodeException: "That code has expired. Ask for a new one.",
  LimitExceededException: "Too many attempts. Wait a few minutes and try again.",
  TooManyRequestsException: "Too many attempts. Wait a few minutes and try again.",
  InvalidParameterException: "Please check what you typed.",
};

async function cognito<T>(action: string, body: Record<string, unknown>): Promise<T> {
  const cfg = await loadAuthConfig();
  if (!cfg.enabled || !cfg.region) throw new AuthError("Sign-in is not set up on the backend.");
  let res: Response;
  try {
    res = await fetch(`https://cognito-idp.${cfg.region}.amazonaws.com/`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-amz-json-1.1",
        "X-Amz-Target": `AWSCognitoIdentityProviderService.${action}`,
      },
      body: JSON.stringify({ ClientId: cfg.client_id, ...body }),
    });
  } catch {
    throw new AuthError("Could not reach the sign-in service. Check the internet connection.");
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const type = String(data.__type ?? "").split("#").pop() ?? "";
    throw new AuthError(MESSAGES[type] ?? String(data.message ?? "Sign-in failed. Please try again."));
  }
  return data as T;
}

interface AuthResponse {
  AuthenticationResult?: { IdToken: string; RefreshToken?: string };
  ChallengeName?: string;
  Session?: string;
}

export type SignInResult = { done: true } | { done: false; challenge: "NEW_PASSWORD"; session: string };

function finish(r: AuthResponse, refreshToken?: string): SignInResult {
  if (r.AuthenticationResult) {
    saveTokens({
      idToken: r.AuthenticationResult.IdToken,
      refreshToken: r.AuthenticationResult.RefreshToken ?? refreshToken ?? "",
    });
    return { done: true };
  }
  if (r.ChallengeName === "NEW_PASSWORD_REQUIRED" && r.Session) {
    return { done: false, challenge: "NEW_PASSWORD", session: r.Session };
  }
  throw new AuthError(`This account needs a sign-in step Signal does not support yet (${r.ChallengeName}).`);
}

export async function signInWithPassword(email: string, password: string): Promise<SignInResult> {
  const r = await cognito<AuthResponse>("InitiateAuth", {
    AuthFlow: "USER_PASSWORD_AUTH",
    AuthParameters: { USERNAME: email.trim(), PASSWORD: password },
  });
  return finish(r);
}

/** First sign-in with the temporary password from the invitation email: choose a real one. */
export async function setNewPassword(email: string, newPassword: string, session: string): Promise<SignInResult> {
  const r = await cognito<AuthResponse>("RespondToAuthChallenge", {
    ChallengeName: "NEW_PASSWORD_REQUIRED",
    Session: session,
    ChallengeResponses: { USERNAME: email.trim(), NEW_PASSWORD: newPassword },
  });
  return finish(r);
}

export async function sendResetCode(email: string): Promise<void> {
  await cognito("ForgotPassword", { Username: email.trim() });
}

export async function resetPassword(email: string, code: string, newPassword: string): Promise<void> {
  await cognito("ConfirmForgotPassword", { Username: email.trim(), ConfirmationCode: code.trim(), Password: newPassword });
}

/** A valid ID token for the backend, renewed quietly when it is about to expire (every hour). */
export async function getIdToken(): Promise<string | null> {
  const t = readTokens();
  if (!t) return null;
  const user = currentUser();
  if (user && user.exp * 1000 > Date.now() + 60_000) return t.idToken;
  if (!t.refreshToken) return null;
  try {
    const r = await cognito<AuthResponse>("InitiateAuth", {
      AuthFlow: "REFRESH_TOKEN_AUTH",
      AuthParameters: { REFRESH_TOKEN: t.refreshToken },
    });
    finish(r, t.refreshToken);
    return readTokens()?.idToken ?? null;
  } catch {
    clearTokens();
    return null;
  }
}

/** fetch() for the backend: adds the sign-in token. A 401 answer signs the person out. */
export async function apiFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const token = await getIdToken();
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(url, { cache: "no-store", ...init, headers });
  if (res.status === 401 && readTokens()) clearTokens();
  return res;
}
