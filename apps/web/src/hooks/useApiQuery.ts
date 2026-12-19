"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiClientError } from "@/lib/api/errors";
import {
  proxyFetch,
  type QueryParams,
} from "@/lib/api/proxy-client";
import { en } from "@/messages/en";

export interface UseApiQueryOptions<TData> {
  path: string;
  query?: QueryParams;
  enabled?: boolean;
  initialData?: TData;
  onSuccess?: (data: TData) => void;
  onError?: (error: ApiClientError) => void;
}

export interface UseApiQueryResult<TData> {
  data: TData | undefined;
  error: ApiClientError | null;
  errorMessage: string | null;
  fieldErrors: Record<string, string>;
  isLoading: boolean;
  isFetching: boolean;
  isSuccess: boolean;
  isError: boolean;
  refetch: () => Promise<TData | undefined>;
}

/**
 * Reusable GET hook calling `/api/proxy/[...path]` without unnecessary Idempotency-Key headers.
 * Uses React built-in state/effects cleanly so call sites remain compatible if React Query is added later.
 */
export function useApiQuery<TData>(
  options: UseApiQueryOptions<TData>,
): UseApiQueryResult<TData> {
  const { path, query, enabled = true, initialData } = options;

  const [data, setData] = useState<TData | undefined>(initialData);
  const [error, setError] = useState<ApiClientError | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(
    enabled && initialData === undefined,
  );
  const [isFetching, setIsFetching] = useState<boolean>(false);

  const hasDataRef = useRef(initialData !== undefined);
  const onSuccessRef = useRef(options.onSuccess);
  const onErrorRef = useRef(options.onError);

  useEffect(() => {
    onSuccessRef.current = options.onSuccess;
    onErrorRef.current = options.onError;
  }, [options.onSuccess, options.onError]);

  const serializedQuery = query ? JSON.stringify(query) : "";
  const requestIdRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const runQuery = useCallback(
    async (
      targetPath: string,
      queryString: string,
      signal: AbortSignal,
    ): Promise<TData | undefined> => {
      const requestId = ++requestIdRef.current;
      const parsedQuery = queryString
        ? (JSON.parse(queryString) as QueryParams)
        : undefined;

      setIsFetching(true);
      setError(null);
      if (!hasDataRef.current) {
        setIsLoading(true);
      }

      try {
        const result = await proxyFetch<TData>({
          path: targetPath,
          method: "GET",
          query: parsedQuery,
          signal,
          idempotency: false,
        });

        if (requestId === requestIdRef.current) {
          hasDataRef.current = true;
          setData(result.data);
          setError(null);
          setIsLoading(false);
          setIsFetching(false);
          onSuccessRef.current?.(result.data);
        }

        return result.data;
      } catch (caught) {
        if (caught instanceof DOMException && caught.name === "AbortError") {
          return undefined;
        }

        const apiError =
          caught instanceof ApiClientError
            ? caught
            : new ApiClientError({
                status: 500,
                code: "UNKNOWN_ERROR",
                message: en.auth.errors.UNKNOWN_ERROR,
              });

        if (requestId === requestIdRef.current) {
          setError(apiError);
          setIsLoading(false);
          setIsFetching(false);
          onErrorRef.current?.(apiError);
        }

        return undefined;
      }
    },
    [],
  );

  useEffect(() => {
    if (!enabled) {
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    queueMicrotask(() => {
      if (!controller.signal.aborted) {
        void runQuery(path, serializedQuery, controller.signal);
      }
    });

    return () => {
      controller.abort();
    };
  }, [enabled, path, serializedQuery, runQuery]);

  const refetch = useCallback(async () => {
    if (!enabled) {
      return undefined;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    return runQuery(path, serializedQuery, controller.signal);
  }, [enabled, path, serializedQuery, runQuery]);

  return {
    data,
    error,
    errorMessage: error ? error.message : null,
    fieldErrors: error ? error.fieldErrors : {},
    isLoading: enabled ? isLoading : false,
    isFetching: enabled ? isFetching : false,
    isSuccess: error === null && data !== undefined,
    isError: error !== null,
    refetch,
  };
}
