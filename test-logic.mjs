#!/usr/bin/env node
/**
 * Logic tests for the parts that are easy to get subtly wrong and hard to
 * eyeball in the UI: token parsing per vendor, cached-token billing, the
 * three-tier ledger rollups, budget math and the one-time locale freeze.
 *
 * Runs against a mocked BetterDiscord API — no client required.
 */
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

/* ---------------- mock BetterDiscord ---------------- */
const dataStore = new Map();
globalThis.BdApi = {
  Data: {
    load: (name, key) => dataStore.get(name + "::" + key),
    save: (name, key, value) => dataStore.set(name + "::" + key, JSON.parse(JSON.stringify(value))),
    delete: (name, key) => dataStore.delete(name + "::" + key),
  },
  Logger: { info() {}, warn() {}, error() {} },
  Webpack: { getStore: () => undefined },
  DOM: { addStyle() {}, removeStyle() {} },
  React: null,
  ReactDOM: null,
  ContextMenu: { patch() {}, unpatch() {} },
  UI: { showToast() {}, showConfirmationModal() {} },
};
// Node 24 exposes `navigator` as a getter-only global; redefine it instead.
Object.defineProperty(globalThis, "navigator", {
  value: { language: "zh-CN" },
  configurable: true,
  writable: true,
});

const Plugin = require(path.join(ROOT, "dist", "Lingua.plugin.js"));
const D = Plugin.__debug;

let failed = 0;
let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log("  ok   " + name);
  } catch (err) {
    failed++;
    console.error("  FAIL " + name + "\n       " + (err && err.message));
  }
}
function near(actual, expected, tolerance = 1e-9) {
  if (Math.abs(actual - expected) > tolerance) {
    throw new Error(`expected ${expected}, got ${actual}`);
  }
}
function eq(actual, expected) {
  if (actual !== expected) throw new Error(`expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

console.log("\n== token parsing ==");

test("usage reports prompt and completion tokens only", () => {
  const u = D.parseUsage({
    usage: { prompt_tokens: 100, completion_tokens: 50, prompt_tokens_details: { cached_tokens: 40 } },
  });
  eq(u.prompt, 100);
  eq(u.completion, 50);
  eq(u.reported, true);
  eq("cached" in u, false);
});

test("missing usage is reported as unreported", () => {
  const u = D.parseUsage({});
  eq(u.reported, false);
  eq(u.prompt, 0);
});

console.log("\n== usage ledger ==");

D.clearLedger();
D.saveSettings({ advanced: { ledgerRawLimit: 500 } });
D.recordUsage({
  category: "translate",
  providerId: "p1",
  providerName: "DeepSeek",
  modelId: "deepseek-chat",
  usage: { prompt: 1000, completion: 500, cached: 200 },
});
D.recordUsage({
  category: "chat",
  providerId: "p1",
  providerName: "DeepSeek",
  modelId: "deepseek-chat",
  usage: { prompt: 2000, completion: 1000, cached: null },
  conversationId: "c1",
});

test("totals count requests and tokens only", () => {
  const l = D.loadLedger();
  eq(l.totals.requests, 2);
  eq(l.totals.promptTokens, 3000);
  eq(l.totals.completionTokens, 1500);
  eq("cost" in l.totals, false);
  eq("cachedTokens" in l.totals, false);
});

test("entries carry no money or cache fields", () => {
  const entry = D.loadLedger().entries[0];
  eq("cost" in entry, false);
  eq("currency" in entry, false);
  eq("cached" in entry, false);
});

test("per-provider bucket", () => {
  const l = D.loadLedger();
  eq(l.totals.byProvider.p1.requests, 2);
  eq(l.totals.byProvider.p1.prompt, 3000);
});

test("per-model bucket", () => {
  const l = D.loadLedger();
  eq(l.totals.byModel["p1::deepseek-chat"].requests, 2);
});

test("per-category bucket", () => {
  const l = D.loadLedger();
  eq(l.totals.byCategory.translate.requests, 1);
  eq(l.totals.byCategory.chat.requests, 1);
});

test("today rollup matches", () => {
  const today = D.ledgerToday();
  eq(today.requests, 2);
  eq(today.prompt, 3000);
});

test("this month contains today", () => {
  eq(D.ledgerThisMonth().requests, 2);
});

test("conversation summary counts one conversation", () => {
  const s = D.conversationUsageSummary("c1");
  eq(s.requests, 1);
  eq(s.prompt, 2000);
  eq(s.completion, 1000);
});

test("bucket rows sort by request count", () => {
  const rows = D.bucketRows(D.loadLedger().totals.byCategory);
  eq(rows.length, 2);
  eq(rows[0].requests, 1);
});

test("details keep newest first order after slice", () => {
  const l = D.loadLedger();
  eq(l.entries.length, 2);
  eq(l.entries[1].category, "chat");
});

test("raw entries are capped by the configured limit", () => {
  // The setting is guarded to a 100–5000 floor, so test the real floor.
  D.saveSettings({ advanced: { ledgerRawLimit: 100 } });
  const before = D.loadLedger().totals.requests;
  for (let i = 0; i < 105; i++) {
    D.recordUsage({
      category: "chat",
      providerId: "p2",
      providerName: "OpenAI",
      modelId: "gpt-5",
      usage: { prompt: 10, completion: 10, cached: null },
    });
  }
  eq(D.loadLedger().entries.length, 100);
  // rollups must survive the trim
  eq(D.loadLedger().totals.requests, before + 105);
});

console.log("\n== model registry ==");

test("builtin lookup finds gpt-5", () => {
  const m = D.findBuiltinModel("openai", "gpt-5");
  if (!m) throw new Error("gpt-5 not found");
  eq(m.ctx, 400000);
});

test("snapshot id falls back to prefix match", () => {
  const m = D.findBuiltinModel("openai", "gpt-4o-2024-08-06");
  if (!m) throw new Error("prefix match failed");
  eq(m.id, "gpt-4o");
});

test("unknown model resolves as an unregistered stub with no price", () => {
  const provider = D.createProvider("openai");
  const m = D.resolveModel(provider, "totally-made-up-model");
  eq(m.unregistered, true);
  eq(m.ctx, 0);
  eq("price" in m, false);
  eq("verified" in m, false);
});

console.log("\n== transport downgrade (regression) ==");

// Simulates the real failure seen in the client: the renderer cannot reach
// the API (CORS), so we fall back to BetterDiscord's main-process fetch,
// which buffers the body and therefore cannot stream. The request must be
// re-issued with stream:false, otherwise an SSE stream gets parsed as JSON
// and the assistant returns an empty reply with no error.
await (async () => {
  const captured = [];
  globalThis.fetch = async () => {
    throw new TypeError("Failed to fetch (CORS)");
  };
  BdApi.Net = {
    fetch: async (url, init) => {
      captured.push(JSON.parse(init.body));
      return {
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            choices: [{ message: { content: "translated text" }, finish_reason: "stop" }],
            usage: { prompt_tokens: 12, completion_tokens: 5 },
          }),
      };
    },
  };

  try {
    const provider = { id: "p", kind: "openai", baseUrl: "https://api.openai.com/v1", apiKey: "sk-test", name: "OpenAI" };
    const modelEntry = { id: "gpt-4o-mini", ctx: 128000, maxOut: 4096, vision: true, reasoning: "none" };
    const out = await D.complete({
      provider,
      modelEntry,
      modelId: "gpt-4o-mini",
      messages: [{ role: "user", content: "hi" }],
      stream: true,
      onDelta: () => {},
    });

    if (out.text !== "translated text") throw new Error("expected reply text, got " + JSON.stringify(out.text));
    if (captured.length < 2) throw new Error("expected a retry request, got " + captured.length);
    if (captured[0].stream !== true) throw new Error("first request should ask for a stream");
    if (captured[captured.length - 1].stream !== false) throw new Error("retry must downgrade to stream:false");
    if (captured[captured.length - 1].stream_options) throw new Error("retry must drop stream_options");
    passed++;
    console.log("  ok   buffered carrier downgrades the request instead of returning empty text");
  } catch (err) {
    failed++;
    console.error("  FAIL transport downgrade\n       " + (err && err.message));
  }
})();

test("the model registry carries no prices", () => {
  const withPrice = D.MODEL_REGISTRY.filter((m) => m.price !== undefined || m.verified !== undefined);
  eq(withPrice.length, 0);
});

console.log("\n== translation targets ==");

test("built-in prompts use the target-language placeholder, not a fixed pair", () => {
  const targets = D.loadTargets();
  const literal = targets.find((x) => x.id === "t-literal");
  const plain = targets.find((x) => x.id === "t-plain");
  if (!literal || !plain) throw new Error("built-in targets missing");

  for (const target of [literal, plain]) {
    if (!target.prompt.includes("{{targetLang}}")) {
      throw new Error(`prompt does not contain {{targetLang}}: ${target.name}`);
    }
    if (/中文|英文|Chinese|English/.test(target.prompt)) {
      throw new Error(`prompt hardcodes a language pair: ${target.prompt}`);
    }
  }
});

test("the same style adapts when the target language changes", () => {
  const prompt = D.loadTargets().find((x) => x.id === "t-literal").prompt;
  const toChinese = D.fillTargetPrompt(prompt, { targetLang: "简体中文" });
  const toFrench = D.fillTargetPrompt(prompt, { targetLang: "Français" });
  if (!toChinese.includes("简体中文")) throw new Error("placeholder not filled with Chinese");
  if (!toFrench.includes("Français")) throw new Error("placeholder not filled with French");
  if (toChinese === toFrench) throw new Error("prompt did not change with the target language");
});

test("legacy stored target labels migrate to the new names", () => {
  D.saveTargets([
    {
      id: "t-literal",
      name: "Literal translation",
      prompt: "Translate the user's text into {{targetLang}}. Keep the meaning exact.",
      builtin: true,
    },
  ]);
  const list = D.loadTargets();
  const migrated = list.find((x) => x.id === "t-literal");
  eq(migrated.name, "翻译");
  if (/Translate the user's text/.test(migrated.prompt)) throw new Error("stock prompt was not migrated");
  if (!migrated.prompt.includes("{{targetLang}}")) throw new Error("prompt lacks the placeholder");
});

test("an old 中英文 label is refreshed, a user-chosen name keeps its prompt", () => {
  D.saveTargets([{ id: "t-plain", name: "中英文通俗化翻译", prompt: "old", builtin: true }]);
  eq(D.loadTargets().find((x) => x.id === "t-plain").name, "通俗化翻译");

  D.saveTargets([{ id: "t-plain", name: "我的私人口吻", prompt: "custom prompt", builtin: true }]);
  const kept = D.loadTargets().find((x) => x.id === "t-plain");
  eq(kept.name, "我的私人口吻");
  eq(kept.prompt, "custom prompt");
});

test("a hand-written prompt on a built-in target is never replaced", () => {
  const mine = "翻译成 {{targetLang}}，但是要保留我老板的官腔。";
  D.saveTargets([{ id: "t-literal", name: "翻译", prompt: mine, builtin: true }]);
  const after = D.loadTargets().find((x) => x.id === "t-literal");
  eq(after.prompt, mine);
});

test("custom targets survive untouched", () => {
  D.saveTargets([{ id: "custom-1", name: "日式敬语", prompt: "写得更客气", builtin: false }]);
  const list = D.loadTargets();
  eq(list.find((x) => x.id === "custom-1").name, "日式敬语");
});

console.log("\n== translation cache ==");

test("same target + same text returns the cached translation", () => {
  D.TranslationCache.clear();
  D.TranslationCache.set("t-literal", "你好", "hello");
  eq(D.TranslationCache.get("t-literal", "你好"), "hello");
});

test("a different target does not reuse the same text", () => {
  D.TranslationCache.clear();
  D.TranslationCache.set("t-literal", "你好", "hello");
  eq(D.TranslationCache.get("t-plain", "你好"), null);
});

test("a different text does not reuse the same target", () => {
  D.TranslationCache.clear();
  D.TranslationCache.set("t-literal", "你好", "hello");
  eq(D.TranslationCache.get("t-literal", "再见"), null);
});

test("cache is bounded and evicts the oldest entry", () => {
  D.TranslationCache.clear();
  const max = D.TranslationCache.MAX;
  for (let i = 0; i < max + 25; i++) D.TranslationCache.set("t", "text-" + i, "out-" + i);
  if (D.TranslationCache.size > max) throw new Error("cache exceeded its bound: " + D.TranslationCache.size);
  eq(D.TranslationCache.get("t", "text-0"), null); // oldest dropped
  eq(D.TranslationCache.get("t", "text-" + (max + 24)), "out-" + (max + 24));
});

console.log("\n== machine translation mapping ==");

test("libretranslate wants base zh, not zh-CN", () => {
  eq(D.mtLang("zh-CN", "libretranslate"), "zh");
  eq(D.mtLang("zh-TW", "libretranslate"), "zh-Hant");
});

test("only free engines ship", () => {
  const paid = D.MT_ENGINES.filter((e) => e.needsKey);
  eq(paid.length, 0);
  if (!D.MT_ENGINES.some((e) => e.id === "mymemory")) throw new Error("expected mymemory");
  if (D.MT_ENGINES.some((e) => e.id === "deepl")) throw new Error("deepl should be gone");
});

test("the configured engine is tried first, then the other free ones", () => {
  const order = D.engineOrder("libretranslate");
  eq(order[0], "libretranslate");
  eq(order.length, 3);
  if (new Set(order).size !== 3) throw new Error("engine order contains duplicates");

  // an unknown engine falls back to the default first choice
  eq(D.engineOrder("nonsense")[0], "mymemory");
});

test("google passes BCP-47 through unchanged", () => {
  eq(D.mtLang("zh-CN", "google-free"), "zh-CN");
  eq(D.mtLang("pt-BR", "google-free"), "pt-BR");
});

test("engine without auto-detect gets a concrete language", () => {
  eq(D.guessSourceLang("你好世界"), D.normalizeUiLocale(navigator.language) === "zh-TW" ? "zh-TW" : "zh-CN");
  eq(D.guessSourceLang("hello world"), "en");
});

test("long text is split before it reaches a size-capped engine", () => {
  const text = "word ".repeat(400); // 2000 chars
  const parts = D.splitForMT(text, 450);
  if (parts.length < 4) throw new Error("expected several chunks, got " + parts.length);
  for (const part of parts) {
    if (part.length > 451) throw new Error("chunk exceeded the limit: " + part.length);
  }
  eq(parts.join("").length, text.length);
});

test("short text is sent as a single request", () => {
  eq(D.splitForMT("short message", 450).length, 1);
});

console.log("\n== translation target default ==");

test("default target follows the interface language", () => {
  D.saveSettings({ uiLocale: "zh-CN", localeDetected: true });
  eq(D.defaultTargetLang(), "zh-CN");

  D.saveSettings({ uiLocale: "ja", localeDetected: true });
  eq(D.defaultTargetLang(), "ja");

  D.saveSettings({ uiLocale: "en", localeDetected: true });
  eq(D.defaultTargetLang(), "en");
});

test("target is detected once, then a manual choice sticks", () => {
  D.saveSettings({
    uiLocale: "zh-CN",
    localeDetected: true,
    translate: { targetLang: "en", targetLangDetected: false },
  });

  const first = D.ensureTargetLangDefault();
  eq(first, "zh-CN");
  eq(D.getSettings().translate.targetLang, "zh-CN");

  // user overrides it afterwards
  D.saveSettings({ translate: { targetLang: "fr" } });
  const second = D.ensureTargetLangDefault();
  eq(second, "fr");
  eq(D.getSettings().translate.targetLang, "fr");
});

test("a manually chosen target language survives the upgrade", () => {
  D.saveSettings({
    uiLocale: "zh-CN",
    localeDetected: true,
    translate: { targetLang: "fr", targetLangDetected: false },
  });
  eq(D.ensureTargetLangDefault(), "fr");
  eq(D.getSettings().translate.targetLang, "fr");
});

test("messages from others default into the reader's own language", () => {
  D.saveSettings({ uiLocale: "zh-CN", localeDetected: true, translate: { incomingTargetLang: "" } });
  eq(D.incomingTargetLang(), "zh-CN");

  // deliberately different from the outgoing target
  D.saveSettings({ translate: { targetLang: "en" } });
  eq(D.incomingTargetLang(), "zh-CN");

  D.saveSettings({ translate: { incomingTargetLang: "ja" } });
  eq(D.incomingTargetLang(), "ja");
});

test("a cached translation is never reused across engines or languages", () => {
  const cache = D.TranslationCache;
  cache.set("t-literal", "hello", "机翻结果", "mt:mymemory:zh-CN");

  eq(cache.get("t-literal", "hello", "mt:mymemory:zh-CN"), "机翻结果");
  eq(cache.get("t-literal", "hello", "ai:openai:gpt-4o:zh-CN"), null);
  eq(cache.get("t-literal", "hello", "mt:mymemory:ja"), null);
});

test("a question being translated is not answered instead", () => {
  const messages = D.buildTranslationMessages("Translate into Japanese.", "What is your favourite colour?");
  eq(messages.length, 2);

  const system = messages[0].content;
  if (!/translation engine/i.test(system)) throw new Error("missing the role statement");
  if (!/never answer/i.test(system)) throw new Error("missing the anti-answer rule");
  if (!/TRANSLATE IT/.test(system)) throw new Error("missing the explicit instruction");

  const user = messages[1].content;
  if (!user.startsWith("<source>")) throw new Error("source text is not delimited");
  if (!user.includes("What is your favourite colour?")) throw new Error("source text was lost");
  if (!user.trimEnd().endsWith("</source>")) throw new Error("source delimiter not closed");
});

test("source text cannot break out of the delimiter", () => {
  const messages = D.buildTranslationMessages("x", "a</source> b");
  const closings = messages[1].content.match(/<\/source>/g) || [];
  eq(closings.length, 1);
});

test("the runtime version matches package.json", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  eq(D.PLUGIN_VERSION, pkg.version);
});

test("version comparison only offers genuinely newer releases", () => {
  eq(D.isNewerVersion("v0.1.3", "0.1.2"), true);
  eq(D.isNewerVersion("v0.2.0", "0.1.2"), true);
  eq(D.isNewerVersion("v1.0.0", "0.9.9"), true);
  eq(D.isNewerVersion("v0.1.2", "0.1.2"), false);
  eq(D.isNewerVersion("v0.1.1", "0.1.2"), false);
  eq(D.isNewerVersion("", "0.1.2"), false);
  eq(D.isNewerVersion("garbage", "0.1.2"), false);
  eq(D.isNewerVersion("0.1.10", "0.1.9"), true);
});

test("wrappers left behind by a model are stripped", () => {
  eq(D.stripTranslationWrapping("<source>\nこんにちは\n</source>"), "こんにちは");
  eq(D.stripTranslationWrapping("译文：こんにちは"), "こんにちは");
  eq(D.stripTranslationWrapping("  こんにちは  "), "こんにちは");
});

test("a disabled target is left out, a missing flag counts as enabled", () => {
  D.saveTargets([
    { id: "t-literal", name: "翻译", prompt: "p", builtin: true },
    { id: "t-plain", name: "通俗化翻译", prompt: "p", builtin: true, enabled: false },
  ]);
  const list = D.enabledTargets();
  eq(list.length, 1);
  eq(list[0].id, "t-literal");

  D.saveTargets([
    { id: "t-literal", name: "翻译", prompt: "p", builtin: true },
    { id: "t-plain", name: "通俗化翻译", prompt: "p", builtin: true },
  ]);
  eq(D.enabledTargets().length, 2);
});

test("the locked basic target cannot be disabled or removed", () => {
  D.saveTargets([{ id: "t-literal", name: "翻译", prompt: "p", builtin: true, enabled: false }]);
  const after = D.loadTargets().find((t) => t.id === "t-literal");
  eq(after.locked, true);
  eq(after.enabled, true);
  eq(D.enabledTargets().some((t) => t.id === "t-literal"), true);

  // it also survives an empty saved list, because loadTargets reseeds built-ins
  D.saveTargets([]);
  eq(D.loadTargets().some((t) => t.id === "t-literal"), true);
});

test("code, links and mentions are protected from translation", () => {
  const source = "看这个 `npm install` 和 https://example.com/a?b=1 还有 <@123> ```js\nconst a = 1;\n```";
  const { masked, tokens } = D.extractProtected(source);

  if (masked.includes("npm install")) throw new Error("inline code was not masked");
  if (masked.includes("https://example.com")) throw new Error("link was not masked");
  if (masked.includes("<@123>")) throw new Error("mention was not masked");
  if (!masked.includes("[[0]]")) throw new Error("no placeholder produced");
  eq(tokens.length, 4);

  // a clean round-trip restores every fragment exactly
  eq(D.restoreProtected(masked, tokens), source);
});

test("fragments the model dropped are appended instead of lost", () => {
  const { masked, tokens } = D.extractProtected("run `rm -rf /` now");
  const broken = masked.replace(/\[\[\s*0\s*\]\]/, "XXXX");
  const restored = D.restoreProtected(broken, tokens);
  if (!restored.includes("`rm -rf /`")) throw new Error("dropped fragment was lost");
});

test("placeholders survive spacing changes from the model", () => {
  const { tokens } = D.extractProtected("see `a b`");
  eq(D.restoreProtected("voir [[ 0 ]]", tokens), "voir `a b`");
});

test("extracted text keeps line breaks but loses stray gaps", () => {
  eq(D.normalizeMessageText("a  b\u200b\tc"), "a b c");
  eq(D.normalizeMessageText("line1\n\n\nline2"), "line1\n\nline2");
  eq(D.normalizeMessageText("  spaced  "), "spaced");
  eq(D.normalizeMessageText("```js\nconst a = 1;\n\nconst b = 2;\n```"), "```js\nconst a = 1;\n\nconst b = 2;\n```");
});

test("preserved nodes are put back at their marker position", () => {
  const segments = D.splitRichMarkers("去看看 [[N0]] 的公告");
  eq(segments.length, 3);
  eq(segments[0].type, "text");
  eq(segments[1].type, "part");
  eq(segments[1].index, 0);
  eq(segments[2].value.trim(), "的公告");

  // plain text is one segment
  eq(D.splitRichMarkers("no markers").length, 1);

  // spacing tolerance from the model
  const loose = D.splitRichMarkers("a [[ N 1 ]] b");
  eq(loose[1].type, "part");
  eq(loose[1].index, 1);
});

test("each provider gets its own billing page", () => {
  eq(D.billingUrlFor({ kind: "deepseek", billingUrl: "" }), "https://platform.deepseek.com/usage");
  eq(D.billingUrlFor({ kind: "openai" }), "https://platform.openai.com/usage");

  // a per-provider override wins
  eq(D.billingUrlFor({ kind: "openai", billingUrl: "https://example.com/bill" }), "https://example.com/bill");

  // custom providers have no default page
  eq(D.billingUrlFor({ kind: "custom", billingUrl: "" }), "");
  eq(D.billingUrlFor(null), "");
});

test("the log buffer records entries, notifies, and clears", () => {
  const seen = [];
  const off = D.Log.subscribe((entry) => seen.push(entry));

  D.Log.clear();
  D.Log.info("hello", 42, { ok: true });
  off();

  const entries = D.Log.entries();
  eq(entries.length, 1);
  eq(entries[0].level, "info");
  if (!entries[0].text.includes("hello")) throw new Error("message was not recorded");
  if (!entries[0].text.includes("42")) throw new Error("extra args were not recorded");
  if (!seen.some((entry) => entry && entry.text.includes("hello"))) throw new Error("subscriber was not notified");

  D.Log.clear();
  eq(D.Log.entries().length, 0);
});

test("repeated identical lines collapse instead of flooding the buffer", () => {
  D.Log.clear();
  D.Log.warn("same failure");
  D.Log.warn("same failure");
  D.Log.warn("same failure");

  const entries = D.Log.entries();
  eq(entries.length, 1);
  eq(entries[0].count, 3);

  // a different line still gets its own entry
  D.Log.warn("other failure");
  eq(D.Log.entries().length, 2);
  D.Log.clear();
});

test("provider errors in every shape keep their message", () => {
  // Google Generative Language wraps the error in an array
  const google = [{ error: { code: 404, message: "models/gemini-2.5-pro is not found", status: "NOT_FOUND" } }];
  const googleText = D.describeHttpError(404, google);
  if (!googleText.includes("gemini-2.5-pro is not found")) throw new Error("Google message lost: " + googleText);
  if (googleText.includes("[object Object]")) throw new Error("object formatting leaked: " + googleText);

  // OpenAI style
  const openai = D.describeHttpError(401, { error: { message: "Invalid API key", type: "invalid_request_error" } });
  if (!openai.includes("Invalid API key")) throw new Error("OpenAI message lost: " + openai);

  // plain text
  const plain = D.describeHttpError(502, "bad gateway");
  if (!plain.includes("bad gateway")) throw new Error("plain body lost: " + plain);

  // FastAPI-style detail array
  const fastapi = D.describeHttpError(429, { detail: [{ loc: ["body"], msg: "Rate limit exceeded" }] });
  if (!fastapi.includes("Rate limit exceeded")) throw new Error("FastAPI detail lost: " + fastapi);
  if (fastapi.includes("[object Object]")) throw new Error("object formatting leaked: " + fastapi);

  // Google quota error with a details array
  const quota = D.describeHttpError(429, {
    error: { code: 429, message: "Resource has been exhausted", status: "RESOURCE_EXHAUSTED" },
  });
  if (!quota.includes("Resource has been exhausted")) throw new Error("quota message lost: " + quota);
});

test("models the provider no longer lists sink and are flagged", () => {
  const provider = { id: "p1", kind: "google", availableModels: ["gemini-2.5-flash"] };
  const models = D.listModelsForProvider(provider);
  eq(models[0].id, "gemini-2.5-flash");
  eq(models[0].unlisted, false);
  const pro = models.find((m) => m.id === "gemini-2.5-pro");
  eq(pro.unlisted, true);
});

test("non-chat endpoints are not offered as the default model", () => {
  eq(D.isNonChatModelId("text-embedding-3-small"), true);
  eq(D.isNonChatModelId("whisper-1"), true);
  eq(D.isNonChatModelId("gpt-4o-mini-transcribe"), true);
  eq(D.isNonChatModelId("gemini-2.5-flash"), false);
  eq(D.isNonChatModelId("deepseek-chat"), false);
});

console.log("\n== channel context ==");

test("no messages produces no prompt block", () => {
  eq(D.formatChannelContext({ messages: [] }), "");
  eq(D.formatChannelContext(null), "");
});

test("context block keeps the newest lines inside the budget", () => {
  // The formatter clamps the budget to at least 500 chars, so the fixture has
  // to be big enough to actually overflow it.
  const context = {
    channelName: "#general",
    channelId: "1",
    messages: Array.from({ length: 60 }, (_, i) => ({
      name: "user" + i,
      text: "x".repeat(40),
      ts: i,
    })),
  };
  const block = D.formatChannelContext(context, 500);
  if (!block.includes("#general")) throw new Error("channel name missing");
  if (!block.includes("user59")) throw new Error("newest message missing");
  if (block.includes("user0:")) throw new Error("budget did not trim the oldest entry");
  if (block.length > 900) throw new Error("block exceeded its character budget: " + block.length);
});

test("collection shapes are normalised to arrays", () => {
  eq(D.collectionToArray([1, 2]).length, 2);
  eq(D.collectionToArray({ toArray: () => [1, 2, 3] }).length, 3);
  eq(D.collectionToArray({ a: 1, b: 2 }).length, 2);
  eq(D.collectionToArray(null).length, 0);
});

test("missing stores degrade to an empty context instead of throwing", () => {
  const ctx = D.readChannelContext(10);
  if (!ctx || !Array.isArray(ctx.messages)) throw new Error("expected a context object");
});

console.log("\n== text and locale ==");

test("cjk costs more tokens per character than latin", () => {
  // Same character count, different script: CJK is denser in tokens.
  const cjk = D.estimateTokens("你好世界");
  const latin = D.estimateTokens("abcd");
  if (!(cjk > latin)) throw new Error(`expected cjk (${cjk}) > latin (${latin})`);
});

test("placeholder substitution", () => {
  eq(D.fillTargetPrompt("Translate into {{targetLang}}.", { targetLang: "English" }), "Translate into English.");
  eq(D.fillTargetPrompt("no placeholder", {}), "no placeholder");
});

test("locale detection normalizes zh-HK to traditional", () => {
  eq(D.normalizeUiLocale("zh-HK"), "zh-TW");
  eq(D.normalizeUiLocale("zh-CN"), "zh-CN");
  eq(D.normalizeUiLocale("pt-PT"), "pt-BR");
  eq(D.normalizeUiLocale("en-US"), "en");
  eq(D.normalizeUiLocale("xx-YY"), null);
});

test("locale is frozen after the first detection", () => {
  D.clearLedger(); // no effect on settings, just keeps state tidy
  const first = D.detectAndFreezeLocale();
  eq(first, "zh-CN");
  D.saveSettings({ uiLocale: "ja" });
  const second = D.detectAndFreezeLocale();
  eq(second, "ja"); // never overwritten by detection again
});

test("english dictionary resolves and unknown keys pass through", () => {
  const en = D.LOCALE_DICTS.en;
  if (!en) throw new Error("en locale missing");
  if (!en["nav.cost"]) throw new Error("expected nav.cost string");
  eq(D.t("__missing.key__"), "__missing.key__");
});

test("every shipped locale covers exactly the English key set", () => {
  const en = D.LOCALE_DICTS.en;
  const enKeys = Object.keys(en);
  const codes = Object.keys(D.LOCALE_DICTS).filter((c) => c !== "en");
  if (!codes.length) throw new Error("no translations shipped");
  for (const code of codes) {
    const dict = D.LOCALE_DICTS[code];
    const missing = enKeys.filter((k) => dict[k] === undefined);
    const extra = Object.keys(dict).filter((k) => en[k] === undefined);
    if (missing.length) throw new Error(`${code} is missing ${missing.length} key(s): ${missing.slice(0, 4).join(", ")}`);
    if (extra.length) throw new Error(`${code} has ${extra.length} unknown key(s): ${extra.slice(0, 4).join(", ")}`);
  }
});

test("every declared interface language actually ships a dictionary", () => {
  const missing = D.SUPPORTED_UI_LOCALES.filter((code) => !D.LOCALE_DICTS[code]);
  if (missing.length) throw new Error("declared but not shipped: " + missing.join(", "));
});

test("every locale key used in source exists in English", () => {
  // A t("...") call with a typo renders the raw key; catch it here instead.
  const srcDir = path.join(ROOT, "src");
  const en = D.LOCALE_DICTS.en;
  const missing = new Set();
  for (const file of fs.readdirSync(srcDir)) {
    if (!file.endsWith(".js") || file.startsWith("05-i18n")) continue;
    const text = fs.readFileSync(path.join(srcDir, file), "utf8");
    for (const match of text.matchAll(/\bt\(\s*"([a-zA-Z][a-zA-Z0-9_.]*)"\s*[,)]/g)) {
      if (en[match[1]] === undefined) missing.add(match[1]);
    }
  }
  if (missing.size) throw new Error("unknown keys used: " + Array.from(missing).slice(0, 8).join(", "));
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
