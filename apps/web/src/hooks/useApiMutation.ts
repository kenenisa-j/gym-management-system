"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiClientError } from "@/lib/api/errors";
import {
  proxyFetch,
  type HttpMethod,
  type QueryParams,
} from "@/lib/api/proxy-client";
import { en } from "@/messages/en";

export interface UseApiMutationOptions<TData, TVariables> {
  path: string | ((variables: TVariables) => string);
  method?: Exclude<HttpMethod, "GET">;
  idempotency?: boolean;
  onSuccess?: (data: TData, variables: TVariables, message?: string) => void;
  onError?: (error: ApiClientError, variables: TVariables) => void;
}

export interface MutateInvocationOptions {
  query?: QueryParams;
  idempotencyKey?: string;
}

export interface UseApiMutationResult<TData, TVariables> {
  mutate: (
    variables: TVariables,
    invocationOptions?: MutateInvocationOptions,
  ) => void;
  mutateAsync: (
    variables: TVariables,
    invocationOptions?: MutateInvocationOptions,
  ) => Promise<TData>;
  data: TData | undefined;
  successMessage: string | null;
  error: ApiClientError | null;
  errorMessage: string | null;
  fieldErrors: Record<string, string>;
  isPending: boolean;
  isSuccess: boolean;
  isError: boolean;
  reset: () => void;
}

/**
 * Reusable mutation hook calling `/api/proxy/[...path]`.
 * Automatically attaches `Idempotency-Key` for member creation and financial mutations
 * (or whenever `idempotency: true` is set) and extracts form `fieldErrors`.
 */
export function useApiMutation<TData, TVariables = unknown>(
  options: UseApiMutationOptions<TData, TVariables>,
): UseApiMutationResult<TData, TVariables> {
  const { path, method = "POST", idempotency } = options;

  const [data, setData] = useState<TData | undefined>(undefined);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [error, setError] = useState<ApiClientError | null>(null);
  const [isPending, setIsPending] = useState<boolean>(false);

  const inFlightRef = useRef(false);
  const onSuccessRef = useRef(options.onSuccess);
  const onErrorRef = useRef(options.onError);

  useEffect(() => {
    onSuccessRef.current = options.onSuccess;
    onErrorRef.current = options.onError;
  }, [options.onSuccess, options.onError]);

  const reset = useCallback(() => {
    setData(undefined);
    setSuccessMessage(null);
    setError(null);
    setIsPending(false);
  }, []);

  const mutateAsync = useCallback(
    async (
      variables: TVariables,
      invocationOptions?: MutateInvocationOptions,
    ): Promise<TData> => {
      if (inFlightRef.current) {
        throw new ApiClientError({
          status: 409,
          code: "CONFLICT",
          message: en.auth.errors.CONFLICT,
        });
      }

      inFlightRef.current = true;
      setIsPending(true);
      setError(null);
      setSuccessMessage(null);

      const resolvedPath =
        typeof path === "function" ? path(variables) : path;

      try {
        const result = await proxyFetch<TData>({
          path: resolvedPath,
          method,
          query: invocationOptions?.query,
          body: variables,
          idempotency: invocationOptions?.idempotencyKey ?? idempotency,
        });

        setData(result.data);
        setSuccessMessage(result.message ?? null);
        setError(null);
        setIsPending(false);
        inFlightRef.current = false;
        onSuccessRef.current?.(result.data, variables, result.message);
        return result.data;
      } catch (caught) {
        const apiError =
          caught instanceof ApiClientError
            ? caught
            : new ApiClientError({
                status: 500,
                code: "UNKNOWN_ERROR",
                message: en.auth.errors.UNKNOWN_ERROR,
              });

        setError(apiError);
        setIsPending(false);
        inFlightRef.current = false;
        onErrorRef.current?.(apiError, variables);
        throw apiError;
      }
    },
    [path, method, idempotency],
  );

  const mutate = useCallback(
    (variables: TVariables, invocationOptions?: MutateInvocationOptions) => {
      void mutateAsync(variables, invocationOptions).catch(() => {
        // Error state is already stored in hook state and forwarded via onError.
      });
    },
    [mutateAsync],
  );

  return {
    mutate,
    mutateAsync,
    data,
    successMessage,
    error,
    errorMessage: error ? error.message : null,
    fieldErrors: error ? error.fieldErrors : {},
    isPending,
    isSuccess: error === null && data !== undefined,
    isError: error !== null,
    reset,
  };
}
