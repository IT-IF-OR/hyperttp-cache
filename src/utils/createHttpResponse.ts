import type { UniversalResponse } from "@hyperttp/types";
import type { LightweightResponse } from "../types/cache.js";

/**
 * @ru Клонирует объектное значение для изоляции cache snapshot; неклонируемые значения сохраняет по ссылке.
 * @en Clones an object value to isolate a cache snapshot; retains unclonable values by reference.
 * @typeParam T - Value type.
 * @param value - Value to clone when possible.
 * @returns Independent clone when supported, otherwise the original value.
 */
function cloneValue<T>(value: T): T {
  if (value && typeof value === "object" && !(value instanceof ReadableStream)) {
    try {
      return structuredClone(value);
    } catch {
      return value;
    }
  }

  return value;
}

/**
 * @ru Создаёт пригодный для кэширования снимок универсального ответа.
 * @en Creates a cacheable snapshot of a universal response.
 * @typeParam T - Response payload type.
 * @param response - Response to snapshot.
 * @returns Isolated serializable response snapshot.
 */
export function createResponseSnapshot<T>(response: UniversalResponse<T>): LightweightResponse<T> {
  return {
    protocol: response.protocol,
    ok: response.ok,
    status: response.status,
    statusText: response.statusText,
    headers: { ...response.headers },
    url: response.url,
    data: cloneValue(response.data),
    metadata: response.metadata ? cloneValue({ ...response.metadata }) : undefined,
  };
}

/**
 * @ru Восстанавливает универсальный ответ из снимка кэша.
 * @en Reconstructs a universal response from a cached snapshot.
 * @typeParam T - Response payload type.
 * @param snapshot - Cached response snapshot.
 * @returns New response with cloned headers, payload, and metadata.
 */
export function createHttpResponse<T = unknown>(
  snapshot: LightweightResponse<T>,
): UniversalResponse<T> {
  return {
    protocol: snapshot.protocol,
    ok: snapshot.ok,
    status: snapshot.status,
    statusText: snapshot.statusText,
    headers: { ...snapshot.headers },
    url: snapshot.url,
    data: cloneValue(snapshot.data),
    metadata: snapshot.metadata ? cloneValue({ ...snapshot.metadata }) : undefined,
  };
}
