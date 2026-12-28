import { auth } from './firebase';

export const GUEST_SESSION_STORAGE_KEY = 'sv_guest_session_token';

export function getStoredGuestToken(): string {
  try {
    return localStorage.getItem(GUEST_SESSION_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredGuestToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(GUEST_SESSION_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(GUEST_SESSION_STORAGE_KEY);
    }
  } catch {
    // ignore quota errors
  }
}

export async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const user = auth.currentUser;
  if (user) {
    try {
      const token = await user.getIdToken();
      headers['Authorization'] = `Bearer ${token}`;
      return headers;
    } catch {
      // Proceed to guest header fallback if Firebase token unavailable
    }
  }
  const guestToken = getStoredGuestToken();
  if (guestToken) {
    headers['X-Guest-Session'] = guestToken;
  }
  return headers;
}

function notifyCreditsChanged(url: string) {
  if (
    url.startsWith('/api/ai/') ||
    url.startsWith('/api/notebook/') ||
    url.startsWith('/api/studio/') ||
    url.startsWith('/api/documents/') ||
    url.startsWith('/api/admin/credits/') ||
    url.startsWith('/api/guest/')
  ) {
    window.dispatchEvent(new CustomEvent('sv:credits-updated'));
  }
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function apiPost<T>(url: string, body: Record<string, unknown>): Promise<T> {
  const headers = await getAuthHeaders();
  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  notifyCreditsChanged(url);
  if (!res.ok) {
    throw new ApiError(res.status, data?.error || `Request failed (${res.status}). Please try again.`, data?.code);
  }
  return data as T;
}

export async function apiPut<T>(url: string, body: Record<string, unknown>): Promise<T> {
  const headers = await getAuthHeaders();
  const res = await fetch(url, {
    method: 'PUT',
    headers,
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, data?.error || `Request failed (${res.status}). Please try again.`, data?.code);
  }
  return data as T;
}

export async function apiGet<T>(url: string): Promise<T> {
  const headers = await getAuthHeaders();
  const res = await fetch(url, { method: 'GET', headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, data?.error || `Request failed (${res.status}).`, data?.code);
  }
  return data as T;
}
