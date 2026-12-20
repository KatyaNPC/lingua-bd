/* ------------------------------------------------------------------
 * Lingua — i18n
 *
 * Lookup order: active locale -> English -> the key itself.
 * Adding a language is one file: registerLocale("xx", {...}) in src/.
 * A missing key is never fatal; it renders as the key so translators can
 * spot it immediately.
 * ------------------------------------------------------------------ */

const LOCALE_DICTS = {};

function registerLocale(code, dict) {
  if (!code || !isPlainObject(dict)) return;
  LOCALE_DICTS[code] = dict;
}

function activeLocale() {
  const picked = uiLocale();
  return LOCALE_DICTS[picked] ? picked : "en";
}

/** Translate a key. `vars` substitutes {name} placeholders. */
function t(key, vars) {
  const locale = activeLocale();
  const dict = LOCALE_DICTS[locale] || {};
  let str = dict[key];
  if (str === undefined) str = LOCALE_DICTS.en[key];
  if (str === undefined) return key;
  if (vars) {
    str = String(str).replace(/\{(\w+)\}/g, (m, k) => (vars[k] == null ? m : String(vars[k])));
  }
  return str;
}

/** Map language codes to their own display name (always native script). */
function languageLabel(code) {
  if (code === "auto") return t("lang.auto");
  const map = {
    en: "English", "zh-CN": "简体中文", "zh-TW": "繁體中文", ja: "日本語", ko: "한국어",
    ru: "Русский", es: "Español", fr: "Français", de: "Deutsch", pt: "Português",
    "pt-BR": "Português (BR)", it: "Italiano", nl: "Nederlands", pl: "Polski", uk: "Українська",
    tr: "Türkçe", ar: "العربية", he: "עברית", fa: "فارسی", hi: "हिन्दी", bn: "বাংলা",
    th: "ไทย", vi: "Tiếng Việt", id: "Bahasa Indonesia", ms: "Bahasa Melayu", tl: "Filipino",
    sv: "Svenska", da: "Dansk", fi: "Suomi", no: "Norsk", cs: "Čeština", el: "Ελληνικά",
    hu: "Magyar", ro: "Română", bg: "Български", sr: "Српски", hr: "Hrvatski", sk: "Slovenčina",
    ca: "Català",
  };
  return map[code] || code;
}

/* ------------------------------------------------------------------ */
/* English (base dictionary — every other locale overrides what it can) */
/* ------------------------------------------------------------------ */

registerLocale("en", {
  "app.name": "Lingua",
  "app.tagline": "AI translation workbench",
  "nav.cost": "Usage",
  "nav.providers": "Providers & models",
  "nav.targets": "Translation targets",
  "nav.preferences": "Preferences",
  "nav.logs": "Logs",
  "logs.intro": "Runtime log, last 1200 entries. Lengths and states only — never message text or API keys.",
  "logs.level_all": "All",
  "logs.clear": "Clear",
  "logs.copy": "Copy",
  "logs.export": "Export",
  "logs.copied": "Log copied",
  "logs.exported": "Log exported",
  "logs.empty": "No entries yet.",
  "logs.note": "Attach the exported file when reporting a problem.",
  "nav.limitations": "Known limits",
  "nav.health": "Self-check",

  "health.intro": "Every Lingua surface is injected into Discord's DOM, and all of them fail silently by design so a broken selector can never crash the client. This page reports whether each one is attached right now.",
  "health.rerun": "Check again",
  "health.repair": "Remount",
  "health.summary_ok": "Every surface is attached.",
  "health.summary_missing": "{count} surface(s) are not attached — those features stay invisible until a later check succeeds.",
  "health.bad": "MISS",
  "health.missing": "not found on the page",
  "health.in_toolbar": "in the message toolbar",
  "health.fallback_chip": "fallback chip (toolbar row not matched)",
  "health.on": "on",
  "health.off": "off",
  "health.target_pending": "not detected yet",
  "health.translate_bar": "Translation bar above the composer",
  "health.toolbar_button": "Message translate control",
  "health.context_menu": "Right-click menu entry",
  "health.dom_menu": "Popout menu fallback injection",
  "health.slate": "Composer (Slate editor) reachable",
  "health.mt": "Machine translation",
  "health.api": "API access",
  "health.target": "Translation target language",
  "health.ledger": "Usage ledger",
  "health.env": "Environment",  "health.version": "Plugin version",

  "usage.today": "Today",
  "usage.month": "This month",
  "usage.alltime": "All time",
  "usage.requests": "requests",
  "usage.tokens": "tokens",
  "usage.trend": "Last {days} days",
  "usage.by_provider": "By provider",
  "usage.by_model": "By model",
  "usage.by_category": "By activity",
  "usage.details": "Request log",
  "usage.empty": "No requests recorded yet.",
  "usage.export": "Export usage",
  "usage.import": "Import usage",
  "usage.clear": "Clear usage log",
  "usage.clear_confirm": "Delete every recorded request? Daily rollups are removed too. This cannot be undone.",
  "usage.th.time": "Time",
  "usage.th.activity": "Activity",
  "usage.th.provider": "Provider",
  "usage.th.model": "Model",
  "usage.th.in": "Input",
  "usage.th.out": "Output",

  "common.save": "Save",
  "common.saved": "Saved",
  "common.cancel": "Cancel",
  "common.delete": "Delete",
  "common.edit": "Edit",
  "common.add": "Add",
  "common.close": "Close",
  "common.confirm": "Confirm",
  "common.enable": "Enable",
  "common.none": "None",
  "common.unknown": "Unknown",
  "common.copy": "Copy",
  "common.copied": "Copied",
  "common.loading": "Loading…",
  "common.error": "Something went wrong",
  "common.retry": "Retry",
  "common.optional": "optional",
  "common.export": "Export",
  "common.import": "Import",
  "common.reset": "Reset",
  "common.test": "Test",
  "common.apply": "Apply",
  "common.required": "required",
  "common.never": "Never",
  "common.auto": "Auto",


  "providers.title": "Providers & models",
  "providers.subtitle": "Add official API keys. Lingua only accounts for official billing.",
  "providers.add": "Add provider",
  "providers.empty": "No provider yet. Add one to start translating.",
  "providers.name": "Label",
  "providers.kind": "Provider",
  "providers.base_url": "Base URL",
  "providers.api_key": "API key",
  "providers.test": "Test connection",
  "providers.testing": "Testing…",
  "providers.test_ok": "Connected — {count} models visible",
  "providers.test_timeout": "Connection timed out after {seconds}s. Check your network or proxy, and whether the base URL is right.",  "providers.test_fail": "Failed: {error}",
  "providers.fetch_models": "Discover models",
  "providers.remove": "Remove provider",
  "providers.remove_confirm": "Remove {name}? Its saved key is deleted.",
  "providers.billing": "Usage / billing",
  "providers.billing_url": "Billing page",
  "providers.billing_hint": "Opens in your browser with your own login. Nothing is read back.",
  "providers.relay_warning": "This is a relay or custom endpoint. Pricing and billing accuracy are not guaranteed by Lingua.",
  "providers.official_only": "Official endpoints only",
  "providers.key_hint": "Stored locally in BetterDiscord's plugin data, in plain text. Use a dedicated key with a spending limit.",
  "providers.ctx": "Context window",
  "providers.max_out": "Max output",
  "providers.reasoning": "Reasoning control",
  "providers.reasoning.effort": "Strength parameter",
  "providers.reasoning.model": "Separate model",
  "providers.reasoning.none": "None",
  "providers.reasoning.unknown": "Unknown",
  "providers.unlisted_model": "not listed by the provider",  "providers.unregistered": "Unregistered model",
  "providers.unregistered_hint": "The vendor returned this id but Lingua has no metadata for it. Fill in the values below so the context gauge and reasoning controls work.",
  "providers.metadata_note": "Only capability metadata is stored per model: context window, maximum output and reasoning support. No prices are kept.",
  "providers.models": "Models",
  "providers.enabled": "Enabled",
  "providers.last_check": "Last checked",
  "providers.save_model": "Save model",
  "targets.disabled": "Disabled",
  "targets.toggle_hint": "Turn this target on or off. Disabled targets do not appear when translating.",
  "targets.none_enabled": "No target is enabled.",
  "targets.locked": "fixed",
  "targets.locked_hint": "The basic translate target is always available; it cannot be edited, deleted or disabled.",

  "targets.title": "Translation targets",
  "targets.subtitle": "A target is a label plus the instruction that actually reaches the model.",
  "targets.note": "A translation target is the prompt sent to the AI, not a setting on a translation engine. The result depends on how clear and specific that prompt is, and on how the model reads it — the same target can behave differently on another model. A target only decides HOW to translate; which language you get is set by “Translate others” in the bar. Try it on a couple of messages after editing.",  "targets.add": "New target",
  "targets.empty": "No targets yet.",
  "targets.name": "Label",
  "targets.prompt": "Instruction",
  "targets.prompt_hint": "Use {{targetLang}} where the destination language should be inserted.",
  "targets.builtin": "built-in",
  "targets.delete_confirm": "Delete target “{name}”?",
  "targets.placeholder_name": "e.g. Casual translation",
  "targets.placeholder_prompt": "Translate into {{targetLang}} the way a native speaker would say it casually…",

  "prefs.title": "Preferences",
  "prefs.ui_locale": "Interface language",
  "prefs.ui_locale_hint": "Detected once on first launch, then left alone. Change it any time.",
  "bar.self": "Translate",
  "bar.self_hint": "Language your own text is translated into.",

  "bar.others": "Translate others",
  "bar.others_hint": "Language other people's messages are translated into (usually your own).",

  "bar.machine": "Machine",
  "bar.machine_hint": "Routes every translation through a machine engine and disables AI translation.",
  "bar.placeholder": "Type your text…",
  "bar.clear": "Clear",
  "bar.engine_mt": "machine",
  "bar.engine_ai": "AI",
  "bar.write_failed": "Could not write into Discord's message box",
  "bar.write_fallback": "written without editor state — press End then a space if the send button stays disabled",


  "api.title": "API access",  "api.disabled": "Disable API access",
  "api.disabled_hint": "No request is sent to any API provider while this is on. Machine translation keeps working.",
  "api.disabled_error": "API access is disabled. Turn it back on in Preferences, or switch to machine translation.",
  "api.badge": "API off",

  "mt.title": "Machine translation",  "mt.enabled": "Use machine translation",
  "mt.enabled_hint": "When on, your own output and every message translation use a machine engine. AI translation is disabled.",
  "mt.engine": "Engine",
  "mt.endpoint": "LibreTranslate endpoint",
  "mt.libre_key": "LibreTranslate API key",
  "mt.test": "Test engine",
  "mt.email": "Contact email for MyMemory",
  "mt.email_hint": "Optional. MyMemory raises the anonymous limit from 5,000 to 50,000 characters a day when it has a contact address.",
  "mt.test_ok": "Machine translation works: {text}",
  "mt.note": "None of these engines is unlimited. MyMemory allows about 5,000 characters a day anonymously (50,000 with an email); a public LibreTranslate instance rate-limits quickly. When one engine is exhausted the next free one is tried automatically.",
  "prefs.translate": "Translation",
  "prefs.chat": "Assistant",
  "prefs.privacy": "Privacy",
  "prefs.advanced": "Advanced",
  "prefs.auto_send": "Translate outgoing messages automatically",
  "prefs.back_translation": "Show machine back-translation",
  "prefs.back_hint": "Re-translates your message with a literal machine engine, showing what the other side would see before your message is even sent.",
  "prefs.badge": "Hover badge on messages",
  "prefs.context_menu": "Right-click menu entries",
  "prefs.target_lang": "Default target language",
  "prefs.source_lang": "My language",
  "prefs.default_model": "Model",
  "prefs.store_text": "Store message text in history",
  "prefs.store_text_hint": "Off by default. The ledger never stores message text either way.",
  "prefs.stream_usage": "Stream usage reporting",
  "prefs.stream_usage_hint": "Some gateways reject the stream_options parameter. Auto retries without it.",
  "prefs.debug": "Debug logging",

  "chat.title": "Lingua assistant",
  "chat.new": "New conversation",
  "chat.empty_title": "Ask about language",
  "chat.empty_body": "Translate, explain what a word or phrase means, summarise a conversation, or just ask something else.",
  "chat.placeholder": "Ask anything about language…",
  "chat.send": "Send",
  "chat.stop": "Stop",
  "chat.model": "Model",
  "chat.reasoning": "Reasoning",
  "chat.context": "Context",
  "chat.no_model": "Pick a model first",
  "chat.configure_first": "Add a provider and key to start.",
  "chat.scope": "What I can help with",
  "chat.delete_confirm": "Delete this conversation?",
  "chat.rename": "Rename",
  "chat.system_note": "Scope-bound assistant",
  "chat.truncated": "Earlier messages were dropped to stay inside the context window.",
  "chat.history": "Conversations",
  "chat.untitled": "Untitled",
  "chat.reasoning_auto": "Auto",
  "chat.reasoning_low": "Low",
  "chat.reasoning_medium": "Medium",
  "chat.reasoning_high": "High",
  "chat.reasoning_unsupported": "This model has no strength control",

  "chat.context_count": "{count} channel messages",
  "chat.export": "Export conversation",
  "chat.exported": "Conversation exported",
  "chat.role_user": "You",
  "chat.role_assistant": "Lingua",
  "chat.channel_context": "Channel context",
  "chat.context_hint": "Include the most recent messages of the open channel in the request. They are sent to your AI provider.",
  "chat.context_warn_title": "Privacy notice",
  "chat.context_warn_body": "Attention: this sends the conversation straight to your API provider. Keep your privacy in mind. This notice appears only once.",

  "translate.title": "Translate",
  "translate.run": "Translate",
  "translate.running": "Translating…",
  "translate.insert": "Insert",
  "translate.send": "Translate & send",
  "translate.back": "Machine back-translation",
  "translate.back_note": "What the other side would see if a machine translator read your message.",
  "translate.empty": "Type a message first",
  "translate.cloned_hint": "Restore the original to use it",
  "translate.cloned_toast": "Mentions inside a translation are not clickable — cancel the translation to use them.",
  "translate.same_language": "This text is already in the target language",
  "translate.failed": "Translation failed: {error}",
  "translate.style": "Style",
  "translate.more": "More…",

  "menu.translate": "Translate",
  "menu.translate_selection": "Translate selection",  "menu.translate_message": "Translate message",
  "menu.restore": "Show original",
  "menu.translate_plain": "Translate (plain language)",
  "menu.ask_ai": "Ask Lingua AI",
  "menu.open_console": "Lingua console",
  "menu.describe_image": "Describe this image",
  "menu.retranslate_short": "re-translate",  "menu.retranslate": "Retranslate",

  "disclaimer.ai_may_be_wrong": "AI can be wrong. Check anything important.",

  "scope.translate": "Translate between languages, with tone and slang intact",
  "scope.explain": "Explain meaning, idioms, sarcasm and other expressions",
  "scope.summarize": "Summarise a conversation",

  "boundary.no_actions": "It cannot operate your computer, send messages, or click anything.",
  "boundary.no_credentials": "It will not ask for passwords or API keys.",
  "boundary.ai_fallible": "It can be confidently wrong.",

  "limits.title": "Known limits",
  "limits.intro": "These are real constraints, not disclaimers. If a feature is listed here as unsupported, it is genuinely unsupported.",
  "limits.usage": "Lingua counts requests and tokens; it does not price them. A cost figure derived from a local rate table was never the invoice, and it went wrong the moment two vendors billed in different currencies, so it was removed entirely.",
  "limits.relay": "Relay and third-party endpoints may misreport usage or rename models. Lingua warns but does not compensate.",
  "limits.cache": "Cache-hit counts are only shown when the vendor actually reports them. Absence is shown as absence, never as zero.",
  "limits.reasoning": "Reasoning strength is not a universal parameter. Models without it show no control instead of a dead slider.",
  "limits.usage_stream": "Some gateways reject stream_options. Lingua retries once without it; if usage still does not arrive, the request is recorded as estimated.",
  "limits.context": "Context window sizes come from the registry. An unregistered model reports 0 until you fill it in.",
  "limits.dom": "The in-chat toolbar and hover badge are injected into Discord's DOM and can break after a client update. The console and the context menu are not affected.",
  "limits.tos": "Client modifications sit in a grey area of Discord's Terms of Service. This plugin is used at your own risk.",
  "limits.keys": "API keys are stored in plain text in BetterDiscord's plugin data. There is no OS keychain integration available to plugins.",
  "limits.channel_context": "Channel context only contains messages Discord has already loaded, so older history is missing. It is off by default; whatever is included is sent to your AI provider.",
  "limits.mt_privacy": "Machine translation is not local. Every message translated this way is sent to the engine you selected — MyMemory or a public LibreTranslate instance — so the text leaves your machine. Only a self-hosted LibreTranslate keeps it on your own network.",
  "limits.locales": "Interface translations are community-maintained. Unlisted languages fall back to English.",
  "update.title": "A new version is available",
  "update.body": "You are on {current}. The latest release is {latest}.",
  "update.download": "Open releases",
  "update.ignore": "Ignore this version",
  "common.later": "Later",
  "update.up_to_date": "Version {version} is up to date.",
  "update.ignored": "Version {version} is ignored until a newer one appears.",
  "update.check_failed": "Could not reach GitHub to check for updates.",
  "prefs.check_updates": "Check for new versions at startup",
  "prefs.check_updates_hint": "One request to GitHub per start. Nothing is downloaded or installed automatically.",
  "prefs.check_now": "Check now",

  "lang.auto": "Detect automatically",

  "toast.saved": "Saved",
  "toast.failed": "Failed: {error}",
});
