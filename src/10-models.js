/* ------------------------------------------------------------------
 * Lingua — built-in model registry
 *
 * WHY THIS FILE EXISTS
 * Vendor `/models` endpoints return ids only. They do NOT tell you the
 * context window, the maximum output, or whether a model exposes a
 * reasoning trace. Those facts have to be carried here. Anything not
 * listed is "unregistered": the UI asks you to fill it in.
 *
 * No prices are kept. Lingua records usage (requests and tokens) and does
 * not compute costs; see 25-ledger.js.
 * ------------------------------------------------------------------ */

const MODEL_REGISTRY = [
  /* ---------------- OpenAI ---------------- */
  { id: "gpt-5", providerKind: "openai", ctx: 400000, maxOut: 128000, vision: true, reasoning: "effort" },
  { id: "gpt-5-mini", providerKind: "openai", ctx: 400000, maxOut: 128000, vision: true, reasoning: "effort" },
  { id: "gpt-5-nano", providerKind: "openai", ctx: 400000, maxOut: 128000, vision: true, reasoning: "effort" },
  { id: "gpt-4.1", providerKind: "openai", ctx: 1047576, maxOut: 32768, vision: true, reasoning: "none" },
  { id: "gpt-4.1-mini", providerKind: "openai", ctx: 1047576, maxOut: 32768, vision: true, reasoning: "none" },
  { id: "gpt-4.1-nano", providerKind: "openai", ctx: 1047576, maxOut: 32768, vision: true, reasoning: "none" },
  { id: "gpt-4o", providerKind: "openai", ctx: 128000, maxOut: 16384, vision: true, reasoning: "none" },
  { id: "gpt-4o-mini", providerKind: "openai", ctx: 128000, maxOut: 16384, vision: true, reasoning: "none" },
  { id: "o3", providerKind: "openai", ctx: 200000, maxOut: 100000, vision: true, reasoning: "effort" },
  { id: "o4-mini", providerKind: "openai", ctx: 200000, maxOut: 100000, vision: true, reasoning: "effort" },

  /* ---------------- DeepSeek ---------------- */
  { id: "deepseek-chat", providerKind: "deepseek", ctx: 128000, maxOut: 8192, vision: false, reasoning: "none" },
  { id: "deepseek-reasoner", providerKind: "deepseek", ctx: 128000, maxOut: 65536, vision: false, reasoning: "model" },

  /* ---------------- Anthropic ---------------- */
  { id: "claude-sonnet-4-5", providerKind: "anthropic", ctx: 200000, maxOut: 64000, vision: true, reasoning: "effort" },
  { id: "claude-opus-4-1", providerKind: "anthropic", ctx: 200000, maxOut: 32000, vision: true, reasoning: "effort" },
  { id: "claude-haiku-4-5", providerKind: "anthropic", ctx: 200000, maxOut: 64000, vision: true, reasoning: "effort" },

  /* ---------------- Google ---------------- */
  { id: "gemini-2.5-pro", providerKind: "google", ctx: 1048576, maxOut: 65536, vision: true, reasoning: "effort" },
  { id: "gemini-2.5-flash", providerKind: "google", ctx: 1048576, maxOut: 65536, vision: true, reasoning: "effort" },

  /* ---------------- xAI ---------------- */
  { id: "grok-4", providerKind: "xai", ctx: 256000, maxOut: 64000, vision: true, reasoning: "effort" },

  /* ---------------- Alibaba Qwen ---------------- */
  { id: "qwen-max", providerKind: "qwen", ctx: 32768, maxOut: 8192, vision: false, reasoning: "none" },
  { id: "qwen-plus", providerKind: "qwen", ctx: 131072, maxOut: 8192, vision: false, reasoning: "none" },

  /* ---------------- Moonshot ---------------- */
  { id: "kimi-k2", providerKind: "moonshot", ctx: 131072, maxOut: 8192, vision: false, reasoning: "none" },

  /* ---------------- Zhipu ---------------- */
  { id: "glm-4.6", providerKind: "zhipu", ctx: 200000, maxOut: 8192, vision: false, reasoning: "none" },
];

/** Normalized lookup key — vendors are inconsistent about case and prefixes. */
function normalizeModelId(id) {
  return String(id || "")
    .trim()
    .toLowerCase()
    .replace(/^models\//, "")
    .replace(/:free$/, "");
}

/** Look up a built-in entry by provider kind + model id. */
function findBuiltinModel(providerKind, modelId) {
  const want = normalizeModelId(modelId);
  if (!want) return null;

  const exact = MODEL_REGISTRY.find(
    (m) => m.providerKind === providerKind && normalizeModelId(m.id) === want
  );
  if (exact) return exact;

  // Same model id registered under another vendor (relays, mirrors).
  const anyVendor = MODEL_REGISTRY.find((m) => normalizeModelId(m.id) === want);
  if (anyVendor) return anyVendor;

  // Longest prefix match catches snapshot ids such as gpt-4o-2024-08-06.
  let best = null;
  for (const m of MODEL_REGISTRY) {
    const mid = normalizeModelId(m.id);
    if (want.startsWith(mid) && (!best || mid.length > normalizeModelId(best.id).length)) best = m;
  }
  return best;
}

/**
 * Build the entries rendered in the model picker for one provider:
 * built-in models for its kind + whatever the user registered by hand.
 */
function builtinModelsForKind(kind) {
  return MODEL_REGISTRY.filter((m) => m.providerKind === kind);
}

/**
 * A model entry with every field populated, so callers never have to
 * null-check. `unregistered: true` means Lingua carries no metadata for it.
 */
function makeUnknownModel(providerKind, modelId) {
  return {
    id: modelId,
    providerKind: providerKind || "custom",
    ctx: 0,
    maxOut: 0,
    vision: false,
    reasoning: "unknown",
    unregistered: true,
  };
}
