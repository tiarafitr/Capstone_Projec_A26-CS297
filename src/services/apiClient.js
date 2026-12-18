import env from '../config/env.js';

export class ApiError extends Error {
  constructor(status, message, data = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
    this.code = data?.error?.code ?? data?.code ?? null;
    this.details = data?.error?.details ?? data?.details ?? null;
  }
}

export class NetworkError extends Error {
  constructor(message, cause = null) {
    super(message);
    this.name = 'NetworkError';
    this.cause = cause;
  }
}

export class ResponseParseError extends Error {
  constructor(message, cause = null) {
    super(message);
    this.name = 'ResponseParseError';
    this.cause = cause;
  }
}

function buildUrl(baseUrl, endpoint) {
  const normalizedBase = baseUrl.replace(/\/$/, '');
  const normalizedEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  return `${normalizedBase}${normalizedEndpoint}`;
}

function getStoredToken() {
  const storedSession = sessionStorage.getItem('wbj_session');
  if (!storedSession) return null;

  try {
    const session = JSON.parse(storedSession);
    return typeof session.token === 'string' ? session.token : null;
  } catch {
    sessionStorage.removeItem('wbj_session');
    return null;
  }
}

async function parseBody(response, isSuccess) {
  const text = await response.text();

  if (text.trim() === '') return null;

  try {
    return JSON.parse(text);
  } catch (parseError) {
    if (isSuccess) {
      throw new ResponseParseError(
        'Respons dari server tidak dapat dibaca. Coba lagi atau hubungi administrator.',
        parseError,
      );
    }
    return text;
  }
}

async function request(endpoint, options = {}) {
  const url = buildUrl(env.apiBaseUrl, endpoint);

  // Destructure headers dulu agar spread `restOptions` tidak menimpa penggabungan header.
  const { headers: callerHeaders = {}, ...restOptions } = options;
  const token = getStoredToken();

  const fetchOptions = {
    method: 'GET',
    ...restOptions,
    headers: {
      Accept: 'application/json',
      ...(typeof FormData !== 'undefined' && restOptions.body instanceof FormData
        ? {}
        : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...callerHeaders,
    },
  };

  let response;

  try {
    response = await fetch(url, fetchOptions);
  } catch (networkError) {
    throw new NetworkError(
      'Tidak dapat terhubung ke server. Periksa koneksi internet Anda.',
      networkError,
    );
  }

  const data = await parseBody(response, response.ok);

  if (!response.ok) {
    const message =
      (data && typeof data === 'object' && (data.error?.message || data.message)) ||
      `Permintaan gagal dengan status ${response.status}.`;

    const error = new ApiError(response.status, message, data);
    const expiredSessionCodes = new Set([
      'UNAUTHENTICATED',
      'INVALID_TOKEN',
      'TOKEN_EXPIRED',
      'ACCOUNT_INACTIVE',
    ]);

    if (
      response.status === 401 &&
      endpoint !== '/auth/login' &&
      expiredSessionCodes.has(error.code) &&
      typeof window !== 'undefined'
    ) {
      window.dispatchEvent(new CustomEvent('wbj:session-expired'));
    }

    throw error;
  }

  return data;
}

export default request;
