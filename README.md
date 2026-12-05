# @hyperttp/cache

[English](https://github.com/IT-IF-OR/hyperttp-cache) · [Русский](https://github.com/IT-IF-OR/hyperttp-cache/blob/main/lang/ru/README.md)

In-memory LRU response caching with TTL and concurrent request deduplication for Hyperttp.

## Features

- Configurable TTL and entry-count limit, backed by `hcacher`.
- Concurrent equivalent requests share one in-flight result within a plugin instance.
- Core3 final-settlement integration through `RequestContext.onSettled` and `acceptFinalResponse`, with legacy response/error-hook fallback.

The plugin does **not** implement HTTP revalidation (`ETag`, `Last-Modified`, conditional requests or 304 merging), `Cache-Control`, or `Vary` policies. Configure eligibility, storage policy and keys for your application.

## Installation

```sh
npm install @hyperttp/cache @hyperttp/types hcacher
# or
bun add @hyperttp/cache @hyperttp/types hcacher
```

Current peer dependencies: `@hyperttp/types ^0.5.8` and `hcacher ^0.3.2`.

## Usage

Register once on an already configured Hyperttp client/core:

```ts
import { withCache } from "@hyperttp/cache";

client.use(withCache({ ttl: 60_000, maxSize: 500 }));

const response = await client.get("https://api.example.com/data");
```

Here `client` is application-provided. If your Hyperttp client already installs cache as a built-in plugin, configure that instance rather than registering another one. The factory reads the options passed to `withCache(options)`; it does not itself load `context.config.cache`.

## Options and defaults

Use the exported `CacheManagerOptions` type:

| Option | Default | Meaning |
| --- | --- | --- |
| `enabled` | enabled | `false` returns a named no-op plugin. |
| `ttl` | `300_000` | Entry lifetime in milliseconds, measured from storage. |
| `maxSize` | `1000` | Maximum retained entries, not a byte limit. |
| `touchOnGet` | `true` | Promote a cache hit in LRU order; does not extend TTL. |
| `shouldCache(request, context?)` | REST GET/HEAD | Controls reads, storage participation and deduplication; method matching is case-insensitive. |
| `key(request, context?)` | serialized protocol/input/metadata | Return a non-empty string, or `undefined` to bypass caching and deduplication. |
| `shouldStoreResponse(response, request, context?)` | `response.ok` | Controls retention after completion; does not disable in-flight sharing. |

Callbacks are synchronous. To cache another protocol or method, provide `shouldCache` and an appropriate safe `key`. `hcacher` accepts a positive safe integer or `Infinity` for `maxSize`, and a non-negative finite millisecond value or `Infinity` for `ttl`. Storage belongs to this plugin instance; it is not a distributed cache. The separately exported `CacheManager` has its own defaults and is not a handle to the plugin's internal storage.

## Final lifecycle and response isolation

On Core3, storage and in-flight followers use the final settlement outcome, after blocking response transformations and error recovery. Final cache hits and followers use `acceptFinalResponse` to skip duplicate response transformations. A resolved response with `ok: false` is forwarded to followers but is not stored by default. A failed outcome rejects followers and releases the key.

Cache policy/storage errors during Core3 settlement are diagnostic only and do not strand followers; snapshot failures reject followers. Contexts without `onSettled` retain response/error-hook behavior and cannot guarantee final outcomes. Place metrics/observation plugins before cache if they must observe hits and followers: a cache short-circuit skips later request hooks.

Headers are shallow-copied; data and metadata are cloned with `structuredClone` where possible. Uncloneable values and streams remain shared references, and nested header arrays are not deep-cloned. Exclude streaming/non-replayable responses with `shouldCache`/`shouldStoreResponse`; storage rejection alone does not prevent concurrent sharing. Followers do not support independent cancellation, and requests carrying signals are not automatically excluded. Use `shouldCache` to exclude them when needed.

## Authentication and cache keys

Register `withAuth()` before `withCache()`. The default key bypasses requests with an auth identity, `@hyperttp/auth.applied: true`, or standard credential headers (`Authorization`, `Proxy-Authorization`, `Cookie`, `X-API-Key`). This applies to both cached responses and in-flight deduplication.

**Migration from 2.0.3:** Identity alone no longer enables the default cache key. Configure a safe custom key to retain authenticated caching and deduplication.

Auth publishes an identity only when `getCacheKey()` is configured and returns one. Requests marked by auth without a non-empty string identity bypass cache even with a custom key. This includes custom auth adapters. Never return credentials from `getCacheKey()` or a cache key callback.

For authenticated requests, explicitly include the non-secret identity and every non-secret response-varying field in your custom key. Unlike inflight, cache does **not** automatically partition custom keys by identity:

```ts
withCache({
  key(request, context) {
    const identity = context?.state["@hyperttp/auth.identity"];
    if (typeof identity !== "string" || !identity) return undefined;
    if (request.protocol !== "rest") return undefined;
    const { method, url, headers } = request.input as {
      method: string;
      url: string;
      headers?: HeadersInit;
    };
    // This endpoint uses header credentials, not query credentials or URL userinfo.
    return JSON.stringify({
      protocol: request.protocol,
      method,
      url,
      language: new Headers(headers).get("accept-language"),
      identity,
    });
  },
});
```

The default key serializes input/metadata; it cannot universally detect credentials in query parameters, arbitrary headers or custom protocol fields. Manually supplied credentials may not have auth state. Bypass those requests or construct a credential-free key that retains all non-secret response-varying parameters. Never serialize tokens, passwords, cookies, API keys, or entire authenticated request objects into keys.

## Public API

- `withCache(options?)`: Hyperttp plugin factory.
- `CacheManager`: re-export from `hcacher` for independent caches.
- Types: `CacheManagerOptions`, `CacheEntry`, and `CacheEvents`.

## Testing

Install development dependencies with `bun install`. The existing `bun run test` command is unchanged.

```sh
bun run test:node
bun run test:bun
bun run test:deno
bun run test:browser
bun run test:all
```

All four commands run the full shared `tests/**/*.test.ts` suite. The browser command uses Vitest Browser Mode with Playwright in real headless Chromium, not a DOM emulator or Node API polyfills. `test:all` runs Node.js, Bun, Deno, then Chromium sequentially and stops on the first failure. The browser runner itself uses Node.js.

Prerequisites: Node.js, Bun, Deno, and Playwright Chromium with its system dependencies. After `bun install`, provision Chromium if it is not already cached:

```sh
bunx playwright install chromium
```

Vitest and `@vitest/browser-playwright` are matched at `5.1.2`. Deno runs Vitest with Node compatibility, full permissions (`-A`), and the existing manually installed `node_modules`. No tests are skipped for a runtime.

## License

[MIT](./LICENSE) © dirold2
