/* ------------------------------------------------------------------
 * Lingua — HTTP transport
 *
 * Two carriers, tried in order:
 *   1. renderer `fetch`  — the only one that can stream SSE responses
 *   2. `BdApi.Net.fetch` — goes through the Electron main process, always
 *                          buffered, but immune to renderer CORS
 *
 * Streaming is therefore attempted first and quietly downgraded to a
 * buffered request when carrier 1 is unavailable.
 * ------------------------------------------------------------------ */

const AUTH_HEADER_STYLES = {
  bearer: (key) => ({ Authorization: `Bearer ${key}` }),
  "x-api-key": (key) => ({ "x-api-key": key, "anthropic-version": "2023-06-01" }),
};

function authHeadersFor(provider) {
  const preset = getProviderPreset(provider.kind);
  const style = provider.auth || preset.auth || "bearer";
  const key = provider.apiKey || "";
  if (!key) return {};
  const fn = AUTH_HEADER_STYLES[style] || AUTH_HEADER_STYLES.bearer;
  return fn(key);
}

function buildUrl(provider, path) {
  const base = normalizeBaseUrl(provider.baseUrl || getProviderPreset(provider.kind).baseUrl);
  if (!base) throw new Error("ERR_NO_BASE_URL");
  if (/^https?:\/\//i.test(path)) return path;
  return base + (path.startsWith("/") ? path : "/" + path);
}

/** Can we stream? Learned once per session, per carrier. */
const TransportState = {
  rendererFetchOk: true,
};

function hasRendererFetch() {
  return typeof fetch === "function";
}

function hasBdFetch() {
  try {
    return !!(BdApi.Net && typeof BdApi.Net.fetch === "function");
  } catch {
    return false;
  }
}

/**
 * Issue a request. Returns { response, via, canStream }.
 * Throws an Error whose message is a stable code when the network fails.
 */
async function transportFetch(provider, path, init, opts) {
  const options = opts || {};
  const url = buildUrl(provider, path);
  const canStream = !!options.stream;

  // The renderer (Chromium) fetch honours the system proxy and does not have
  // BetterDiscord's own short timeout. Prefer it for every request, not only
  // streaming ones — "test connection" used to go straight to BdApi.Net.fetch
  // and failed with "Request timed out" on proxied networks.
  if (TransportState.rendererFetchOk && hasRendererFetch()) {
    try {
      const response = await fetch(url, init);
      return { response, via: "renderer", canStream };
    } catch (err) {
      // CORS or a hard network refusal: fall back for this call. Only a
      // streaming failure flips the session flag — a non-stream CORS miss
      // must not disable streaming for the rest of the session.
      if (options.stream) TransportState.rendererFetchOk = false;
      Log.warn("renderer fetch failed, falling back to BdApi.Net.fetch:", err && err.message);
    }
  }

  if (hasBdFetch()) {
    const response = await BdApi.Net.fetch(url, init);
    return { response, via: "bdapi", canStream: false };
  }

  if (hasRendererFetch()) {
    const response = await fetch(url, init);
    return { response, via: "renderer", canStream };
  }

  throw new Error("ERR_NO_TRANSPORT");
}

/** Read a response body as text regardless of carrier. */
async function readBodyText(response) {
  if (!response) return "";
  if (typeof response.text === "function") return response.text();
  if (typeof response.body === "string") return response.body;
  if (response.data !== undefined) {
    return typeof response.data === "string" ? response.data : JSON.stringify(response.data);
  }
  return "";
}

async function readBodyJson(response) {
  if (!response) return null;
  // Read once as text, then parse. Calling .json() and falling back to
  // .text() consumes the body and throws "body used" on real Responses.
  const text = await readBodyText(response);
  if (!text) return null;
  return safeJsonParse(text, null);
}

/**
 * Iterate an SSE stream. Calls onEvent({ data }) for every `data:` line.
 * `[DONE]` terminates the loop.
 */
async function consumeSSE(response, onEvent, signal) {
  const body = response && response.body;
  if (!body || typeof body.getReader !== "function") {
    // No readable stream on this carrier.
    const text = await readBodyText(response);
    for (const line of String(text).split("\n")) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      onEvent(safeJsonParse(payload, null), payload);
    }
    return;
  }

  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  try {
    while (true) {
      if (signal && signal.aborted) break;
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      // Normalize CRLF, then consume complete lines.
      buffer = buffer.replace(/\r\n/g, "\n");
      let idx;
      while ((idx = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 1);
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith(":")) continue;
        if (!trimmed.startsWith("data:")) continue;
        const payload = trimmed.slice(5).trim();
        if (payload === "[DONE]") return;
        if (!payload) continue;
        onEvent(safeJsonParse(payload, null), payload);
      }
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      /* ignore */
    }
  }
}

/** Extract usage from any vendor's completion payload. */
function parseUsage(payload) {
  const u = (payload && payload.usage) || {};
  const promptTokens = firstNumber(u.prompt_tokens, u.input_tokens, u.promptTokenCount);
  const completionTokens = firstNumber(u.completion_tokens, u.output_tokens, u.candidatesTokenCount);

  const hasAny = promptTokens != null || completionTokens != null;
  return {
    prompt: promptTokens || 0,
    completion: completionTokens || 0,
    reported: hasAny,
    raw: u,
  };
}

function firstNumber(...values) {
  for (const v of values) {
    if (typeof v === "number" && Number.isFinite(v)) return v;
  }
  return null;
}

/** Human-readable text out of an error response body. */
/** Pull a human message out of any vendor error shape (incl. Google's array). */
function extractErrorMessage(body, depth) {
  if (!body || (depth || 0) > 5) return "";
  if (typeof body === "string") {
    const text = body.replace(/\s+/g, " ").trim();
    return text.length > 300 ? text.slice(0, 300) + "…" : text;
  }
  if (Array.isArray(body)) {
    for (const item of body) {
      const found = extractErrorMessage(item, (depth || 0) + 1);
      if (found) return found;
    }
    return "";
  }
  if (typeof body === "object") {
    for (const key of ["message", "msg", "detail", "reason", "description", "error_description", "error"]) {
      const value = body[key];
      if (typeof value === "string" && value.trim()) return value.trim().slice(0, 300);
    }
    for (const key of ["error", "details", "detail", "message"]) {
      const value = body[key];
      if (value && typeof value === "object") {
        const nested = extractErrorMessage(value, (depth || 0) + 1);
        if (nested) return nested;
      }
    }
  }
  return "";
}

function describeHttpError(status, body) {
  if (!body) return `HTTP ${status}`;

  let err = body;
  if (Array.isArray(body)) err = (body[0] && (body[0].error || body[0])) || {};
  else if (body.error && typeof body.error === "object") err = body.error;

  const message = extractErrorMessage(body) || (typeof body === "string" ? body.slice(0, 300) : "");
  const code = (err && (err.code || err.type || err.status)) || "";
  return `${status}${code && String(code) !== String(status) ? " " + code : ""}${message ? ": " + message : ""}`;
}
