import type { UniversalResponse } from "@hyperttp/types";
import type { LightweightResponse } from "../types/cache.js";
/**
 * @ru Создаёт пригодный для кэширования снимок универсального ответа.
 * @en Creates a cacheable snapshot of a universal response.
 * @typeParam T - Response payload type.
 * @param response - Response to snapshot.
 * @returns Isolated serializable response snapshot.
 */
export declare function createResponseSnapshot<T>(response: UniversalResponse<T>): LightweightResponse<T>;
/**
 * @ru Восстанавливает универсальный ответ из снимка кэша.
 * @en Reconstructs a universal response from a cached snapshot.
 * @typeParam T - Response payload type.
 * @param snapshot - Cached response snapshot.
 * @returns New response with cloned headers, payload, and metadata.
 */
export declare function createHttpResponse<T = unknown>(snapshot: LightweightResponse<T>): UniversalResponse<T>;
//# sourceMappingURL=createHttpResponse.d.ts.map