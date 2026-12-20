/* ------------------------------------------------------------------
 * Lingua — persistence layer
 *
 * BetterDiscord stores plugin data in localStorage-backed files. Every
 * write is a full serialization, so we keep the hot data (settings,
 * providers, targets) separate from the growing ledger and chat log.
 *
 * Storage budget strategy for the ledger (see 25-ledger.js):
 *   entries  — last 500 raw requests
 *   days     — 400 daily rollups, never trimmed early
 *   totals   — forever
 * ------------------------------------------------------------------ */

const Store = {
  KEYS: {
    settings: "settings",
    providers: "providers",
    models: "models",
    targets: "targets",
    chats: "chats",
    ledger: "ledger",
    meta: "meta",
  },

  read(key, fallback) {
    try {
      const v = BdApi.Data.load(PLUGIN_ID, key);
      if (v === undefined || v === null) return fallback;
      return v;
    } catch (err) {
      Log.warn("Data.load failed for", key, err);
      return fallback;
    }
  },

  write(key, value) {
    try {
      BdApi.Data.save(PLUGIN_ID, key, value);
      return true;
    } catch (err) {
      Log.error("Data.save failed for", key, err);
      return false;
    }
  },

  remove(key) {
    try {
      BdApi.Data.delete(PLUGIN_ID, key);
    } catch {
      /* ignore */
    }
  },
};

/* ------------------------------------------------------------------ */
/* Default settings                                                    */
/* ------------------------------------------------------------------ */

function defaultSettings() {
  return {
    dataVersion: DATA_VERSION,

    // UI language: null until detected once, then frozen (a manual pick
    // is never overwritten by detection).
    uiLocale: null,
    localeDetected: false,

    translate: {
      enabled: true,
      barVisible: true,
      autoTranslateOnSend: false,
      sourceLang: "auto",
      targetLang: "en",
      targetLangDetected: false,
      /** What other people's messages are translated into — the user's own language. */
      incomingTargetLang: "",
      modelRef: null,
      showBackTranslation: true,
      backTranslationMode: "machine", // machine | ai
      showBadgeOnHover: true,
      showInContextMenu: true,
      shortMessagesOnly: false,
    },

    chat: {
      modelRef: null,
      reasoningEffort: "auto",
      maxContextPercent: 0.8,
      includeChannelContext: false,
      contextWarned: false,
      panelWidth: 460,
      panelHeight: 620,
    },

    mt: {
      enabled: false,
      engine: "mymemory",
      libreEndpoint: "https://libretranslate.com",
      libreKey: "",
      email: "",
    },

    /** Master kill-switch for every API-key based request. */
    api: {
      disabled: false,
    },

    privacy: {
      storeMessageText: false,
      redactKeysInExport: true,
    },

    update: {
      check: true,
      ignoredVersion: "",
    },

    advanced: {
      streamUsageMode: "auto", // auto | always | never
      requestTimeoutMs: 120000,
      ledgerRawLimit: 500,
      debug: false,
    },
  };
}

/* ------------------------------------------------------------------ */
/* Settings accessors                                                  */
/* ------------------------------------------------------------------ */

let _settingsCache = null;

function getSettings() {
  if (_settingsCache) return _settingsCache;
  const raw = Store.read(Store.KEYS.settings, null);
  const base = defaultSettings();
  _settingsCache = isPlainObject(raw) ? deepMerge(base, raw) : base;
  if (!_settingsCache.dataVersion) _settingsCache.dataVersion = DATA_VERSION;
  return _settingsCache;
}

function saveSettings(patch) {
  const next = isPlainObject(patch) ? deepMerge(getSettings(), patch) : getSettings();
  _settingsCache = next;
  Store.write(Store.KEYS.settings, next);
  return next;
}

function invalidateSettingsCache() {
  _settingsCache = null;
}

/**
 * Kill-switch. When on, nothing that needs an API key is allowed to leave
 * the client — not translation, not the assistant, not model discovery, not
 * vendor billing lookups. Machine translation is unaffected because it does
 * not use an API key.
 */
function apiDisabled() {
  const settings = getSettings();
  return !!(settings.api && settings.api.disabled);
}

/* ------------------------------------------------------------------ */
/* Providers                                                           */
/* ------------------------------------------------------------------ */

function loadProviders() {
  const list = Store.read(Store.KEYS.providers, []);
  return Array.isArray(list) ? list : [];
}

function saveProviders(list) {
  Store.write(Store.KEYS.providers, Array.isArray(list) ? list : []);
}

function createProvider(kind) {
  const preset = getProviderPreset(kind);
  return {
    id: uuid(),
    kind: preset.kind,
    name: preset.name,
    baseUrl: preset.baseUrl,
    apiKey: "",
    enabled: true,
    relay: !!preset.relay,
    billingUrl: preset.billing || "",
    createdAt: Date.now(),
  };
}

/** The billing page for a provider: its own override, else the preset's. */
function billingUrlFor(provider) {
  if (!provider) return "";
  const own = String(provider.billingUrl || "").trim();
  if (own) return own;
  const preset = getProviderPreset(provider.kind);
  return String((preset && preset.billing) || "").trim();
}

function getProvider(providerId) {
  return loadProviders().find((p) => p.id === providerId) || null;
}

function getEnabledProviders() {
  return loadProviders().filter((p) => p.enabled && p.apiKey);
}

/* ------------------------------------------------------------------ */
/* User-registered model metadata                                      */
/* ------------------------------------------------------------------ */

function loadModelOverrides() {
  const v = Store.read(Store.KEYS.models, {});
  return isPlainObject(v) ? v : {};
}

function saveModelOverrides(map) {
  Store.write(Store.KEYS.models, isPlainObject(map) ? map : {});
}

/** Overrides are keyed by `providerId::modelId` so two vendors can disagree. */
function getModelOverride(providerId, modelId) {
  const map = loadModelOverrides();
  return map[makeModelRef(providerId, modelId)] || null;
}

function setModelOverride(providerId, modelId, patch) {
  const map = loadModelOverrides();
  const key = makeModelRef(providerId, modelId);
  map[key] = deepMerge(map[key] || {}, patch);
  saveModelOverrides(map);
  return map[key];
}

/**
 * Final, always-complete model record used for capability UI.
 * Resolution order: user override -> built-in registry -> unknown stub.
 */
function resolveModel(provider, modelId) {
  const providerKind = (provider && provider.kind) || "custom";
  const builtin = findBuiltinModel(providerKind, modelId);
  const override = provider ? getModelOverride(provider.id, modelId) : null;

  let entry;
  if (builtin) {
    entry = {
      id: modelId,
      providerKind,
      ctx: builtin.ctx,
      maxOut: builtin.maxOut,
      vision: builtin.vision,
      reasoning: builtin.reasoning,
      unregistered: false,
    };
  } else if (override) {
    entry = makeUnknownModel(providerKind, modelId);
    entry.unregistered = false;
  } else {
    entry = makeUnknownModel(providerKind, modelId);
  }

  if (override) {
    for (const k of ["ctx", "maxOut", "vision", "reasoning"]) {
      if (override[k] !== undefined && override[k] !== null && override[k] !== "") entry[k] = override[k];
    }
    if (override.ctx || override.maxOut) entry.unregistered = false;
  }

  return entry;
}

/** Resolve from a composite "providerId::modelId" reference. */
function resolveModelRef(ref) {
  const parts = splitModelRef(ref);
  if (!parts) return null;
  const provider = getProvider(parts.providerId);
  if (!provider) return null;
  return { provider, model: resolveModel(provider, parts.modelId) };
}

/**
 * Register model ids discovered from a provider's /models endpoint, or typed
 * in by hand. Without this, a relay whose ids exist in no built-in table
 * leaves the model picker empty and the plugin looks broken.
 * @returns {number} how many ids were newly added
 */
function registerDiscoveredModels(provider, ids) {
  if (!provider || !Array.isArray(ids) || !ids.length) return 0;
  const map = loadModelOverrides();
  let added = 0;
  for (const raw of ids) {
    const id = String(raw || "").trim();
    if (!id) continue;
    const key = makeModelRef(provider.id, id);
    if (map[key]) continue;
    if (findBuiltinModel(provider.kind, id)) continue;
    map[key] = { registeredAt: Date.now(), verified: false };
    added++;
  }
  if (added) saveModelOverrides(map);
  return added;
}

/** Every pickable model: built-ins for the provider kind + user registrations. */
function listModelsForProvider(provider) {
  const seen = new Map();
  for (const m of builtinModelsForKind(provider.kind)) seen.set(normalizeModelId(m.id), m.id);

  const overrides = loadModelOverrides();
  const prefix = provider.id + "::";
  for (const key of Object.keys(overrides)) {
    if (key.startsWith(prefix)) {
      const mid = key.slice(prefix.length);
      if (!seen.has(normalizeModelId(mid))) seen.set(normalizeModelId(mid), mid);
    }
  }

  let ids = Array.from(seen.values());

  // Models the vendor's GET /models actually returned go first; built-ins it
  // no longer lists sink to the bottom and carry `unlisted` for the UI.
  const available = Array.isArray(provider.availableModels) ? provider.availableModels : [];
  const listed = new Set(available.map((x) => normalizeModelId(String(x))));
  if (listed.size) {
    const confirmed = ids.filter((id) => listed.has(normalizeModelId(id)));
    const rest = ids.filter((id) => !listed.has(normalizeModelId(id)));
    ids = [...confirmed, ...rest];
  }

  return ids.map((id) => {
    const model = resolveModel(provider, id);
    if (listed.size) model.unlisted = !listed.has(normalizeModelId(id));
    return model;
  });
}

/** All (provider, model) pairs across every enabled provider — the picker source. */
function listAllModelChoices() {
  const out = [];
  for (const provider of getEnabledProviders()) {
    for (const model of listModelsForProvider(provider)) {
      out.push({ provider, model, ref: makeModelRef(provider.id, model.id) });
    }
  }
  return out;
}

/**
 * Default translation model: favour models whose names read as the small /
 * fast tier, since Lingua no longer knows prices. Default assistant model:
 * the largest context available.
 */
/** Embedding / speech / image / moderation endpoints are not chat models. */
function isNonChatModelId(id) {
  return /embed|embedding|bge-|rerank|whisper|tts|speech|transcribe|audio|moderation|dall-e|gpt-image|imagen|veo|sora|lyria|realtime|codex-mini|deep-research/i.test(
    String(id || "")
  );
}

function pickDefaultModels() {
  const all = listAllModelChoices();
  if (!all.length) return { translate: null, chat: null };

  // Prefer models the provider actually lists, and skip non-chat endpoints —
  // a 404 for "text-embedding-3-small" on /chat/completions was easy to hit.
  const chat = all.filter((c) => !isNonChatModelId(c.model.id));
  const pool = chat.length ? chat : all;
  const listed = pool.filter((c) => c.model.unlisted !== true);
  const choices = listed.length ? listed : pool;

  const cheapScore = (c) => {
    const id = String(c.model.id || "").toLowerCase();
    if (/nano|mini|flash|haiku|lite|small|air/.test(id)) return 1;
    if (/reasoner|pro|opus|sonnet|large|max|ultra/.test(id)) return 3;
    return 2;
  };

  const cheap = [...choices].sort((a, b) => cheapScore(a) - cheapScore(b))[0];
  const capable =
    [...choices].sort((a, b) => (b.model.ctx || 0) - (a.model.ctx || 0))[0] || cheap;

  return { translate: cheap ? cheap.ref : null, chat: capable ? capable.ref : null };
}

/* ------------------------------------------------------------------ */
/* Translation targets                                                 */
/* ------------------------------------------------------------------ */

/**
 * Load targets, migrating built-ins to the current prompt revision.
 *
 * A built-in prompt is rewritten when its `promptVersion` is behind AND the
 * text still looks like one of our own stock prompts. A prompt the user
 * rewrote by hand is never replaced — that would be silent data loss. A label
 * the user chose is kept; only the stock labels are refreshed.
 */
function loadTargets() {
  const stored = Store.read(Store.KEYS.targets, null);

  if (Array.isArray(stored) && stored.length) {
    const defaults = builtinTargets();
    let changed = false;

    const migrated = stored.map((target) => {
      const def = defaults.find((d) => d.id === target.id);
      if (!def) return target;

      const stalePrompt = target.promptVersion !== def.promptVersion;
      const stockPrompt = looksLikeStockPrompt(target.prompt);
      const stockName = !target.name || LEGACY_TARGET_NAMES.has(target.name);
      const needsLock = def.locked === true && (target.locked !== true || target.enabled === false);
      if (!stalePrompt && !stockName && !needsLock) return target;

      changed = true;
      return {
        ...target,
        name: stockName ? def.name : target.name,
        prompt: stalePrompt && stockPrompt ? def.prompt : target.prompt,
        promptVersion: def.promptVersion,
        builtin: true,
        ...(def.locked ? { locked: true, enabled: true } : {}),
      };
    });

    if (changed) Store.write(Store.KEYS.targets, migrated);
    return migrated;
  }

  const seed = builtinTargets();
  Store.write(Store.KEYS.targets, seed);
  return seed;
}

/** Prompts this plugin shipped in an earlier revision. */
const STOCK_TARGET_PROMPTS = [
  "把用户给你的内容在中英文之间互译",
  "把下面的内容翻译成 {{targetLang}}",
  "Translate the user's text into {{targetLang}}",
  "Translate the user's text into",
];

function looksLikeStockPrompt(prompt) {
  const text = String(prompt || "").trim();
  if (!text) return true;
  return STOCK_TARGET_PROMPTS.some((marker) => text.startsWith(marker) || text.includes(marker));
}

function saveTargets(list) {
  Store.write(Store.KEYS.targets, Array.isArray(list) ? list : []);
}

function getTarget(id) {
  return loadTargets().find((t) => t.id === id) || null;
}

/** Targets the user has not switched off. A missing flag means enabled.
 *  A locked target is always available, whatever the stored flag says. */
function enabledTargets() {
  return loadTargets().filter((t) => t.locked === true || t.enabled !== false);
}

/** Substitute placeholders like {{targetLang}} in a target prompt. */
function fillTargetPrompt(prompt, vars) {
  return String(prompt || "").replace(/\{\{\s*(\w+)\s*\}\}/g, (m, key) => {
    const v = vars && vars[key];
    return v == null ? m : String(v);
  });
}

/* ------------------------------------------------------------------ */
/* Chat conversations                                                  */
/* ------------------------------------------------------------------ */

function loadChats() {
  const v = Store.read(Store.KEYS.chats, null);
  if (isPlainObject(v) && Array.isArray(v.conversations)) return v;
  return { conversations: [], activeId: null };
}

function saveChats(state) {
  Store.write(Store.KEYS.chats, state);
}

function createConversation(patch) {
  const now = Date.now();
  return {
    id: uuid(),
    title: "",
    createdAt: now,
    updatedAt: now,
    modelRef: null,
    reasoningEffort: "auto",
    messages: [],
    cost: 0,
    requests: 0,
    lastPromptTokens: 0,
    ...(patch || {}),
  };
}

/* ------------------------------------------------------------------ */
/* First-run locale detection                                          */
/* ------------------------------------------------------------------ */

/**
 * Detect the user's language exactly once. After `localeDetected` is set,
 * this never runs again — that is what stops the plugin from fighting a
 * user who deliberately picked another language.
 */
function detectAndFreezeLocale() {
  const settings = getSettings();
  if (settings.localeDetected) return settings.uiLocale;

  const candidates = [];

  try {
    const discordLocale =
      getPath(BdApi.Webpack.getStore?.("LocaleStore"), "locale") ||
      getPath(BdApi.Webpack.getStore?.("UserStore"), "getLocale");
    if (typeof discordLocale === "string") candidates.push({ value: discordLocale, source: "discord" });
  } catch {
    /* ignore */
  }

  try {
    if (navigator && navigator.language) candidates.push({ value: navigator.language, source: "system" });
  } catch {
    /* ignore */
  }

  let picked = "en";
  let source = "fallback";
  for (const candidate of candidates) {
    const normalized = normalizeUiLocale(candidate.value);
    if (normalized) {
      picked = normalized;
      source = candidate.source;
      break;
    }
  }

  Log.info(`locale detected: ${picked} (from ${source})`);
  saveSettings({ uiLocale: picked, localeDetected: true });
  return picked;
}

function normalizeUiLocale(raw) {
  const s = String(raw || "").trim();
  if (!s) return null;

  const direct = SUPPORTED_UI_LOCALES.find((l) => l.toLowerCase() === s.toLowerCase());
  if (direct) return direct;

  const lang = s.split(/[-_]/)[0].toLowerCase();
  const region = s.split(/[-_]/)[1] ? s.split(/[-_]/)[1].toUpperCase() : "";

  if (lang === "zh") {
    if (region === "TW" || region === "HK" || region === "MO") return "zh-TW";
    return "zh-CN";
  }
  if (lang === "pt") return "pt-BR";

  const byLang = SUPPORTED_UI_LOCALES.find((l) => l.split("-")[0].toLowerCase() === lang);
  return byLang || null;
}

/**
 * Other people's messages are translated into the reader's own language.
 * This is a separate setting from the outgoing target on purpose: a Chinese
 * user reading English messages wants them in Chinese, while writing to an
 * English speaker wants English out. One value cannot serve both.
 */
function ensureIncomingTargetLang() {
  const settings = getSettings();
  const current = settings.translate && settings.translate.incomingTargetLang;
  if (current) return current;

  const detected = defaultTargetLang();
  saveSettings({ translate: { incomingTargetLang: detected } });
  Log.info("incoming translation target set to", detected);
  return detected;
}

/** Effective language for translating messages from other people. */
function incomingTargetLang() {
  const settings = getSettings();
  return (settings.translate && settings.translate.incomingTargetLang) || defaultTargetLang();
}

/** The language a user of this client most likely wants translations in. */
function defaultTargetLang() {  const locale = uiLocale();
  if (LANGUAGE_CODES.includes(locale)) return locale;
  const base = String(locale || "").split("-")[0];
  if (LANGUAGE_CODES.includes(base)) return base;
  return "en";
}

/**
 * Point the translation target at the user's own language, once.
 *
 * Run at startup. The flag is written on the first pass, so a later manual
 * choice is never overwritten — the same rule the UI locale follows.
 */
function ensureTargetLangDefault() {
  const settings = getSettings();
  if (settings.translate && settings.translate.targetLangDetected) return settings.translate.targetLang;

  // Never clobber a choice the user already made. Only the historical
  // default ("en") is treated as "not chosen yet".
  const current = settings.translate && settings.translate.targetLang;
  if (current && current !== "en") {
    saveSettings({ translate: { targetLangDetected: true } });
    return current;
  }

  const detected = defaultTargetLang();
  saveSettings({ translate: { targetLang: detected, targetLangDetected: true } });
  Log.info("default translation target set to", detected);
  return detected;
}

/** Effective UI locale: the frozen user choice, never re-detected. */
function uiLocale() {  const settings = getSettings();
  if (settings.uiLocale) return settings.uiLocale;
  return detectAndFreezeLocale() || "en";
}
