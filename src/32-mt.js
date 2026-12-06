/* ------------------------------------------------------------------
 * Lingua — machine translation engines
 *
 * Cost model: these are free or self-hosted engines, so nothing here is
 * booked in the billing ledger — only AI calls cost money and only they
 * are metered.
 *
 * When machine translation is switched on, every translation path uses
 * these engines and the AI translation surfaces are disabled.
 * ------------------------------------------------------------------ */

/** Free engines cap request size; MyMemory truncates at 500 characters. */
const MT_CHUNK_SIZE = 450;

const MT_ENGINES = [
  { id: "mymemory", name: "MyMemory (free, no key)", needsKey: false, docs: "free tier, daily quota" },
  { id: "libretranslate", name: "LibreTranslate (free, self-hostable)", needsKey: false, docs: "public or own instance" },
  { id: "google-free", name: "Google Translate (free endpoint, blocked on some networks)", needsKey: false, docs: "no key required" },
];

function mtConfig() {
  const settings = getSettings();
  return {
    enabled: false,
    engine: "mymemory",
    libreEndpoint: "https://libretranslate.com",
    libreKey: "",
    email: "",
    ...(settings.mt || {}),
  };
}

/** Free engines, in the order tried when the configured one fails. */
const MT_ENGINE_ORDER = ["mymemory", "libretranslate", "google-free"];

function engineOrder(preferred) {
  const first = MT_ENGINES.some((e) => e.id === preferred) ? preferred : MT_ENGINE_ORDER[0];
  return [first, ...MT_ENGINE_ORDER.filter((id) => id !== first)];
}

function mtIsEnabled() {
  return !!mtConfig().enabled;
}

function mtEngineLabel(id) {
  const engine = MT_ENGINES.find((e) => e.id === id);
  return engine ? engine.name : id;
}

/** Our BCP-47 codes -> whatever the engine expects. */
function mtLang(code, engineId) {
  const raw = String(code || "auto");
  const lower = raw.toLowerCase();

  if (engineId === "libretranslate") {
    if (lower.startsWith("zh-tw") || lower.startsWith("zh-hk")) return "zh-Hant";
    if (lower.startsWith("zh")) return "zh";
    return lower.split("-")[0];
  }

  if (engineId === "mymemory") {
    if (lower === "auto") return "";
    if (lower.startsWith("zh-tw")) return "zh-TW";
    if (lower.startsWith("zh")) return "zh-CN";
    return lower.split("-")[0];
  }

  // google-free accepts BCP-47 directly
  return raw;
}

/** Guess a concrete source language when the engine cannot auto-detect. */
function guessSourceLang(text) {
  const cjk = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/.test(text);
  if (cjk) return uiLocale() === "zh-TW" ? "zh-TW" : "zh-CN";
  return "en";
}

async function mtFetch(url, init) {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    try {
      controller.abort();
    } catch {
      /* ignore */
    }
  }, 9000);
  const options = { ...(init || {}), signal: controller.signal };
  try {
    try {
      return await fetch(url, options);
    } catch (err) {
      if (hasBdFetch()) return await BdApi.Net.fetch(url, options);
      throw err;
    }
  } finally {
    clearTimeout(timer);
  }
}

function mtEndpointFailure(status, body) {
  const err = new Error(`MT HTTP ${status}${body ? ": " + String(body).slice(0, 120) : ""}`);
  err.mt = true;
  return err;
}

const MT = {
  async googleFree(text, from, to) {
    const url =
      "https://translate.googleapis.com/translate_a/single?client=gtx&dt=t" +
      `&sl=${encodeURIComponent(from === "auto" ? "auto" : from)}` +
      `&tl=${encodeURIComponent(to)}` +
      `&q=${encodeURIComponent(text)}`;
    const res = await mtFetch(url, { method: "GET" });
    const body = await readBodyText(res);
    if (!res.ok) throw mtEndpointFailure(res.status, body);
    const data = safeJsonParse(body, null);
    const parts = data && data[0];
    if (!Array.isArray(parts)) throw new Error("MT empty response");
    return parts.map((p) => (p && p[0]) || "").join("");
  },

  async myMemory(text, from, to) {
    const source = from === "auto" ? guessSourceLang(text) : from;
    const cfg = mtConfig();
    // An email raises the anonymous limit from 5k to 50k characters a day.
    const email = cfg.email ? `&de=${encodeURIComponent(cfg.email)}` : "";
    const url =
      "https://api.mymemory.translated.net/get?q=" +
      encodeURIComponent(text.slice(0, 500)) +
      `&langpair=${encodeURIComponent(source)}|${encodeURIComponent(to)}` +
      email;
    const res = await mtFetch(url, { method: "GET" });
    const body = await readBodyText(res);
    if (!res.ok) throw mtEndpointFailure(res.status, body);
    const data = safeJsonParse(body, null);
    if (!data) throw new Error("MT empty response");

    // MyMemory reports quota exhaustion with HTTP 200 and a non-200
    // responseStatus, sometimes stuffing the warning into translatedText.
    // Without this check the "translation" is the warning text itself.
    const status = Number(data.responseStatus);
    if (Number.isFinite(status) && status !== 200) {
      throw new Error(`MT ${status}${data.responseDetails ? ": " + String(data.responseDetails).slice(0, 140) : ""}`);
    }

    const translated = data.responseData && data.responseData.translatedText;
    if (!translated) throw new Error("MT empty response");
    if (/MYMEMORY WARNING/i.test(translated)) {
      throw new Error("MT quota: " + String(translated).slice(0, 140));
    }
    return translated;
  },

  async libreTranslate(text, from, to) {
    const cfg = mtConfig();
    const base = String(cfg.libreEndpoint || "https://libretranslate.com").replace(/\/+$/, "");
    const payload = {
      q: text,
      source: from === "auto" ? "auto" : mtLang(from, "libretranslate"),
      target: mtLang(to, "libretranslate"),
      format: "text",
    };
    if (cfg.libreKey) payload.api_key = cfg.libreKey;
    const res = await mtFetch(`${base}/translate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = await readBodyText(res);
    if (!res.ok) throw mtEndpointFailure(res.status, body);
    const data = safeJsonParse(body, null);
    if (!data || !data.translatedText) throw new Error("MT empty response");
    return data.translatedText;
  },

  /**
   * Translate with whichever engine is configured. Throws on failure.
   *
   * Long text is split first: every free engine caps the request size
   * (MyMemory truncates at 500 characters), and a message longer than that
   * used to come back half-translated.
   */
  async translate(text, from, to) {
    const input = String(text || "");
    if (!input.trim()) return "";

    if (input.length <= MT_CHUNK_SIZE) return this.withFallback(input, from, to);

    const out = [];
    for (const part of splitForMT(input, MT_CHUNK_SIZE)) {
      out.push(await this.withFallback(part, from, to));
    }
    return out.join("");
  },

  /**
   * Try the configured engine, then the other free ones.
   *
   * None of these engines is unlimited — MyMemory allows 5k characters a day
   * anonymously and a public LibreTranslate instance rate-limits quickly — so
   * a quota error on one should not mean "translation is broken".
   */
  async withFallback(text, from, to) {
    const order = engineOrder(mtConfig().engine);
    let lastError = null;

    for (let i = 0; i < order.length; i++) {
      const engine = order[i];
      const started = Date.now();
      try {
        const out = await this.byEngine(engine, text, from, to);
        Log.debug(`mt engine=${engine} ok chars=${text.length} ${Date.now() - started}ms`);
        return out;
      } catch (err) {
        lastError = err;
        const ms = Date.now() - started;
        if (i < order.length - 1) {
          Log.warn(`mt engine=${engine} failed ${ms}ms, trying next: ${err.message || String(err)}`);
        } else {
          Log.warn(`mt engine=${engine} failed ${ms}ms (last engine): ${err.message || String(err)}`);
        }
      }
    }
    throw lastError || new Error("MT failed");
  },

  async byEngine(engine, text, from, to) {
    switch (engine) {
      case "libretranslate":
        return this.libreTranslate(text, from, to);
      case "google-free":
        return this.googleFree(text, from, to);
      case "mymemory":
      default:
        return this.myMemory(text, from, to);
    }
  },

  async testEngine() {
    const sample = uiLocale().startsWith("zh") ? "你好世界" : "hello world";
    const target = uiLocale().startsWith("zh") ? "en" : "zh-CN";
    const started = Date.now();
    const out = await this.translate(sample, "auto", target);
    return { ok: true, out, ms: Date.now() - started };
  },
};

/**
 * Split text into engine-sized pieces, preferring sentence boundaries so a
 * chunk does not end mid-word or mid-sentence.
 */
function splitForMT(text, size) {
  const input = String(text || "");
  const limit = clamp(size || MT_CHUNK_SIZE, 80, 2000);
  if (input.length <= limit) return [input];

  const parts = [];
  let rest = input;

  while (rest.length > limit) {
    let cut = rest.lastIndexOf("\n", limit);
    if (cut < limit * 0.5) cut = rest.lastIndexOf(". ", limit);
    if (cut < limit * 0.5) cut = rest.lastIndexOf("。", limit);
    if (cut < limit * 0.5) cut = rest.lastIndexOf(" ", limit);
    if (cut < limit * 0.5) cut = limit;
    cut += 1;
    // Never cut inside a [[n]] placeholder: the halves would be untranslatable
    // and the protected fragment would be lost.
    const before = rest.slice(0, cut);
    const open = before.lastIndexOf("[[");
    const close = before.lastIndexOf("]]");
    if (open > close) {
      const after = rest.indexOf("]]", open);
      if (after >= 0 && after + 2 > cut) cut = after + 2;
    }
    parts.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  if (rest) parts.push(rest);
  return parts;
}

/**
 * Back-translation: "what would this look like through a machine
 * translator". Always machine, never AI, in both modes — that is the point
 * of the feature. `from` is the language the shown text is in, `to` is the
 * user's own language.
 */
async function machineBackTranslation(text, from, to) {
  const source = from && from !== "auto" ? from : "auto";
  return MT.translate(text, source, to || uiLocale());
}
