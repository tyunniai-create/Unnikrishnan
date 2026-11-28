// In-memory auth token & workspace role store (never persisted in localStorage or sessionStorage)
let authTokenInMemory: string | null = null;
let workspaceRoleInMemory: string = 'SUPER_ADMIN';

export function setAuthToken(token: string | null) {
  authTokenInMemory = token;
}

export function getAuthToken(): string | null {
  return authTokenInMemory;
}

export function setWorkspaceRole(role: string) {
  workspaceRoleInMemory = role;
}

export function getWorkspaceRole(): string {
  return workspaceRoleInMemory;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    tokenOverride?: string;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'X-Workspace-Role': workspaceRoleInMemory,
  };
  const token = options.tokenOverride ?? authTokenInMemory;
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(path, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { error: text || 'Unexpected server response.' };
  }

  if (!res.ok) {
    const errMsg =
      (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : `Request failed with status ${res.status}`);
    throw new ApiError(errMsg, res.status);
  }

  return data as T;
}

export async function downloadProtectedFile(
  path: string,
  fallbackFilename: string
): Promise<{ filename: string; verificationHash: string | null }> {
  const headers: Record<string, string> = {
    'X-Workspace-Role': workspaceRoleInMemory,
  };
  if (authTokenInMemory) {
    headers['Authorization'] = `Bearer ${authTokenInMemory}`;
  }

  const res = await fetch(path, { method: 'GET', headers });
  if (!res.ok) {
    const errText = await res.text();
    let msg = `Download failed (${res.status})`;
    try {
      const parsed = JSON.parse(errText);
      if (parsed?.error) msg = parsed.error;
    } catch {
      // ignore parse error
    }
    throw new ApiError(msg, res.status);
  }

  const blob = await res.blob();
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="([^"]+)"/);
  const filename = match ? match[1] : fallbackFilename;
  const verificationHash = res.headers.get('X-Verification-Hash');

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  return { filename, verificationHash };
}

export function formatMoney(amount: number, currency = 'USD'): string {
  return `${currency} ${amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatInteger(value: number): string {
  return Math.round(value).toLocaleString('en-US');
}
