export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const base = import.meta.env.VITE_API_URL || '';

export function getToken(): string | null {
  return localStorage.getItem('bridgedesk_token');
}

export function setToken(token: string): void {
  localStorage.setItem('bridgedesk_token', token);
}

export function clearToken(): void {
  localStorage.removeItem('bridgedesk_token');
}

function errorMessage(data: unknown): string {
  if (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string') return data.error;
  return 'Request failed.';
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const token = getToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(`${base}/api${path}`, { ...options, headers });
  } catch {
    throw new ApiError(0, 'Can’t reach the Bridgedesk API. Start the API server and try again.');
  }

  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text) as unknown;
    } catch {
      data = null;
    }
  }

  if (response.status === 401 && !path.startsWith('/auth/login') && !path.startsWith('/auth/register')) {
    clearToken();
    window.dispatchEvent(new Event('bridgedesk:unauthorized'));
  }
  if (!response.ok) throw new ApiError(response.status, errorMessage(data));
  return data as T;
}
