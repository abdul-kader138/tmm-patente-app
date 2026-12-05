import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { ApiError, isMissingEndpointError } from '../api/client';

export interface ApiResourceOptions<T> {
  /** Snapshot to keep on screen when the request fails (silent-fallback policy). */
  fallback?: T | null;
  /** Re-run the request every time the screen regains focus. Default: true. */
  refetchOnFocus?: boolean;
  /** Optional polling interval, used by live screens such as duels. */
  pollIntervalMs?: number;
}

export interface ApiResourceResult<T> {
  data: T | null;
  /** True only until the first request settles. */
  loading: boolean;
  /** True while a pull-to-refresh request is in flight. */
  refreshing: boolean;
  error: string | null;
  /** True when the fallback snapshot is on screen because the endpoint is missing (404/405/501). */
  isDemo: boolean;
  refresh: () => Promise<void>;
}

type LoadMode = 'initial' | 'manual' | 'silent';

/**
 * Small data-fetching helper shared by the screens: first load on focus,
 * pull-to-refresh, optional polling and a silent fallback snapshot so the UI
 * never breaks when an endpoint is missing.
 */
export function useApiResource<T>(
  fetcher: () => Promise<T>,
  options: ApiResourceOptions<T> = {},
): ApiResourceResult<T> {
  const { fallback = null, refetchOnFocus = true, pollIntervalMs = 0 } = options;

  const [data, setData] = useState<T | null>(fallback);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDemo, setIsDemo] = useState(false);

  const fetcherRef = useRef(fetcher);
  const previousFetcherRef = useRef(fetcher);
  const fallbackRef = useRef(fallback);
  const requestIdRef = useRef(0);
  const mountedRef = useRef(true);
  const loadedRef = useRef(false);

  fetcherRef.current = fetcher;
  fallbackRef.current = fallback;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const load = useCallback(async (mode: LoadMode) => {
    const requestId = ++requestIdRef.current;
    if (mode === 'initial' && !loadedRef.current) setLoading(true);
    if (mode === 'manual') setRefreshing(true);

    try {
      const value = await fetcherRef.current();
      if (!mountedRef.current || requestId !== requestIdRef.current) return;
      loadedRef.current = true;
      setData(value);
      setError(null);
      setIsDemo(false);
    } catch (err) {
      if (!mountedRef.current || requestId !== requestIdRef.current) return;

      const missingEndpoint = isMissingEndpointError(err);
      if (fallbackRef.current !== null && (missingEndpoint || !loadedRef.current)) {
        setData(fallbackRef.current);
      }
      setIsDemo(missingEndpoint);
      setError(err instanceof ApiError ? err.message : 'Unable to load data.');
    } finally {
      if (mountedRef.current && requestId === requestIdRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  const refresh = useCallback(() => load('manual'), [load]);

  // Re-run when the fetcher identity changes (e.g. a period/category switch).
  useEffect(() => {
    if (previousFetcherRef.current === fetcher) return;
    previousFetcherRef.current = fetcher;
    void load('silent');
  }, [fetcher, load]);

  // Screens that opt out of focus refetching still need one initial load.
  useEffect(() => {
    if (refetchOnFocus) return;
    void load(loadedRef.current ? 'silent' : 'initial');
  }, [load, refetchOnFocus]);

  useFocusEffect(
    useCallback(() => {
      if (!refetchOnFocus) return undefined;
      void load(loadedRef.current ? 'silent' : 'initial');
      if (pollIntervalMs <= 0) return undefined;
      const timer = setInterval(() => {
        void load('silent');
      }, pollIntervalMs);
      return () => clearInterval(timer);
    }, [load, pollIntervalMs, refetchOnFocus]),
  );

  return { data, loading, refreshing, error, isDemo, refresh };
}
