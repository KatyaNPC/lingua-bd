/* ------------------------------------------------------------------
 * Lingua — constants: provider presets, language list, built-in targets
 * ------------------------------------------------------------------ */

/**
 * Provider presets. `kind` drives the transport + usage-field parsing.
 * All of these speak the OpenAI chat-completions dialect natively
 * (Anthropic is the one exception and gets its own adapter).
 */
const PROVIDER_PRESETS = [
  {
    kind: "openai",
    name: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    auth: "bearer",
    docs: "https://platform.openai.com/docs/api-reference",
    billing: "https://platform.openai.com/usage",
  },
  {
    kind: "deepseek",
    name: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    auth: "bearer",
    docs: "https://api-docs.deepseek.com",
    billing: "https://platform.deepseek.com/usage",
  },
  {
    kind: "anthropic",
    name: "Anthropic",
    baseUrl: "https://api.anthropic.com/v1",
    auth: "x-api-key",
    native: "anthropic",
    docs: "https://platform.claude.com/docs",
    billing: "https://console.anthropic.com/settings/billing",
  },
  {
    kind: "google",
    name: "Google Gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    auth: "bearer",
    docs: "https://ai.google.dev",
    billing: "https://console.cloud.google.com/billing",
  },
  {
    kind: "xai",
    name: "xAI",
    baseUrl: "https://api.x.ai/v1",
    auth: "bearer",
    billing: "https://console.x.ai",
  },
  {
    kind: "qwen",
    name: "Alibaba Qwen",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    auth: "bearer",
    billing: "https://bailian.console.aliyun.com",
  },
  {
    kind: "moonshot",
    name: "Moonshot / Kimi",
    baseUrl: "https://api.moonshot.cn/v1",
    auth: "bearer",
    billing: "https://platform.moonshot.cn/console/info",
  },
  {
    kind: "zhipu",
    name: "Zhipu GLM",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    auth: "bearer",
    billing: "https://open.bigmodel.cn/console/overview",
  },
  {
    kind: "openrouter",
    name: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    auth: "bearer",
    relay: true,
    billing: "https://openrouter.ai/credits",
  },
  {
    kind: "custom",
    name: "Custom (OpenAI-compatible)",
    baseUrl: "",
    auth: "bearer",
    relay: true,
    billing: "",
  },
];

function getProviderPreset(kind) {
  return PROVIDER_PRESETS.find((p) => p.kind === kind) || PROVIDER_PRESETS[PROVIDER_PRESETS.length - 1];
}

/**
 * Source / target language codes offered in pickers.
 * `auto` is only valid as a source.
 */
const LANGUAGE_CODES = [
  "auto",
  "en",
  "zh-CN",
  "zh-TW",
  "ja",
  "ko",
  "ru",
  "es",
  "fr",
  "de",
  "pt",
  "pt-BR",
  "it",
  "nl",
  "pl",
  "uk",
  "tr",
  "ar",
  "he",
  "fa",
  "hi",
  "bn",
  "th",
  "vi",
  "id",
  "ms",
  "tl",
  "sv",
  "da",
  "fi",
  "no",
  "cs",
  "el",
  "hu",
  "ro",
  "bg",
  "sr",
  "hr",
  "sk",
  "ca",
];

/** UI locales that ship with translations. Others fall back to English. */
const SUPPORTED_UI_LOCALES = [
  "en",
  "zh-CN",
  "zh-TW",
  "ja",
  "ko",
  "ru",
  "es",
  "fr",
  "de",
  "pt-BR",
];

/**
 * Built-in translation targets. `name` is only a label shown on buttons;
 * `prompt` is what actually reaches the model. Users may add their own,
 * and may edit or delete these.
 */
/**
 * Built-in translation targets.
 *
 * A target describes *how* to translate, never *into which language*: the
 * destination always comes from the user's target-language setting, injected
 * through {{targetLang}}. That way changing the setting changes every style
 * at once, and no style can quietly pin itself to Chinese/English.
 */
const TARGET_PROMPT_VERSION = 2;

function builtinTargets() {
  return [
    {
      id: "t-literal",
      name: "翻译",
      prompt:
        "把下面的内容翻译成 {{targetLang}}。保持原意、语气和格式完全不变；人名、代码、emoji 和链接原样保留。只输出译文本身，不要解释、不要加引号。",
      builtin: true,
      locked: true,
      promptVersion: TARGET_PROMPT_VERSION,
    },
    {
      id: "t-plain",
      name: "通俗化翻译",
      prompt:
        "把下面的内容翻译成 {{targetLang}}，用母语者日常说话的口吻，像跟朋友讲话那样自然，避免书面腔和生硬直译。只输出译文本身，不要解释。",
      builtin: true,
      promptVersion: TARGET_PROMPT_VERSION,
    },
  ];
}

/** Default labels a built-in target may still carry from an older build. */
const LEGACY_TARGET_NAMES = new Set([
  "Literal translation",
  "Plain-language translation",
  "翻译",
  "通俗化翻译",
  "直译",
  "直译翻译",
  "白话翻译",
  "中英文翻译",
  "中英文通俗化翻译",
]);

/** Phrases the assistant is allowed to help with — shown on the chat empty state. */
const ASSISTANT_SCOPE_KEYS = [
  "scope.translate",
  "scope.explain",
  "scope.summarize",
];

/** Hard boundaries stated in the UI and enforced by the system prompt. */
const ASSISTANT_BOUNDARY_KEYS = [
  "boundary.no_actions",
  "boundary.no_credentials",
  "boundary.ai_fallible",
];
