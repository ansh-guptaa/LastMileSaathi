import { firebaseInitialization } from "../firebase/firebaseApp";

export const localApiBaseUrl = (import.meta.env.VITE_API_URL?.trim() || "http://127.0.0.1:8788").replace(/\/$/, "");

export class LocalApiError extends Error {
  constructor(readonly status: number, message: string) { super(message); this.name = "LocalApiError"; }
}

export type LocalApiRequestInit = RequestInit & { readonly timeoutMs?: number };

export async function localApi<T>(path: string, init: LocalApiRequestInit = {}): Promise<T> {
  const initialization = firebaseInitialization();
  if (initialization.kind !== "ready") throw new LocalApiError(503, "Firebase login is not configured.");
  const user = initialization.services.auth.currentUser;
  if (!user) throw new LocalApiError(401, "Sign in before using the local backend.");
  const { timeoutMs = 12_000, ...requestInit } = init;
  const controller = new AbortController();
  const abortFromCaller = () => controller.abort(requestInit.signal?.reason);
  requestInit.signal?.addEventListener("abort", abortFromCaller, { once: true });
  const timeout = window.setTimeout(() => controller.abort("timeout"), timeoutMs);
  try {
    const token = await user.getIdToken();
    if (controller.signal.aborted) throw new DOMException("Request timed out", "AbortError");
    const response = await fetch(`${localApiBaseUrl}/v1${path}`, {
      ...requestInit,
      signal: controller.signal,
      headers: { Authorization: `Bearer ${token}`, ...(requestInit.body ? { "Content-Type": "application/json" } : {}), ...requestInit.headers },
    });
    const body = await response.json().catch(() => ({})) as { error?: string } & T;
    if (!response.ok) throw new LocalApiError(response.status, body.error ?? "The local backend could not complete this request.");
    return body;
  } catch (reason) {
    if (reason instanceof LocalApiError) throw reason;
    if (controller.signal.aborted && !requestInit.signal?.aborted) {
      throw new LocalApiError(504, "The local operations API did not respond in time. Check that npm run dev and PostgreSQL are running.");
    }
    throw new LocalApiError(503, reason instanceof Error && reason.message !== "Failed to fetch" ? reason.message : "The local operations API is unavailable. Check that npm run dev is still running.");
  } finally {
    window.clearTimeout(timeout);
    requestInit.signal?.removeEventListener("abort", abortFromCaller);
  }
}
