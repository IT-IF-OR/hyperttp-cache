import type { CacheManagerOptions } from "./types/cache.js";
import type { HyperPlugin } from "@hyperttp/types";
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
 * @ru Создаёт плагин LRU-кэша с безопасной дедупликацией одновременных запросов.
 * @en Creates an LRU cache plugin with safe in-flight request deduplication.
 * @param options - Cache storage and request-policy options.
 * @returns Cache plugin instance, or a named no-op when explicitly disabled.
 */
export declare function withCache(options?: CacheManagerOptions): HyperPlugin;
//# sourceMappingURL=plugin.d.ts.map