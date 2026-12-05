import type { CacheManagerOptions, LightweightResponse } from "./types/cache.js";
import { CacheManager } from "hcacher";
import { createHttpResponse, createResponseSnapshot } from "./utils/createHttpResponse.js";
import type {
  HyperPlugin,
  RequestContext,
  RequestOutcome,
  SendRequest,
  UniversalResponse,
} from "@hyperttp/types";

declare module "@hyperttp/types" {
  interface HyperClientOptions {
    /**
     * @ru Настройки кэширования ответов.
     * @en Response caching configuration.
     */
    cache?: CacheManagerOptions;
  }
}

/**
 * @ru Подписчики запроса, ожидающие ответ уже выполняющегося cache key.
 * @en Request followers awaiting the response of an in-flight cache key.
 */
interface InFlightTrigger {
  /** @ru Подписчики, создаваемые только при дедупликации. @en Followers created only for deduplication. */
  listeners?: {
    resolve: (response: UniversalResponse<unknown>) => void;
    reject: (error: unknown) => void;
    context?: RequestContext;
  }[];
}

const AUTH_IDENTITY_STATE_KEY = "@hyperttp/auth.identity";
const INVALID_HEADER_NAME = /[^!#$%&'*+.^_`|~0-9A-Za-z-]/;
// Header values containing NUL must retain native Headers validation.
// eslint-disable-next-line no-control-regex
const INVALID_HEADER_VALUE = /[\u0000\r\n\u0100-\uffff]/;

/**
 * @ru Определяет, содержат ли headers стандартные credential-поля.
 * @en Determines whether headers contain standard credential fields.
 * @param headers - Fetch-compatible header initializer to inspect.
 * @returns True when authorization, cookie, proxy authorization, or API key headers are present.
 * @throws Propagates native Headers validation errors for malformed exotic input.
 */
function hasCredentials(headers: HeadersInit): boolean {
  if (headers instanceof Headers) {
    return (
      headers.has("authorization") ||
      headers.has("proxy-authorization") ||
      headers.has("cookie") ||
      headers.has("x-api-key")
    );
  }
  const proto = Object.getPrototypeOf(headers);
  if ((proto === Object.prototype || proto === null) && !(Symbol.iterator in headers)) {
    // Avoid constructing Headers only for ordinary valid string records.
    // Exotic inputs and coercions retain the native Headers validation path.
    for (const key in headers) {
      if (!Object.prototype.hasOwnProperty.call(headers, key)) continue;
      const value = (headers as Record<string, unknown>)[key];
      if (
        !key ||
        INVALID_HEADER_NAME.test(key) ||
        typeof value !== "string" ||
        INVALID_HEADER_VALUE.test(value)
      ) {
        return hasCredentials(new Headers(headers));
      }
      const name = key.toLowerCase();
      if (
        name === "authorization" ||
        name === "proxy-authorization" ||
        name === "cookie" ||
        name === "x-api-key"
      )
        return true;
    }
    return false;
  }
  return hasCredentials(new Headers(headers));
}

/**
 * @ru Создаёт стандартный ключ только для запросов без credentials.
 * @en Creates the default key only for requests without credentials.
 * @param request - Request to serialize into a cache key.
 * @param context - Optional request context containing authentication state.
 * @returns Credential-free cache key, or undefined when caching must be bypassed.
 */
function defaultCacheKey(request: SendRequest, context?: RequestContext): string | undefined {
  // Auth adapters may put credentials anywhere in the input. Require an explicit
  // credential-free key rather than trying to redact an unknown request shape.
  if (
    context?.state[AUTH_IDENTITY_STATE_KEY] !== undefined ||
    context?.state["@hyperttp/auth.applied"] === true
  )
    return;

  try {
    if (request.input && typeof request.input === "object") {
      const { headers } = request.input as { headers?: HeadersInit };
      if (headers && hasCredentials(headers)) return;
    }

    return `${request.protocol}:${JSON.stringify({
      input: request.input,
      metadata: request.metadata,
      authIdentity: context?.state[AUTH_IDENTITY_STATE_KEY],
    })}`;
  } catch {
    return;
  }
}

/**
 * @ru Разрешает стандартное кэширование только для REST GET и HEAD.
 * @en Allows default caching only for REST GET and HEAD requests.
 * @param request - Request to evaluate.
 * @returns Whether the request is cacheable by default.
 */
function defaultShouldCache(request: SendRequest): boolean {
  if (request.protocol !== "rest" || !request.input || typeof request.input !== "object") {
    return false;
  }

  const { method } = request.input as { method?: unknown };
  if (typeof method !== "string") return false;
  const normalized = method.toUpperCase();
  return normalized === "GET" || normalized === "HEAD";
}

/**
 * @ru Сохраняет по умолчанию только успешные ответы.
 * @en Stores only successful responses by default.
 * @param response - Response to evaluate.
 * @returns Whether the response should be stored.
 */
function defaultShouldStoreResponse(response: UniversalResponse): boolean {
  return response.ok;
}

/**
 * @ru Создаёт плагин LRU-кэша с безопасной дедупликацией одновременных запросов.
 * @en Creates an LRU cache plugin with safe in-flight request deduplication.
 * @param options - Cache storage and request-policy options.
 * @returns Cache plugin instance, or a named no-op when explicitly disabled.
 */
export function withCache(options?: CacheManagerOptions): HyperPlugin {
  if (options?.enabled === false) {
    return { name: "hyperttp-cache" };
  }

  let cache: CacheManager<LightweightResponse<unknown>>;
  const cacheKey = options?.key ?? defaultCacheKey;
  const shouldCache = options?.shouldCache ?? defaultShouldCache;
  const shouldStoreResponse = options?.shouldStoreResponse ?? defaultShouldStoreResponse;
  const inFlight = new Map<string, InFlightTrigger>();
  const requestKeys = new WeakMap<RequestContext, string>();

  /**
   * @ru Забирает key, сохранённый для legacy response/error hooks.
   * @en Takes the key retained for legacy response/error hooks.
   * @param request - Request used to recompute a key when no context is present.
   * @param context - Optional context holding the retained key.
   * @returns Retained or recomputed cache key.
   */
  function takeRequestKey(request: SendRequest, context?: RequestContext): string | undefined {
    if (context) {
      const key = requestKeys.get(context);
      requestKeys.delete(context);
      return key;
    }

    return cacheKey(request, context);
  }

  /**
   * @ru Завершает in-flight запрос: сохраняет успешный снимок и разрешает подписчиков.
   * @en Completes an in-flight request: stores a successful snapshot and resolves followers.
   * @param key - Cache key shared by the producer and followers.
   * @param request - Producer request.
   * @param context - Producer request context.
   * @param outcome - Final request outcome.
   * @throws Propagates snapshot failures after rejecting all followers.
   */
  function finish(
    key: string,
    request: SendRequest,
    context: RequestContext | undefined,
    outcome: RequestOutcome,
  ): void {
    const trigger = inFlight.get(key);
    inFlight.delete(key);
    if (!outcome.ok) {
      const listeners = trigger?.listeners;
      if (listeners) {
        for (const listener of listeners) listener.reject(outcome.error);
      }
      return;
    }

    // No followers need an isolated snapshot when policy rejects storage.
    if (!trigger?.listeners?.length) {
      if (shouldStoreResponse(outcome.response, request, context)) {
        cache.set(key, createResponseSnapshot(outcome.response));
      }
      return;
    }

    let snapshot: LightweightResponse<unknown>;
    try {
      snapshot = createResponseSnapshot(outcome.response);
    } catch (error) {
      for (const listener of trigger.listeners) listener.reject(error);
      throw error;
    }
    let stored = false;
    try {
      if (shouldStoreResponse(outcome.response, request, context)) {
        stored = true;
        cache.set(key, snapshot);
      }
    } finally {
      // A cache policy/storage failure must not strand successful followers.
      // Without storage, the last follower can own the snapshot itself: it is
      // already isolated from the producer and all preceding followers.
      const listeners = trigger.listeners;
      for (let i = 0; i < listeners.length; i++) {
        const listener = listeners[i]!;
        const response =
          !stored && i === listeners.length - 1 ? snapshot : createHttpResponse(snapshot);
        listener.resolve(accept(response, listener.context));
      }
    }
  }

  /**
   * @ru Передаёт ответ финальному обработчику Core, если он предоставлен.
   * @en Passes a response through the Core final-response handler when provided.
   * @param response - Response to accept.
   * @param context - Optional context exposing the final-response handler.
   * @returns Accepted response.
   */
  function accept(response: UniversalResponse, context?: RequestContext): UniversalResponse {
    return context?.acceptFinalResponse?.(response) ?? response;
  }

  return {
    name: "hyperttp-cache",

    setup() {
      cache = new CacheManager<LightweightResponse<unknown>>({
        maxSize: options?.maxSize ?? 1000,
        ttl: options?.ttl ?? 300_000,
        touchOnGet: options?.touchOnGet ?? true,
      });
    },

    onRequest(request, _, context) {
      const identity = context?.state[AUTH_IDENTITY_STATE_KEY];
      if (
        context?.state["@hyperttp/auth.applied"] === true &&
        (typeof identity !== "string" || !identity)
      )
        return;
      if (!shouldCache(request, context)) return;

      const key = cacheKey(request, context);
      if (!key) return;

      const cachedEntry = cache.getEntry(key);
      if (cachedEntry) {
        if (context) requestKeys.delete(context);
        return accept(createHttpResponse(cachedEntry.data), context);
      }

      const currentInFlight = inFlight.get(key);
      if (currentInFlight) {
        return new Promise<UniversalResponse<unknown>>((resolve, reject) => {
          (currentInFlight.listeners ??= []).push({
            resolve,
            reject,
            context,
          });
        });
      }

      inFlight.set(key, {});
      if (context?.onSettled) {
        context.onSettled((outcome) => finish(key, request, context, outcome));
      } else if (context) {
        requestKeys.set(context, key);
      }
    },

    onResponse(response, request, _, context) {
      if (!request || context?.onSettled) return;

      const key = context
        ? takeRequestKey(request, context)
        : shouldCache(request, context)
          ? takeRequestKey(request, context)
          : undefined;
      if (!key) return;

      finish(key, request, context, { ok: true, response });
    },

    onError(error, request, _, context) {
      if (!request || context?.onSettled) return;

      const key = context
        ? takeRequestKey(request, context)
        : shouldCache(request, context)
          ? takeRequestKey(request, context)
          : undefined;
      if (!key) return;

      finish(key, request, context, { ok: false, error });
    },
  };
}
