import AsyncStorage from '@react-native-async-storage/async-storage';

export const BASE_API_URL = 'https://v1.tmmbanglapatente.it';
const TOKEN_KEY = '@tmm_patente_auth_token';
const DEFAULT_TIMEOUT_MS = 15000;

export class ApiError extends Error {
  readonly status: number;
  readonly errors?: Record<string, string[]>;
  readonly data?: unknown;

  constructor(
    message: string,
    status: number,
    errors?: Record<string, string[]>,
    data?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.errors = errors;
    this.data = data;
  }
}

export interface RequestOptions extends RequestInit {
  timeoutMs?: number;
  skipUnauthorizedHandler?: boolean;
}

/** A locally picked file to be sent as multipart/form-data. */
export interface UploadFile {
  uri: string;
  name: string;
  type: string;
}

export type FormFieldValue = string | number | boolean | null | undefined | UploadFile;

/** True when the backend answered but the endpoint does not exist yet (safe-fallback territory). */
export function isMissingEndpointError(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.status === 404 || error.status === 405 || error.status === 501)
  );
}

function isFormDataBody(body: unknown): boolean {
  if (!body || typeof body !== 'object') return false;
  if (typeof FormData !== 'undefined' && body instanceof FormData) return true;
  // Hermes/polyfilled FormData may not pass `instanceof`; fall back to the tag.
  const tag = Object.prototype.toString.call(body).toLowerCase();
  return tag === '[object formdata]' || tag === '[object form-data]';
}

/** Headers React Native's fetch sets itself; never override them for multipart bodies. */
const MULTIPART_MANAGED_HEADERS = ['content-type', 'content-length'];

/**
 * React Native's native networking stack only understands the file descriptor
 * `{ uri, name, type }` for `FormData` parts. A `Blob`/`File` part throws
 * "Unsupported FormDataPart implementation" on Android, so everything is
 * normalised at the last moment before the request is handed to fetch.
 */
function toNativePart(part: unknown, key: string, index: number): unknown {
  if (!part || typeof part !== 'object') return part;
  const candidate = part as { uri?: unknown; name?: unknown; type?: unknown };
  if (typeof candidate.uri !== 'string' || !candidate.uri) return part;
  return {
    uri: normalizeFileUri(candidate.uri),
    name: typeof candidate.name === 'string' && candidate.name ? candidate.name : defaultFileName(key, index),
    type: typeof candidate.type === 'string' && candidate.type ? candidate.type : mimeTypeForUrl(candidate.uri),
  };
}

/** Gives bare absolute paths the `file://` scheme Android's uploader expects. */
export function normalizeFileUri(uri: string): string {
  const trimmed = uri.trim();
  if (!trimmed) return trimmed;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('//')) return 'file:' + trimmed;
  if (trimmed.startsWith('/')) return 'file://' + trimmed;
  return trimmed;
}

function mimeTypeForUrl(uri: string): string {
  const clean = uri.split('?')[0].toLowerCase();
  if (clean.endsWith('.png')) return 'image/png';
  if (clean.endsWith('.webp')) return 'image/webp';
  if (clean.endsWith('.gif')) return 'image/gif';
  if (clean.endsWith('.heic') || clean.endsWith('.heif')) return 'image/heic';
  if (clean.endsWith('.pdf')) return 'application/pdf';
  return 'image/jpeg';
}

function defaultFileName(key: string, index: number): string {
  return 'upload-' + Date.now() + '-' + index + '-' + key.replace(/[^a-z0-9_-]/gi, '') + '.jpg';
}

/** Rebuilds a FormData with native `{ uri, name, type }` parts (Blob-free). */
function toNativeFormData(body: FormData): FormData {
  const native = new FormData();
  const source = body as unknown as Record<string, unknown>;
  const keys = Object.keys(source).filter((key) => key !== '_parts' && key !== '_data');

  if (keys.length === 0 && Array.isArray(source._parts)) {
    (source._parts as unknown[][]).forEach((entry, index) => {
      const [key, value] = entry;
      native.append(String(key), toNativePart(value, String(key), index) as unknown as string);
    });
    return native;
  }

  keys.forEach((key, index) => {
    const value = source[key];
    const items = Array.isArray(value) ? value : [value];
    items.forEach((item) => {
      if (item === undefined || item === null) return;
      if (typeof item === 'object') {
        native.append(key, toNativePart(item, key, index) as unknown as string);
      } else {
        native.append(key, String(item));
      }
    });
  });

  return native;
}

/**
 * Builds a multipart/form-data payload. Plain values are stringified, file objects
 * are appended in the React Native shape ({ uri, name, type }) - never as a Blob -
 * because Android's native uploader rejects Blob parts.
 */
export function buildFormData(fields: Record<string, FormFieldValue>): FormData {
  const form = new FormData();

  Object.entries(fields).forEach(([key, value]) => {
    if (value === null || value === undefined) return;
    if (typeof value === 'object') {
      const part: UploadFile = {
        uri: normalizeFileUri(value.uri),
        name: value.name,
        type: value.type,
      };
      form.append(key, part as unknown as string);
      return;
    }
    form.append(key, String(value));
  });

  return form;
}

/**
 * Extracts a clean user-facing message from Laravel validation or error payloads.
 */
export function extractErrorMessage(data: any, status: number): string {
  if (data && typeof data === 'object') {
    if (data.errors && typeof data.errors === 'object') {
      const flat = Object.values(data.errors)
        .flat()
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
      if (flat.length > 0) {
        return flat.join('\n');
      }
    }
    if (typeof data.message === 'string' && data.message.trim().length > 0) {
      return data.message;
    }
  }
  return status > 0 ? `Request failed with status ${status}` : 'Network request failed';
}

class ApiClient {
  private token: string | null = null;
  private unauthorizedHandler: (() => void) | null = null;

  async init(): Promise<string | null> {
    this.token = await AsyncStorage.getItem(TOKEN_KEY);
    return this.token;
  }

  async setToken(token: string | null): Promise<void> {
    this.token = token;
    if (token) {
      await AsyncStorage.setItem(TOKEN_KEY, token);
    } else {
      await AsyncStorage.removeItem(TOKEN_KEY);
    }
  }

  async clearToken(): Promise<void> {
    await this.setToken(null);
  }

  getToken(): string | null {
    return this.token;
  }

  /**
   * Returns the active token, hydrating the in-memory copy from storage when
   * the app has not called `init()` yet. Requests use the same lazy path.
   */
  async ensureToken(): Promise<string | null> {
    if (!this.token) {
      this.token = await AsyncStorage.getItem(TOKEN_KEY);
    }
    return this.token;
  }

  setUnauthorizedHandler(handler: (() => void) | null): void {
    this.unauthorizedHandler = handler;
  }

  async request<T>(endpoint: string, options: RequestOptions = {}): Promise<{ data: T; status: number }> {
    await this.ensureToken();

    const { timeoutMs = DEFAULT_TIMEOUT_MS, skipUnauthorizedHandler = false, ...fetchOptions } = options;

    const isMultipart = isFormDataBody(fetchOptions.body);
    const customHeaders = { ...((fetchOptions.headers as Record<string, string>) ?? {}) };
    if (isMultipart) {
      // fetch must own `multipart/form-data; boundary=...`; a manual header breaks uploads.
      Object.keys(customHeaders).forEach((name) => {
        if (MULTIPART_MANAGED_HEADERS.includes(name.toLowerCase())) delete customHeaders[name];
      });
    }

    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(isMultipart ? {} : { 'Content-Type': 'application/json' }),
      ...customHeaders,
    };

    const hadToken = Boolean(this.token);
    if (this.token) {
      headers.Authorization = `Bearer ${this.token}`;
    }

    const url = endpoint.startsWith('http') ? endpoint : `${BASE_API_URL}${endpoint}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        ...fetchOptions,
        body: isMultipart ? toNativeFormData(fetchOptions.body as FormData) : fetchOptions.body,
        headers,
        signal: controller.signal,
      });

      const rawText = await response.text();
      let data: any = null;
      if (rawText) {
        try {
          data = JSON.parse(rawText);
        } catch {
          data = null;
        }
      }

      if (response.status === 401 && hadToken && !skipUnauthorizedHandler) {
        this.unauthorizedHandler?.();
      }

      if (!response.ok) {
        throw new ApiError(
          extractErrorMessage(data, response.status),
          response.status,
          data?.errors,
          data,
        );
      }

      return { data: data as T, status: response.status };
    } catch (error: any) {
      if (error instanceof ApiError) {
        throw error;
      }
      if (error?.name === 'AbortError') {
        throw new ApiError('Request timed out. Please check your internet connection.', 0);
      }
      throw new ApiError(error?.message || 'Unable to connect to the server.', 0);
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Sends multipart/form-data (file uploads). Pass plain values as strings and
   * files as { uri, name, type }.
   */
  async postForm<T>(
    endpoint: string,
    fields: Record<string, FormFieldValue>,
    options: RequestOptions = {},
  ): Promise<T> {
    const res = await this.request<T>(endpoint, {
      ...options,
      method: 'POST',
      body: buildFormData(fields),
    });
    return res.data;
  }

  async get<T>(endpoint: string, options?: RequestOptions): Promise<T> {
    const res = await this.request<T>(endpoint, { ...options, method: 'GET' });
    return res.data;
  }

  async post<T>(endpoint: string, body?: unknown, options?: RequestOptions): Promise<T> {
    const res = await this.request<T>(endpoint, {
      ...options,
      method: 'POST',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return res.data;
  }

  async put<T>(endpoint: string, body?: unknown, options?: RequestOptions): Promise<T> {
    const res = await this.request<T>(endpoint, {
      ...options,
      method: 'PUT',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return res.data;
  }

  async delete<T>(endpoint: string, body?: unknown, options?: RequestOptions): Promise<T> {
    const res = await this.request<T>(endpoint, {
      ...options,
      method: 'DELETE',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return res.data;
  }
}

export const api = new ApiClient();
