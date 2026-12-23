import { requestFailureReporter } from './requestDiagnostics';
import { appConfig, isSupabaseConfigured } from './config';
import { getSupabaseClient } from './supabase';

type QueryOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  token?: string;
  prefer?: string;
  headers?: Record<string, string>;
  keepalive?: boolean;
  refreshSessionOnUnauthorized?: boolean;
  ignoreDiagnostics?: (error: unknown) => boolean;
};

export class SupabaseHttpError extends Error {
  status: number;
  details?: string;
  code?: string;

  constructor(message: string, status: number, details?: string, code?: string) {
    super(message);
    this.name = 'SupabaseHttpError';
    this.status = status;
    this.details = details;
    this.code = code;
  }
}

const parseResponse = async (response: Response) => {
  const text = await response.text();
  if (!text) return null;
  try { return JSON.parse(text) as unknown; } catch { return text; }
};

const throwIfError = async (response: Response) => {
  if (response.ok) return;
  const payload = await parseResponse(response) as { message?: string; error?: string; error_description?: string; details?: string; code?: string } | string | null;
  const message = typeof payload === 'string'
    ? payload
    : payload?.message || payload?.error || payload?.error_description || `Erro HTTP ${response.status}`;
  const details = typeof payload === 'object' && payload ? (payload.details || payload.code) : undefined;
  throw new SupabaseHttpError(message, response.status, details, typeof payload === 'object' && payload ? payload.code : undefined);
};

const currentAccessToken = async (): Promise<string> => {
  if (!isSupabaseConfigured) return '';
  const { data, error } = await getSupabaseClient().auth.getSession();
  if (error) throw error;
  return data.session?.access_token ?? '';
};

let sessionRecovery: Promise<string> | undefined;
const recoverAccessToken = (rejectedToken: string): Promise<string> => {
  if (!sessionRecovery) {
    sessionRecovery = (async () => {
      const current = await currentAccessToken();
      if (!current || current !== rejectedToken) return current;
      const {data, error} = await getSupabaseClient().auth.refreshSession();
      if (error) throw error;
      return data.session?.access_token ?? '';
    })().finally(() => { sessionRecovery = undefined; });
  }
  return sessionRecovery;
};

export const restFetch = async <T>(path: string, options: QueryOptions = {}): Promise<T> => {
  const reportFailure = requestFailureReporter(path, options.method ?? 'GET', options.body);
  try {
    if (!isSupabaseConfigured) throw new Error('Supabase não configurado.');
    const token = options.token || await currentAccessToken();
    const request = (accessToken: string) => fetch(`${appConfig.supabaseUrl}/rest/v1/${path}`, {
      method: options.method ?? 'GET',
      headers: {
        apikey: appConfig.supabaseAnonKey,
        Authorization: `Bearer ${accessToken || appConfig.supabaseAnonKey}`,
        'Content-Type': 'application/json',
        ...(options.prefer ? { Prefer: options.prefer } : {}),
        ...options.headers,
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      keepalive: options.keepalive ?? false,
    });
    let response = await request(token);
    // Opt-in for reads only: never replay writes or replace an explicit caller token.
    if (response.status === 401 && token && options.token === undefined &&
        options.refreshSessionOnUnauthorized && (!options.method || options.method === 'GET')) {
      let recovered = '';
      try { recovered = await recoverAccessToken(token); } catch { /* retain the original HTTP error */ }
      if (recovered) response = await request(recovered);
    }
    await throwIfError(response);
    return await parseResponse(response) as T;
  } catch (error) { if (!options.ignoreDiagnostics?.(error)) reportFailure(error); throw error; }
};

export const storageUpload = async (bucket: string, path: string, file: File): Promise<{ url: string; path: string }> => {
  const supabase = getSupabaseClient();
  const { error } = await supabase.storage.from(bucket).upload(path, file, {
    upsert: true,
    cacheControl: '604800',
    contentType: file.type || 'application/octet-stream',
  });
  if (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/row-level security|rls|permission denied|not authorized/i.test(message)) {
      throw new Error(`O upload foi bloqueado pela política de segurança do Storage (bucket ${bucket}). Verifique se a sessão está autenticada como administrador ativo da loja e se as políticas INSERT, SELECT e UPDATE do bucket foram aplicadas. Detalhe: ${message}`);
    }
    throw error;
  }
  const { data } = supabase.storage.from(bucket).getPublicUrl(path);
  return { url: data.publicUrl, path };
};

export const storageDelete = async (bucket: string, paths: string[]) => {
  if (!paths.length) return;
  const { error } = await getSupabaseClient().storage.from(bucket).remove(paths);
  if (error) throw error;
};

export const requestPasswordRecovery = async (email: string, redirectTo: string, captchaToken: string): Promise<void> => {
  if (!captchaToken.trim()) throw new Error('Conclua a verificação de segurança.');
  const { error } = await getSupabaseClient().auth.resetPasswordForEmail(email, { redirectTo, captchaToken });
  if (error) throw error;
};

export const recoveryTokenFromLocation = (): string => {
  if (typeof window === 'undefined') return '';
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const query = new URLSearchParams(window.location.search);
  return hash.get('access_token') || query.get('code') || query.get('token_hash') || 'supabase-managed-recovery';
};

export const updatePasswordWithRecoveryToken = async (_recoveryMarker: string, password: string): Promise<void> => {
  const supabase = getSupabaseClient();
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  if (!sessionData.session) throw new Error('Link de recuperação inválido ou expirado. Solicite um novo link.');
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
};

export const updateAuthenticatedPassword = async (currentPassword: string, newPassword: string, captchaToken: string): Promise<void> => {
  const supabase = getSupabaseClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError) throw userError;
  const email = userData.user?.email;
  if (!email) throw new Error('E-mail da sessão não disponível.');

  const { error: verifyError } = await supabase.auth.signInWithPassword({ email, password: currentPassword, options: { captchaToken } });
  if (verifyError) {
    if (verifyError.code === 'invalid_credentials') throw new Error('Senha atual incorreta.');
    if (verifyError.code === 'captcha_failed') throw new Error('A verificação de segurança não foi aceita. Tente novamente.');
    if (verifyError.status === 429) throw new Error('Muitas tentativas. Aguarde antes de tentar novamente.');
    throw new Error('Não foi possível verificar sua senha. Tente novamente.');
  }
  const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
  if (updateError) throw updateError;
};

export const invokePublicFunction = async <T>(name: string, body: unknown): Promise<T> => {
  if (!isSupabaseConfigured) throw new Error('Supabase não configurado.');
  const response = await fetch(`${appConfig.supabaseUrl}/functions/v1/${name}`, {
    method: 'POST',
    headers: {
      apikey: appConfig.supabaseAnonKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (response.status === 404) {
    throw new SupabaseHttpError(`A Edge Function "${name}" não está publicada neste projeto Supabase.`, 404, 'EDGE_FUNCTION_NOT_DEPLOYED');
  }
  await throwIfError(response);
  return await parseResponse(response) as T;
};

export const invokeFunction = async <T>(name: string, body: unknown): Promise<T> => {
  if (!isSupabaseConfigured) throw new Error('Supabase não configurado.');
  const token = await currentAccessToken();
  if (!token) throw new Error('Sessão expirada. Entre novamente.');
  const response = await fetch(`${appConfig.supabaseUrl}/functions/v1/${name}`, {
    method: 'POST',
    headers: {
      apikey: appConfig.supabaseAnonKey,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (response.status === 404) {
    throw new SupabaseHttpError(`A Edge Function "${name}" não está publicada neste projeto Supabase.`, 404, 'EDGE_FUNCTION_NOT_DEPLOYED');
  }
  await throwIfError(response);
  return await parseResponse(response) as T;
};

export type EdgeFunctionHealth = {
  ok: boolean;
  function: string;
  version: string;
  configured: boolean;
  turnstileConfigured?: boolean;
  turnstileRequired?: boolean;
  originAllowed?: boolean;
  originsConfigured?: boolean;
  aiConfigured?: boolean;
};

export const edgeFunctionHealth = async (name: string): Promise<EdgeFunctionHealth> => {
  if (!isSupabaseConfigured) throw new Error('Supabase não configurado.');
  const token = await currentAccessToken();
  if (!token) throw new Error('Sessão expirada. Entre novamente.');
  const response = await fetch(`${appConfig.supabaseUrl}/functions/v1/${name}`, {
    method: 'GET',
    headers: { apikey: appConfig.supabaseAnonKey, Authorization: `Bearer ${token}` },
  });
  if (response.status === 404) throw new SupabaseHttpError(`A Edge Function "${name}" não está publicada neste projeto Supabase.`, 404, 'EDGE_FUNCTION_NOT_DEPLOYED');
  await throwIfError(response);
  return await parseResponse(response) as EdgeFunctionHealth;
};
