import env from '../config/env.js';

export class ApiError extends Error {
  constructor(status, message, data = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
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

  const fetchOptions = {
    method: 'GET',
    ...restOptions,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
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
      (data && typeof data === 'object' && data.message) ||
      `Permintaan gagal dengan status ${response.status}.`;

    throw new ApiError(response.status, message, data);
  }

  return data;
}

export default request;
