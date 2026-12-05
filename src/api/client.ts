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
  return typeof FormData !== 'undefined' && body instanceof FormData;
}

/**
 * Builds a multipart/form-data payload. Plain values are stringified, file objects
 * are appended in the React Native shape ({ uri, name, type }).
 */
export function buildFormData(fields: Record<string, FormFieldValue>): FormData {
  const form = new FormData();

  Object.entries(fields).forEach(([key, value]) => {
    if (value === null || value === undefined) return;
    if (typeof value === 'object') {
      form.append(key, {
        uri: value.uri,
        name: value.name,
        type: value.type,
      } as unknown as Blob);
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

    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(isFormDataBody(fetchOptions.body) ? {} : { 'Content-Type': 'application/json' }),
      ...(fetchOptions.headers as Record<string, string>),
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
