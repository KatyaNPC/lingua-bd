/* ------------------------------------------------------------------
 * Lingua — shared utilities
 * Everything lives in one IIFE scope; keep top-level names unique.
 * ------------------------------------------------------------------ */

const PLUGIN_ID = "Lingua";
/* Replaced with package.json's version at build time — never edit by hand. */
const PLUGIN_VERSION = "__VERSION__";

/* Inlined PNG data URI, written by the build from promo/logo. */
const PLUGIN_ICON = "__ICON_URI__";
const DATA_VERSION = 1;

/** Localized: shown everywhere an AI surface appears. */
const AI_DISCLAIMER_KEY = "disclaimer.ai_may_be_wrong";

/**
 * Logger with an in-memory ring buffer.
 *
 * Everything also goes to BetterDiscord's own logger, but the console page
 * needs recent history to show and export, so the last entries are kept here.
 * Rules: never log message bodies or API keys — lengths and ids only.
 */
const Log = {
  buffer: [],
  MAX: 1200,
  listeners: new Set(),

  format(args) {
    return args
      .map((value) => {
        if (value instanceof Error) {
          const frame = value.stack ? String(value.stack).split("\n")[1] : "";
          return `${value.message}${frame ? " |" + frame.trim() : ""}`;
        }
        if (typeof value === "string") return value;
        try {
          const text = JSON.stringify(value);
          return text && text.length > 300 ? text.slice(0, 300) + "…" : String(text);
        } catch {
          return String(value);
        }
      })
      .join(" ");
  },

  notify(entry) {
    for (const listener of this.listeners) {
      try {
        listener(entry);
      } catch {
        /* a broken listener must not break logging */
      }
    }
  },

  push(level, args) {
    const text = this.format(args);
    const now = Date.now();

    // Collapse an identical line repeating within a few seconds: a broken
    // loop should not be able to flush the whole buffer.
    const last = this.buffer[this.buffer.length - 1];
    if (last && last.level === level && last.text === text && now - last.at < 5000) {
      last.count = (last.count || 1) + 1;
      last.at = now;
      this.notify(last);
      return last;
    }

    const entry = { level, at: now, text, count: 1 };
    this.buffer.push(entry);
    if (this.buffer.length > this.MAX) this.buffer.splice(0, this.buffer.length - this.MAX);
    this.notify(entry);
    return entry;
  },

  /** Verbose line, only kept while "advanced.debug" is on. */
  debug(...args) {
    try {
      if (!getSettings().advanced.debug) return null;
    } catch {
      return null;
    }
    return this.push("debug", args);
  },

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  },

  entries() {
    return this.buffer.slice();
  },

  clear() {
    this.buffer = [];
    this.notify(null);
  },

  info(...a) {
    this.push("info", a);
    try {
      BdApi.Logger.info(PLUGIN_ID, ...a);
    } catch {
      console.log("[Lingua]", ...a);
    }
  },

  warn(...a) {
    this.push("warn", a);
    try {
      BdApi.Logger.warn(PLUGIN_ID, ...a);
    } catch {
      console.warn("[Lingua]", ...a);
    }
  },

  error(...a) {
    this.push("error", a);
    try {
      BdApi.Logger.error(PLUGIN_ID, ...a);
    } catch {
      console.error("[Lingua]", ...a);
    }
  },
};

/** Short id so every line of one request can be read together. */
let _reqSeq = 0;
function makeReqId() {
  _reqSeq = (_reqSeq + 1) % 100000;
  return `r${_reqSeq.toString(36)}${Math.floor(Math.random() * 36).toString(36)}`;
}

function uuid() {
  try {
    if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  } catch {
    /* ignore */
  }
  return "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

/** Stable short hash, used for cache keys and dedupe ids. */
function hashString(input) {
  const s = String(input);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(36);
}

function clamp(n, min, max) {
  const v = Number(n);
  if (!Number.isFinite(v)) return min;
  return Math.min(max, Math.max(min, v));
}

function isPlainObject(v) {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

function deepMerge(base, patch) {
  if (!isPlainObject(patch)) return base;
  const out = isPlainObject(base) ? { ...base } : {};
  for (const [k, v] of Object.entries(patch)) {
    if (isPlainObject(v) && isPlainObject(out[k])) out[k] = deepMerge(out[k], v);
    else if (v !== undefined) out[k] = v;
  }
  return out;
}

function getPath(obj, pathStr) {
  const parts = String(pathStr).split(".");
  let cur = obj;
  for (const p of parts) {
    if (cur == null) return undefined;
    cur = cur[p];
  }
  return cur;
}

function setPath(obj, pathStr, value) {
  const parts = String(pathStr).split(".");
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!isPlainObject(cur[parts[i]])) cur[parts[i]] = {};
    cur = cur[parts[i]];
  }
  cur[parts[parts.length - 1]] = value;
  return obj;
}

function debounce(fn, wait) {
  let t = null;
  const wrapped = (...args) => {
    if (t) clearTimeout(t);
    t = setTimeout(() => {
      t = null;
      fn(...args);
    }, wait);
  };
  wrapped.cancel = () => {
    if (t) clearTimeout(t);
    t = null;
  };
  return wrapped;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function formatTokens(n) {
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return "0";
  if (v < 1000) return String(Math.round(v));
  if (v < 1e6) {
    const k = v / 1000;
    return (k < 10 ? k.toFixed(2) : k.toFixed(1)) + "K";
  }
  return (v / 1e6).toFixed(2) + "M";
}

function formatPercent(part, whole) {
  if (!whole) return "0%";
  const p = (part / whole) * 100;
  if (p >= 10) return p.toFixed(0) + "%";
  return p.toFixed(1) + "%";
}

/** YYYY-MM-DD of a timestamp in the user's local wall clock. */
function dayKeyOf(ts) {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function monthKeyOf(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function startOfDay(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function shortDateTime(ts, locale) {
  try {
    return new Date(ts).toLocaleString(locale || undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return new Date(ts).toISOString().slice(5, 16).replace("T", " ");
  }
}

/** "providerId::modelId" composite reference used across the UI. */
function makeModelRef(providerId, modelId) {
  return `${providerId}::${modelId}`;
}

function splitModelRef(ref) {
  if (!ref || typeof ref !== "string") return null;
  const idx = ref.indexOf("::");
  if (idx < 0) return null;
  return { providerId: ref.slice(0, idx), modelId: ref.slice(idx + 2) };
}

/** Rough token estimate, used only before a real usage report arrives. */
function estimateTokens(text) {
  const s = String(text || "");
  if (!s) return 0;
  let cjk = 0;
  let other = 0;
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (
      (code >= 0x3040 && code <= 0x30ff) ||
      (code >= 0x3400 && code <= 0x4dbf) ||
      (code >= 0x4e00 && code <= 0x9fff) ||
      (code >= 0xac00 && code <= 0xd7af) ||
      (code >= 0xf900 && code <= 0xfaff)
    ) {
      cjk++;
    } else {
      other++;
    }
  }
  return Math.ceil(cjk / 1.6 + other / 4);
}

function truncate(s, n) {
  const str = String(s ?? "");
  if (str.length <= n) return str;
  return str.slice(0, Math.max(0, n - 1)) + "…";
}

function normalizeBaseUrl(url) {
  let u = String(url || "").trim();
  if (!u) return "";
  u = u.replace(/\/+$/, "");
  return u;
}

function safeJsonParse(text, fallback) {
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

/** Simple enum of request categories used by the ledger. */
const RequestCategory = {
  TRANSLATE: "translate",
  BACK_TRANSLATE: "backtranslate",
  CHAT: "chat",
  VISION: "vision",
  SUMMARY: "summary",
  FILE: "file",
  SEARCH: "search",
};
