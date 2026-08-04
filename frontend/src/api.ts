import { storage } from "@/src/utils/storage";

const BASE = process.env.EXPO_PUBLIC_BACKEND_URL;
const TOKEN_KEY = "grief_auth_token";

export const mediaUrl = (relative: string | null | undefined) =>
  relative ? `${BASE}${relative}` : null;

export async function getToken() {
  return storage.secureGet<string>(TOKEN_KEY, "");
}
export async function setToken(t: string) {
  return storage.secureSet(TOKEN_KEY, t);
}
export async function clearToken() {
  return storage.secureRemove(TOKEN_KEY);
}

async function request(path: string, init: RequestInit = {}, auth = true) {
  const headers = new Headers(init.headers);
  if (!(init.body instanceof FormData)) headers.set("Content-Type", "application/json");
  if (auth) {
    const token = await getToken();
    if (token) headers.set("Authorization", `Bearer ${token}`);
  }
  const res = await fetch(`${BASE}/api${path}`, { ...init, headers });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.detail || body.message || `HTTP ${res.status}`);
  return body;
}

export const api = {
  signup: (email: string, password: string) =>
    request("/auth/signup", { method: "POST", body: JSON.stringify({ email, password }) }, false),
  signin: (email: string, password: string) =>
    request("/auth/signin", { method: "POST", body: JSON.stringify({ email, password }) }, false),
  me: () => request("/me"),
  appConfig: () => request("/app-config"),
  voices: () => request("/voices"),
  voicePreview: (voice_id: string, language: string) =>
    request(`/voices/${voice_id}/preview?language=${encodeURIComponent(language)}`),
  createConversation: (language: string, voice_id: string) =>
    request("/conversations", { method: "POST", body: JSON.stringify({ language, voice_id }) }),
  listConversations: () => request("/conversations"),
  getConversation: (id: string) => request(`/conversations/${id}`),
  deleteConversation: (id: string) => request(`/conversations/${id}`, { method: "DELETE" }),
  sendText: (id: string, user_text: string) =>
    request(`/conversations/${id}/message-text`, { method: "POST", body: JSON.stringify({ user_text }) }),
  sendAudio: (id: string, form: FormData) =>
    request(`/conversations/${id}/message-audio`, { method: "POST", body: form }),
  retryVoice: (mid: string) => request(`/messages/${mid}/retry-voice`, { method: "POST" }),
  bookmark: (mid: string) => request(`/messages/${mid}/bookmark`, { method: "POST" }),
  listBookmarks: () => request("/bookmarks"),
  saveConsent: (policy_version: string, accepted: boolean) =>
    request("/consents", { method: "POST", body: JSON.stringify({ policy_version, accepted }) }),
  currentConsent: () => request("/consents/current"),
  metricsSummary: () => request("/internal/metrics-summary"),
  providerCalls: () => request("/internal/provider-calls"),
  deleteAllData: () => request("/me/data", { method: "DELETE" }),
};
