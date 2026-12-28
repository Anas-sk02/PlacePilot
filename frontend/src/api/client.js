/**
 * HTTP API client with Cognito JWT attachment and structured error handling.
 */

export class ApiError extends Error {
  constructor(status, code, message, details = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function getBaseUrl() {
  return (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
}

export async function apiRequest(path, { method = 'GET', token, body } = {}) {
  const baseUrl = getBaseUrl();
  if (!baseUrl) {
    throw new ApiError(0, 'CONFIG_MISSING', 'VITE_API_BASE_URL is not configured.');
  }

  const headers = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await response.text();
  let data = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = {};
    }
  }

  if (!response.ok) {
    const err = data?.error || {};
    throw new ApiError(
      response.status,
      err.code || 'REQUEST_FAILED',
      err.message || `Request failed with status ${response.status}`,
      err.details || {}
    );
  }

  return data;
}

export async function uploadPdfToPresignedUrl(uploadUrl, file) {
  const response = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/pdf',
    },
    body: file,
  });

  if (!response.ok) {
    throw new ApiError(
      response.status,
      'S3_UPLOAD_FAILED',
      'Failed to upload PDF file to secure storage.'
    );
  }
}
