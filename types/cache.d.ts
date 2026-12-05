import type { RequestContext, SendRequest, UniversalResponse } from "@hyperttp/types";
import type { CacheManagerOptions as HcacherOptions } from "hcacher";
/**
 * @ru Экспортирует тип записи из используемого LRU-хранилища.
 * @en Re-exports the entry type from the underlying LRU cache.
 */
export type { CacheEntry } from "hcacher";
/**
 * @ru Настройки хранилища и политики кэширования ответов.
 * @en Response cache storage and policy options.
 */
export interface CacheManagerOptions extends HcacherOptions {
    /**
     * @ru Возвращает key без credentials с несекретной identity аутентификации.
     * При отсутствии безопасной identity возвращайте undefined.
     * @en Returns a credential-free key with a non-secret authentication identity.
     * Return undefined when no safe identity is available.
     * @param request - Request being considered for caching.
     * @param context - Optional request context with authentication state.
     * @returns Safe cache key, or undefined to bypass caching and deduplication.
     */
    key?: (request: SendRequest, context?: RequestContext) => string | undefined;
    /**
     * @ru Определяет, участвует ли запрос в кэшировании.
     * @en Determines whether a request participates in caching.
     * @param request - Request to evaluate.
     * @param context - Optional request context.
     * @returns True when the request may read, store, and deduplicate by cache key.
     */
    shouldCache?: (request: SendRequest, context?: RequestContext) => boolean;
    /**
     * @ru Определяет, сохраняется ли успешный ответ после завершения запроса.
     * @en Determines whether a successful response is stored after request completion.
     * @param response - Completed response.
     * @param request - Request that produced the response.
     * @param context - Optional request context.
     * @returns True when the response should be retained in the cache.
     */
    shouldStoreResponse?: (response: UniversalResponse, request: SendRequest, context?: RequestContext) => boolean;
}
/**
 * @ru Сериализуемый изолированный снимок protocol-neutral ответа.
 * @en Serializable isolated snapshot of a protocol-neutral response.
 * @typeParam T - Response payload type.
 */
export interface LightweightResponse<T = unknown> {
    /** @ru Протокол ответа. @en Response protocol. */
    protocol: string;
    /** @ru Признак успешного ответа. @en Whether the response is successful. */
    ok: boolean;
    /** @ru Числовой статус ответа. @en Numeric response status. */
    status: number;
    /** @ru Текст статуса при его наличии. @en Status text when available. */
    statusText?: string;
    /** @ru Снимок заголовков ответа. @en Snapshot of response headers. */
    headers: Record<string, string | string[]>;
    /** @ru URL ответа при его наличии. @en Response URL when available. */
    url?: string;
    /** @ru Изолированные данные ответа. @en Isolated response payload. */
    data: T;
    /** @ru Изолированные метаданные ответа. @en Isolated response metadata. */
    metadata?: Record<string, unknown>;
}
//# sourceMappingURL=cache.d.ts.map