import * as SecureStore from 'expo-secure-store';
import { createSingleFlight } from './supabaseHelpers';

const refreshFlight = createSingleFlight<SupabaseSession>();

const authBaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL
  ? `${process.env.EXPO_PUBLIC_SUPABASE_URL}/auth/v1`
  : null;
const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';
const SESSION_KEY = 'civicpulse_supabase_auth_session';
const EXPIRY_BUFFER_SECONDS = 30;

export interface SupabaseAuthUser {
  id: string;
  email?: string;
  created_at?: string;
  user_metadata?: Record<string, unknown>;
}

interface SupabaseSession {
  access_token: string;
  refresh_token: string;
  expires_in?: number;
  expires_at?: number;
  user: SupabaseAuthUser;
}

export interface SupabaseAccount {
  id: string;
  email: string;
  createdAt: string | null;
  displayName: string | null;
  phoneNumber: string | null;
}

function toAccount(user: SupabaseAuthUser): SupabaseAccount {
  const displayName = user.user_metadata?.display_name;
  const phoneNumber = user.user_metadata?.phone_number;
  return {
    id: user.id,
    email: user.email ?? '',
    createdAt: user.created_at ?? null,
    displayName: typeof displayName === 'string' && displayName.trim() ? displayName.trim() : null,
    phoneNumber: typeof phoneNumber === 'string' && phoneNumber.trim() ? phoneNumber.trim() : null,
  };
}

function assertConfigured(): string {
  if (!authBaseUrl || !publishableKey) {
    throw new Error('Layanan akun sedang tidak tersedia. Silakan coba lagi nanti.');
  }
  return authBaseUrl;
}

async function request<T>(
  path: string,
  body?: Record<string, unknown>,
  accessToken?: string,
  method?: 'GET' | 'POST' | 'PUT',
): Promise<T> {
  const baseUrl = assertConfigured();
  const resolvedMethod = method ?? (body ? 'POST' : 'GET');
  const response = await fetch(`${baseUrl}${path}`, {
    method: resolvedMethod,
    headers: {
      apikey: publishableKey,
      Authorization: `Bearer ${accessToken ?? publishableKey}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const record = payload && typeof payload === 'object' ? payload as Record<string, unknown> : {};
    const message = record.msg ?? record.message ?? record.error_description ?? record.error;
    throw new Error(typeof message === 'string' ? message : `Permintaan akun gagal (${response.status}).`);
  }
  return payload as T;
}

async function saveSession(session: SupabaseSession): Promise<SupabaseAccount> {
  const expiresAt = session.expires_at ?? Math.floor(Date.now() / 1000) + (session.expires_in ?? 3600);
  const stored = { ...session, expires_at: expiresAt };
  await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(stored));
  return toAccount(session.user);
}

async function readStoredSession(): Promise<SupabaseSession | null> {
  const serialized = await SecureStore.getItemAsync(SESSION_KEY);
  if (!serialized) return null;
  try {
    return JSON.parse(serialized) as SupabaseSession;
  } catch {
    await SecureStore.deleteItemAsync(SESSION_KEY);
    return null;
  }
}

export async function getValidSupabaseAccessToken(): Promise<string | null> {
  const session = await readStoredSession();
  if (!session) return null;
  const expiresAt = session.expires_at ?? 0;
  const validSession = expiresAt <= Math.floor(Date.now() / 1000) + EXPIRY_BUFFER_SECONDS
    ? await refreshSession(session)
    : session;
  return validSession.access_token;
}

async function refreshSession(session: SupabaseSession): Promise<SupabaseSession> {
  return refreshFlight.run(async () => {
    const refreshed = await request<SupabaseSession>('/token?grant_type=refresh_token', {
      refresh_token: session.refresh_token,
    });
    await saveSession(refreshed);
    return refreshed;
  });
}

export async function getSupabaseAccount(): Promise<SupabaseAccount | null> {
  const session = await readStoredSession();
  if (!session) return null;
  const expiresAt = session.expires_at ?? 0;
  const tokenSession = expiresAt <= Math.floor(Date.now() / 1000) + EXPIRY_BUFFER_SECONDS
    ? await refreshSession(session)
    : session;
  const user = await request<SupabaseAuthUser>('/user', undefined, tokenSession.access_token);
  return toAccount(user);
}

export async function signInWithEmail(email: string, password: string): Promise<SupabaseAccount> {
  const session = await request<SupabaseSession>('/token?grant_type=password', { email, password });
  return saveSession(session);
}

export async function signUpWithEmail(
  email: string,
  password: string,
  displayName?: string,
): Promise<{ account: SupabaseAccount | null; confirmationRequired: boolean }> {
  const trimmedName = displayName?.trim();
  const result = await request<SupabaseSession & { user?: SupabaseAuthUser }>('/signup', {
    email,
    password,
    ...(trimmedName ? { data: { display_name: trimmedName } } : {}),
  });
  if (!result.access_token || !result.refresh_token) {
    return { account: null, confirmationRequired: true };
  }
  return { account: await saveSession(result), confirmationRequired: false };
}

export async function updateSupabaseProfile(updates: {
  displayName: string;
  phoneNumber: string;
}): Promise<SupabaseAccount> {
  const session = await readStoredSession();
  if (!session) throw new Error('Sesi akun berakhir. Silakan masuk kembali.');
  const accessToken = await getValidSupabaseAccessToken();
  if (!accessToken) throw new Error('Sesi akun berakhir. Silakan masuk kembali.');

  const updatedUser = await request<SupabaseAuthUser>(
    '/user',
    {
      data: {
        display_name: updates.displayName.trim(),
        phone_number: updates.phoneNumber.trim(),
      },
    },
    accessToken,
    'PUT',
  );
  const nextSession = { ...session, access_token: accessToken, user: updatedUser };
  await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(nextSession));
  return toAccount(updatedUser);
}

export async function signOutFromSupabase(): Promise<void> {
  const session = await readStoredSession();
  try {
    if (session) await request('/logout', {}, session.access_token);
  } finally {
    await SecureStore.deleteItemAsync(SESSION_KEY);
  }
}
