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

/** Gives bare absolute paths the `file://` scheme Android's uploader expects. */
export function normalizeFileUri(uri: string): string {
  const trimmed = uri.trim();
  if (!trimmed) return trimmed;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('//')) return 'file:' + trimmed;
  if (trimmed.startsWith('/')) return 'file://' + trimmed;
  return trimmed;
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

    const customHeaders = { ...((fetchOptions.headers as Record<string, string>) ?? {}) };

    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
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
        body: fetchOptions.body,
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
   * Direct multipart upload that bypasses React Native's fetch FormData bridge.
   * Exactly one fresh FormData is built with native `{ uri, name, type }` parts
   * and only `Authorization` + `Accept` are set, so the platform writes the
   * `multipart/form-data; boundary=...` header itself. Never pass Blobs here.
   * This is the ONLY file-upload transport in the app: Android's OkHttp bridge
   * rejects fetch-encoded parts with "Unsupported FormDataPart implementation".
   */
  async uploadMultipart<T>(
    endpoint: string,
    fields: Record<string, FormFieldValue>,
    options: RequestOptions = {},
  ): Promise<{ data: T; status: number }> {
    const { timeoutMs = DEFAULT_TIMEOUT_MS, skipUnauthorizedHandler = false } = options;
    await this.ensureToken();

    const textFields: Array<[string, string]> = [];
    const fileParts: Array<[string, UploadFile]> = [];

    Object.entries(fields).forEach(([key, value]) => {
      if (value === null || value === undefined) return;
      if (typeof value === 'object') {
        fileParts.push([
          key,
          { uri: normalizeFileUri(value.uri), name: value.name, type: value.type },
        ]);
        return;
      }
      textFields.push([key, String(value)]);
    });

    const token = this.token;
    const hadToken = Boolean(token);
    const url = endpoint.startsWith('http') ? endpoint : `${BASE_API_URL}${endpoint}`;

    const result = await new Promise<{ data: any; status: number }>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', url);
      xhr.timeout = timeoutMs;
      xhr.responseType = 'text';

      // Only these two headers: Content-Type (with boundary) belongs to the platform.
      xhr.setRequestHeader('Accept', 'application/json');
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);

      const form = new FormData();
      textFields.forEach(([key, value]) => form.append(key, value));
      fileParts.forEach(([key, part]) =>
        form.append(key, { uri: part.uri, name: part.name, type: part.type } as any),
      );

      const parse = (): any => {
        try {
          return xhr.responseText ? JSON.parse(xhr.responseText) : null;
        } catch {
          return null;
        }
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve({ data: parse(), status: xhr.status });
          return;
        }
        const body = parse();
        reject(new ApiError(extractErrorMessage(body, xhr.status), xhr.status, body?.errors, body));
      };
      xhr.onerror = () =>
        reject(new ApiError('Unable to reach the server. Check your connection and try again.', 0));
      xhr.ontimeout = () =>
        reject(new ApiError('The upload timed out. Please check your connection and try again.', 0));
      xhr.onabort = () => reject(new ApiError('The upload was cancelled.', 0));

      xhr.send(form);
    });

    if (result.status === 401 && hadToken && !skipUnauthorizedHandler) {
      this.unauthorizedHandler?.();
    }

    return { data: result.data as T, status: result.status };
  }

  /**
   * Multipart POST kept for simple callers. Delegates to `uploadMultipart` so
   * every file part goes through the raw XHR path instead of RN's fetch bridge.
   */
  async postForm<T>(
    endpoint: string,
    fields: Record<string, FormFieldValue>,
    options: RequestOptions = {},
  ): Promise<T> {
    const res = await this.uploadMultipart<T>(endpoint, fields, options);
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
