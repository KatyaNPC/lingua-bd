/* ------------------------------------------------------------------
 * Lingua — Discord hooks
 *
 * Three surfaces, deliberately small:
 *
 *   hover        one chip: translate with the default target
 *   right-click  the native Discord menu, with a single "translate message"
 *                entry that opens a style picker
 *   in place     the message body is replaced by the translation and can be
 *                restored from an inline ✕, the hover chip, or the menu
 *
 * Every translation is cached per (target, text), so restoring the original
 * and translating again does not bill the API a second time.
 * ------------------------------------------------------------------ */

/* ---------------- DOM helpers ---------------- */

/**
 * The body element of a message row.
 *
 * A reply row contains the referenced message's content too, and that preview
 * also carries a `message-content-*` id — and comes first in DOM order. Taking
 * the first match translated the message being replied to instead of the
 * reply itself, so pick the one whose id belongs to this row.
 */
function messageContentNode(node) {
  if (!node) return null;

  const candidates = Array.from(node.querySelectorAll('[id^="message-content-"]'));
  if (!candidates.length) return null;

  const messageId = (String(node.id || "").match(/(\d{15,25})$/) || [])[1];
  if (messageId) {
    const exact = candidates.find((el) => el.id === "message-content-" + messageId);
    if (exact) return exact;
  }

  // Fallback: skip anything living inside a reply preview.
  const outside = candidates.find(
    (el) => !el.closest('[id^="message-reply-context-"], [class*="repliedMessage_"], [class*="replyContext"]')
  );
  return outside || candidates[candidates.length - 1];
}

/**
 * Nodes that are not prose but must survive translation: mention pills
 * (including "🔒 no access" channel links), custom emoji, code blocks.
 * They become [[N0]], [[N1]] … in the text sent to the model and are put back
 * at the same position afterwards, so the pill is still clickable.
 */
const RICH_NODE_SELECTORS = [
  '[class*="mention"]',
  '[class*="Mention"]',
  'a[href^="/channels/"]',
  '[class*="emoji"]',
  '[class*="timestamp"]',
  "pre",
  "code",
  "img",
];

const LQ_OWN_SELECTOR = ".lq-inline-cancel, .lq-badge-btn, .lq-toolbar-btn, .lq-tool-btn";

/**
 * Split content into translatable text and preserved nodes.
 * @returns {{ text: string, parts: Element[] }}
 */
function extractRichContent(content) {
  const parts = [];
  let text = "";

  const matchesRich = (el) => RICH_NODE_SELECTORS.some((sel) => el.matches && el.matches(sel));

  const walk = (node) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === 3) {
        text += child.nodeValue || "";
        continue;
      }
      if (child.nodeType !== 1) continue;
      if (child.matches && child.matches(LQ_OWN_SELECTOR)) continue;
      if (matchesRich(child)) {
        const index = parts.push(child.cloneNode(true)) - 1;
        text += `[[N${index}]]`;
        continue;
      }
      walk(child);
    }
  };

  walk(content);
  return { text: normalizeRichText(text), parts };
}

/** Whitespace tidy that keeps newlines and never touches the [[Nn]] markers. */
function normalizeRichText(value) {
  return String(value || "")
    .replace(/\u200b/g, "")
    .replace(/[^\S\n]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Split a translated string into text runs and preserved-node references. */
function splitRichMarkers(text) {
  const segments = [];
  const re = /\[\[\s*N\s*(\d+)\s*\]\]/g;
  let last = 0;
  let match;
  const source = String(text || "");

  while ((match = re.exec(source))) {
    const before = source.slice(last, match.index);
    if (before) segments.push({ type: "text", value: before });
    segments.push({ type: "part", index: Number(match[1]) });
    last = match.index + match[0].length;
  }

  const rest = source.slice(last);
  if (rest) segments.push({ type: "text", value: rest });
  return segments;
}

/** Rebuild translated content from text plus the preserved nodes. */
function renderRichInto(container, translated, parts) {
  const used = new Set();

  for (const segment of splitRichMarkers(translated)) {
    if (segment.type === "text") {
      container.appendChild(document.createTextNode(segment.value));
      continue;
    }
    const node = parts[segment.index];
    if (!node) continue;
    used.add(segment.index);
    container.appendChild(markCloned(node.cloneNode(true)));
  }

  // A node the model dropped entirely is appended rather than lost.
  const missing = parts.filter((node, index) => !used.has(index));
  for (const node of missing) {
    container.appendChild(document.createTextNode(" "));
    container.appendChild(markCloned(node.cloneNode(true)));
  }
}

/**
 * A cloned mention cannot carry Discord's click handler, so it is marked:
 * muted style + tooltip before the click, one toast after it.
 */
function markCloned(node) {
  try {
    if (node.nodeType === 1) {
      node.setAttribute("data-lingua-cloned", "1");
      node.setAttribute("title", t("translate.cloned_hint"));
    }
  } catch {
    /* ignore */
  }
  return node;
}

/**
 * Parts of a message that are not prose and must never reach the model.
 * Used when only flat text is needed (for example the assistant prefill).
 */
const NON_TEXT_SELECTORS = [
  ...RICH_NODE_SELECTORS,
  ".lq-badge-btn",
  ".lq-inline-cancel",
  ".lq-toolbar-btn",
  ".lq-tool-btn",
  "svg",
];

/** Tidy extracted text without destroying line breaks (code blocks need them). */
function normalizeMessageText(value) {
  return String(value || "")
    .replace(/\u200b/g, "")
    .replace(/[^\S\n]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Plain text of a message, with our injected controls stripped out. */
function messageTextFromNode(node) {
  try {
    const content = messageContentNode(node);
    if (!content) return "";
    const clone = content.cloneNode(true);
    for (const selector of NON_TEXT_SELECTORS) {
      clone.querySelectorAll(selector).forEach((el) => el.remove());
    }
    return normalizeMessageText(clone.textContent);
  } catch {
    return "";
  }
}

/** Resolve the <li> that renders a given message id. */
function messageNodeById(messageId) {
  if (!messageId) return null;
  try {
    const content = document.getElementById("message-content-" + messageId);
    return content ? content.closest('li[id^="chat-messages-"]') : null;
  } catch {
    return null;
  }
}

function messageFromContextProps(props) {
  if (!props) return null;
  const msg = props.message || props.target || props;
  if (!msg) return null;
  const content = msg.content || (msg.message && msg.message.content) || "";
  const author = msg.author && (msg.author.globalName || msg.author.username);
  return { text: content, author: author || "", id: msg.id || "" };
}

/* ---------------- translation cache ---------------- */

/**
 * Same target + same text must never hit the API twice.
 * Session-scoped on purpose: keeping message text on disk would contradict
 * the plugin's own privacy default.
 */
const TranslationCache = {
  map: new Map(),
  MAX: 400,

  /**
   * A cached translation is only valid for the same engine and language.
   * Keying on target + text alone made a machine translation come back when
   * the user asked the AI, and vice versa.
   */
  key(targetId, text, variant) {
    return String(variant || "") + "\u001f" + String(targetId) + "\u001f" + String(text);
  },

  /** Read a cached value without touching recency. */
  peek(targetId, text, variant) {
    return this.map.get(this.key(targetId, text, variant)) || null;
  },

  get(targetId, text, variant) {
    const key = this.key(targetId, text, variant);
    if (!this.map.has(key)) return null;
    const value = this.map.get(key);
    // refresh recency
    this.map.delete(key);
    this.map.set(key, value);
    return value;
  },

  set(targetId, text, value, variant) {
    const key = this.key(targetId, text, variant);
    this.map.set(key, value);
    while (this.map.size > this.MAX) {
      const oldest = this.map.keys().next().value;
      this.map.delete(oldest);
    }
  },

  clear() {
    this.map.clear();
  },

  get size() {
    return this.map.size;
  },
};

/* ---------------- in-place translation ---------------- */

const MessageTranslation = {
  /** contentEl -> { snapshot } where snapshot holds the original nodes */
  saved: new Map(),

  content(li) {
    return messageContentNode(li);
  },

  isTranslated(li) {
    const c = this.content(li);
    return !!c && c.getAttribute("data-lingua-state") === "translated";
  },

  isBusy(li) {
    const c = this.content(li);
    return !!c && c.getAttribute("data-lingua-state") === "loading";
  },

  /**
   * Record the original nodes. They are never removed or replaced — only
   * blanked/hidden — because Discord's mentions are React components: a clone
   * looks right and does nothing when clicked, and innerHTML cannot bring the
   * handlers back.
   */
  snapshot(content) {
    const texts = [];
    const elements = [];

    for (const node of Array.from(content.childNodes)) {
      if (node.nodeType === 3) {
        texts.push({ node, value: node.nodeValue });
        continue;
      }
      if (node.nodeType !== 1) continue;
      if (node.classList && (node.classList.contains("lq-translated") || node.classList.contains("lq-inline-cancel"))) {
        continue;
      }
      elements.push({ node, display: node.style.display });
    }

    return { texts, elements };
  },

  hideOriginal(snap) {
    if (!snap) return;
    for (const item of snap.texts) item.node.nodeValue = "";
    for (const el of snap.elements) el.node.style.display = "none";
  },

  showOriginal(snap) {
    if (!snap) return;
    for (const item of snap.texts) item.node.nodeValue = item.value;
    for (const el of snap.elements) el.node.style.display = el.display || "";
  },

  clearOverlay(content) {
    content.querySelectorAll(".lq-translated, .lq-inline-cancel").forEach((el) => el.remove());
  },

  restore(li) {
    const content = this.content(li);
    if (!content) return false;
    const entry = this.saved.get(content);

    this.clearOverlay(content);
    if (entry) this.showOriginal(entry.snapshot);

    content.removeAttribute("data-lingua-state");
    content.removeAttribute("data-lingua-target");
    content.removeAttribute("data-lingua-raw");
    this.saved.delete(content);
    syncMessageBadge(li);
    return !!entry;
  },

  /** Put every translated message back — used when the plugin stops. */
  restoreAll() {
    for (const content of Array.from(this.saved.keys())) {
      try {
        const li = content.closest ? content.closest('li[id^="chat-messages-"]') : null;
        if (li) this.restore(li);
      } catch {
        /* ignore */
      }
    }
    this.saved.clear();
  },

  /** Which target produced the translation currently on screen, if any. */
  appliedTargetId(li) {
    const content = this.content(li);
    return content ? content.getAttribute("data-lingua-target") || "" : "";
  },

  /** Original text of the message, even while a translation is shown. */
  originalText(li) {
    const content = this.content(li);
    if (content && content.getAttribute("data-lingua-raw")) {
      return content.getAttribute("data-lingua-raw") || "";
    }
    return messageTextFromNode(li);
  },

  showLoading(content, entry, text) {
    this.clearOverlay(content);
    this.hideOriginal(entry.snapshot);

    const wrap = document.createElement("span");
    wrap.className = "lq-translated";
    wrap.textContent = text;
    content.appendChild(wrap);
  },

  /** Swap the visible body for `text` without destroying the original nodes. */
  apply(li, content, entry, text, target, raw, parts) {
    this.clearOverlay(content);
    this.hideOriginal(entry.snapshot);

    const wrap = document.createElement("span");
    wrap.className = "lq-translated";
    renderRichInto(wrap, text, parts || []);

    // Clicking a cloned mention has nowhere to go; say so every time instead
    // of leaving the user wondering why nothing happened.
    wrap.addEventListener(
      "click",
      (e) => {
        if (!e.target || !e.target.closest || !e.target.closest("[data-lingua-cloned]")) return;
        e.preventDefault();
        e.stopPropagation();
        LqDialog.toast(t("translate.cloned_toast"), "info");
      },
      true
    );

    content.appendChild(wrap);

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "lq-inline-cancel";
    cancel.textContent = t("common.cancel");
    cancel.title = t("menu.restore");
    cancel.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    cancel.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.restore(li);
    });
    content.appendChild(cancel);
    content.setAttribute("data-lingua-state", "translated");
    if (target) content.setAttribute("data-lingua-target", target.id);
    if (raw) content.setAttribute("data-lingua-raw", raw);

    this.saved.set(content, entry);
  },

  /**
   * @param {object} [options]
   * @param {boolean} [options.force] ignore the cache and ask again — used by
   *   "retranslate" when the shown result is wrong.
   */
  async translate(li, targetId, options) {
    const force = !!(options && options.force);
    const content = this.content(li);
    if (!content) return;
    if (this.isBusy(li)) return;

    if (this.isTranslated(li) || this.isBusy(li)) {
      this.restore(li);
      if (!targetId && !force) return;
    }

    const rich = extractRichContent(content);
    const raw = rich.text;
    if (!raw) {
      LqDialog.toast(t("translate.empty"), "warning");
      return;
    }

    const target = getTarget(targetId) || enabledTargets()[0] || loadTargets()[0];
    // Taken while the original is on screen, and never thrown away afterwards.
    const entry = { snapshot: this.snapshot(content) };
    this.saved.set(content, entry);

    // Cache hit: no request, no cost, no flash of "translating".
    const variant = translationVariant();
    const cached = force ? null : TranslationCache.get(target.id, raw, variant);
    if (cached) {
      Log.info("translate cache hit", target.id);
      this.apply(li, content, entry, cached, target, raw, rich.parts);
      syncMessageBadge(li);
      return;
    }

    content.setAttribute("data-lingua-state", "loading");
    this.showLoading(content, entry, t("translate.running"));
    syncMessageBadge(li);

    try {
      const translated = await translateMessageText(raw, target);
      if (!translated) throw new Error(t("translate.failed", { error: "empty response" }));

      // Machine engines return the input unchanged when it is already in the
      // target language. Showing an identical "translation" looks like the
      // feature is broken, so say what actually happened.
      if (translated.trim() === raw.trim()) {
        this.restore(li);
        LqDialog.toast(t("translate.same_language"), "warning");
        return;
      }

      TranslationCache.set(target.id, raw, translated, variant);
      this.apply(li, content, entry, translated, target, raw, rich.parts);
    } catch (err) {
      Log.warn("translate failed", err && err.message ? err.message : String(err));
      this.restore(li);
      LqDialog.toast(t("translate.failed", { error: err.message || String(err) }), "error");
    } finally {
      syncMessageBadge(li);
    }
  },
};

/**
 * Cache namespace: engine + destination language. Two requests may share a
 * cached translation only when both match, otherwise a machine translation
 * would be served to an AI request and vice versa.
 */
function translationVariant() {
  const settings = getSettings();
  const lang = incomingTargetLang();
  if (mtIsEnabled()) return `mt:${mtConfig().engine || "mymemory"}:${lang}`;
  const ref = settings.translate.modelRef || pickDefaultModels().translate || "";
  return `ai:${ref}:${lang}`;
}

/* ---------------- protected fragments ---------------- */

/**
 * Things that must come back exactly as they were written: code, links,
 * mentions and custom emoji. They are swapped for [[n]] placeholders before
 * the request and put back afterwards, because every model eventually
 * "translates" a code snippet or rewrites a URL.
 */
const PROTECTED_PATTERNS = [
  /```[\s\S]*?```/g, // fenced code block
  /`[^`\n]+`/g, // inline code
  /<a?:[A-Za-z0-9_]+:\d+>/g, // custom emoji
  /<@[!&]?\d+>|<#\d+>/g, // user / role / channel mentions
  /https?:\/\/[^\s<>()]+/g, // links
];

function extractProtected(text) {
  const tokens = [];
  let masked = String(text || "");
  for (const pattern of PROTECTED_PATTERNS) {
    masked = masked.replace(pattern, (match) => {
      tokens.push(match);
      return `[[${tokens.length - 1}]]`;
    });
  }
  return { masked, tokens };
}

/** Put fragments back; any the model dropped are appended so nothing is lost. */
function restoreProtected(text, tokens) {
  const used = new Set();
  let out = String(text || "").replace(/\[\[\s*(\d+)\s*\]\]/g, (match, raw) => {
    const index = Number(raw);
    const value = tokens[index];
    if (value === undefined) return match;
    used.add(index);
    return value;
  });

  const missing = tokens.filter((value, index) => !used.has(index));
  if (missing.length) out = `${out}\n${missing.join("\n")}`;
  return out;
}

/** One translation call, routed through machine translation when it is on. */
async function translateMessageText(rawText, target) {
  const settings = getSettings();
  // Messages from other people go into the reader's own language; the
  // outgoing target is a different setting.
  const targetLang = incomingTargetLang();

  const guarded = extractProtected(rawText);
  const req = makeReqId();
  const started = Date.now();
  const chars = String(rawText || "").length;

  Log.debug(
    `req=${req} style=${target ? target.id : "-"} in-target=${targetLang} chars=${chars} protected=${guarded.tokens.length}`
  );

  // Machine mode: no styles, no targets, no API cost.
  if (mtIsEnabled()) {
    const engine = mtConfig().engine || "mymemory";
    try {
      const out = await MT.translate(guarded.masked, "auto", targetLang);
      const ms = Date.now() - started;
      Log.info(
        `req=${req} mt engine=${engine} lang=${targetLang} chars=${chars} out=${(out || "").length} ${ms}ms`
      );
      return restoreProtected(out || "", guarded.tokens);
    } catch (err) {
      const ms = Date.now() - started;
      Log.warn(
        `req=${req} mt failed engine=${engine} lang=${targetLang} chars=${chars} ${ms}ms: ${err && err.message ? err.message : err}`
      );
      throw err;
    }
  }

  const ref = settings.translate.modelRef || pickDefaultModels().translate;
  const resolved = ref ? resolveModelRef(ref) : null;
  if (!resolved) {
    Log.warn(`req=${req} no model configured — cannot translate`);
    throw new Error(t("chat.configure_first"));
  }

  const prompt = fillTargetPrompt(
    (target && target.prompt) || "Translate between Chinese and English.",
    { targetLang: languageLabel(targetLang) }
  );

  Log.debug(
    `req=${req} provider=${resolved.provider.name} model=${resolved.model.id} prompt=${prompt.length} chars`
  );

  try {
    const result = await translateText({
      provider: resolved.provider,
      modelEntry: resolved.model,
      text: guarded.masked,
      systemPrompt: prompt,
      targetLang,
      category: RequestCategory.TRANSLATE,
    });

    const outLength = (result.text || "").length;
    const tokens = `${result.usage.prompt}/${result.usage.completion}${result.estimated ? "≈" : ""}`;

    Log.info(
      `req=${req} ai ${resolved.provider.name}/${resolved.model.id} lang=${targetLang} chars=${chars} out=${outLength} tokens=${tokens} finish=${result.finishReason || "-"} ${result.ms}ms`
    );

    if (result.finishReason === "length") {
      Log.warn(`req=${req} output hit the token limit (finish=length) — the translation is probably cut off`);
    }

    return restoreProtected(result.text || "", guarded.tokens);
  } catch (err) {
    const ms = Date.now() - started;
    Log.warn(
      `req=${req} ai failed ${resolved.provider.name}/${resolved.model.id} lang=${targetLang} status=${err && err.status ? err.status : "-"} ${ms}ms: ${err && err.message ? err.message : err}`
    );
    throw err;
  }
}

/** The target used by the one-click hover chip. */
function defaultTarget() {
  return enabledTargets()[0] || null;
}

/* ---------------- hover chip ---------------- */

/**
 * One small chip, nothing else. It sits at the message's bottom-right corner
 * so it never covers Discord's own action buttons, which hover in at the top.
 */
const MessageHoverBar = {
  el: null,
  currentLi: null,
  hideTimer: null,

  ensureElement() {
    if (this.el && this.el.parentNode) {
      // Collapse any duplicate left behind by an earlier build or a double
      // start: exactly one hover control may exist in the document.
      const strays = document.querySelectorAll(".lq-msgbar");
      for (const stray of strays) {
        if (stray !== this.el && stray.parentNode) stray.parentNode.removeChild(stray);
      }
      return this.el;
    }

    // Drop whatever is lying around, then build a fresh one.
    document.querySelectorAll(".lq-msgbar").forEach((n) => n.parentNode && n.parentNode.removeChild(n));

    const el = document.createElement("div");
    el.id = "lingua-msgbar";
    el.className = "lq-msgbar lq-scope";
    el.style.display = "none";
    el.addEventListener("mouseenter", () => this.cancelHide());
    el.addEventListener("mouseleave", () => this.scheduleHide());
    el.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    document.body.appendChild(el);
    this.el = el;
    return el;
  },

  render(li) {
    const el = this.ensureElement();
    el.innerHTML = "";

    const chip = (label, title, onClick, options) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "lq-msgbar-chip";
      if (options && options.primary) b.setAttribute("data-primary", "true");
      b.textContent = label;
      b.title = title || "";
      b.disabled = !!(options && options.disabled);
      b.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        onClick();
      });
      // Right-clicking our own chip opens the style picker — a path to the
      // full target list that does not depend on Discord's menu tree.
      b.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        e.stopPropagation();
        TargetPicker.open(e.clientX, e.clientY, li);
      });
      el.appendChild(b);
    };

    if (MessageTranslation.isBusy(li)) {
      chip(t("translate.running"), "", () => {}, { disabled: true });
      return;
    }

    if (MessageTranslation.isTranslated(li)) {
      chip(t("menu.restore"), t("menu.restore"), () => MessageTranslation.restore(li), { primary: true });
      return;
    }

    const target = defaultTarget();
    chip("译", target ? target.name : t("menu.translate"), () => {
      if (target) MessageTranslation.translate(li, target.id);
    });
  },

  show(li) {
    const el = this.ensureElement();
    this.currentLi = li;
    this.cancelHide();
    this.render(li);
    el.style.display = "flex";

    const width = el.offsetWidth || 24;
    const height = el.offsetHeight || 24;

    let left;
    let top;

    // Sit immediately to the left of Discord's own icon row, vertically
    // centred on it. Measuring beats injecting: an element we position
    // ourselves cannot be re-flowed into the wrong place by Discord's CSS.
    const toolbar = findMessageToolbar(li);
    if (toolbar) {
      const tr = toolbar.getBoundingClientRect();
      left = tr.left - width - 2;
      top = tr.top + (tr.height - height) / 2;
    } else {
      const rect = li.getBoundingClientRect();
      left = rect.right - width - 10;
      top = rect.top + 4;
    }

    left = Math.min(window.innerWidth - width - 10, Math.max(10, left));
    top = Math.max(58, Math.min(window.innerHeight - height - 10, top));

    el.style.left = Math.round(left) + "px";
    el.style.top = Math.round(top) + "px";
  },

  cancelHide() {
    if (this.hideTimer) {
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
  },

  scheduleHide() {
    this.cancelHide();
    this.hideTimer = setTimeout(() => this.hide(), 280);
  },

  hide() {
    this.cancelHide();
    this.currentLi = null;
    if (this.el) {
      this.el.style.display = "none";
      this.el.innerHTML = "";
    }
  },

  install() {
    if (this._onOver) return; // never double-register

    this._onOver = (e) => {
      try {
        if (!getSettings().translate.showBadgeOnHover) return;
        if (this.el && this.el.contains(e.target)) {
          this.cancelHide();
          return;
        }
        const li = e.target && e.target.closest ? e.target.closest('li[id^="chat-messages-"]') : null;
        if (!li) {
          if (this.currentLi) this.scheduleHide();
          return;
        }
        // The cloned toolbar button is the primary surface. The floating chip
        // only exists for rows where cloning found nothing to copy.
        if (li.querySelector('.lq-tool-btn[data-lingua]')) {
          if (this.currentLi) this.hide();
          return;
        }
        if (li === this.currentLi) {
          this.cancelHide();
          return;
        }
        this.show(li);
      } catch (err) {
        Log.warn("hover chip failed", err);
      }
    };

    this._onOut = (e) => {
      try {
        const li = e.target && e.target.closest ? e.target.closest('li[id^="chat-messages-"]') : null;
        if (!li) return;
        const to = e.relatedTarget;
        if (to && (li.contains(to) || (this.el && this.el.contains(to)))) return;
        if (this.currentLi === li) this.scheduleHide();
      } catch {
        /* ignore */
      }
    };

    document.addEventListener("mouseover", this._onOver, true);
    document.addEventListener("mouseout", this._onOut, true);
  },

  uninstall() {
    if (this._onOver) document.removeEventListener("mouseover", this._onOver, true);
    if (this._onOut) document.removeEventListener("mouseout", this._onOut, true);
    this._onOver = null;
    this._onOut = null;
    this.hide();
    if (this.el && this.el.parentNode) this.el.parentNode.removeChild(this.el);
    this.el = null;
  },
};

/** Refresh the hover control if it is currently showing this message. */
function syncMessageBadge(li) {
  if (!li) return;

  const btn = li.querySelector('.lq-tool-btn[data-lingua]');
  if (btn) {
    const translated = MessageTranslation.isTranslated(li);
    const busy = MessageTranslation.isBusy(li);
    const label = busy ? "…" : translated ? "原" : "译";
    const labelEl = btn.querySelector(".lq-tool-btn-label");
    if (labelEl) labelEl.textContent = label;
    btn.setAttribute("data-state", busy ? "busy" : translated ? "translated" : "idle");
    btn.title = busy ? t("translate.running") : translated ? t("menu.restore") : t("menu.translate");
  }

  if (MessageHoverBar.currentLi === li && MessageHoverBar.el) MessageHoverBar.render(li);
}

/* ---------------- locating Discord's message toolbar ---------------- */

/** The message action toolbar: top-right of the row, a short horizontal strip. */
function findMessageToolbar(li) {
  const candidates = li.querySelectorAll('[class*="buttons_"], [class*="buttons"]');
  let best = null;
  let bestScore = -Infinity;

  for (const el of candidates) {
    const rect = el.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8 || rect.height > 60) continue;
    // Prefer the one furthest right; among those, the shortest (the toolbar,
    // not an embed's button block). A container that actually owns icons wins
    // over a same-named wrapper or backdrop.
    const hasIcon = !!el.querySelector("svg");
    const score = rect.right * 2 - rect.height + (hasIcon ? 100000 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = el;
    }
  }
  return best;
}

/** Clean up badges injected by older builds. */
function removeMessageBadges() {
  document.querySelectorAll(".lq-badge-btn[data-lingua], .lq-toolbar-btn[data-lingua], .lq-tool-btn[data-lingua]")
    .forEach((b) => b.parentNode && b.parentNode.removeChild(b));
}

/* ---------------- toolbar button by cloning Discord's own ---------------- */

/**
 * The reliable way to add a button to Discord's hover toolbar without a
 * curated module index is to copy one: deep-clone a real toolbar button
 * (same parent, same classes, same children structure) and swap only its
 * <svg> for the label. Nothing about layout is guessed, so it cannot be
 * re-flowed away from the row.
 */
let _toolBtnObserver = null;

function cloneIntoItem(li, reference) {
  const btn = reference.cloneNode(true);
  btn.setAttribute("data-lingua", "1");
  btn.classList.add("lq-tool-btn");
  btn.removeAttribute("id");
  btn.removeAttribute("aria-describedby");

  const label = document.createElement("span");
  label.className = "lq-tool-btn-label";
  label.textContent = "译";

  const svg = btn.querySelector("svg");
  if (svg && svg.parentElement) svg.replaceWith(label);
  else btn.appendChild(label);

  btn.addEventListener("mousedown", (e) => {
    e.preventDefault();
    e.stopPropagation();
  });
  btn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    // When the body already shows a translation the button reads 「原」 and
    // must only restore. Passing a target id here would restore and then
    // immediately re-translate, which looks like the click did nothing.
    if (MessageTranslation.isTranslated(li)) {
      MessageTranslation.restore(li);
      return;
    }
    const target = defaultTarget();
    MessageTranslation.translate(li, target ? target.id : null);
  });
  btn.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    e.stopPropagation();
    TargetPicker.open(e.clientX, e.clientY, li);
  });

  return btn;
}

/**
 * Find a single button prototype inside the toolbar.
 *
 * Cloning one level too high copies the entire icon row and produces a
 * duplicate toolbar. A real button owns exactly one <svg>; a row owns many.
 */
function findButtonPrototype(toolbar) {
  const queue = Array.from(toolbar.children);
  let guard = 0;

  while (queue.length && guard++ < 200) {
    const el = queue.shift();
    if (!el || !el.querySelector) continue;

    const svgCount = el.querySelectorAll("svg").length;
    if (svgCount === 1) return el;

    if (svgCount > 1) {
      // Still a group: descend into the children that hold icons.
      const withIcons = Array.from(el.children).filter((c) => c.querySelector && c.querySelector("svg"));
      if (withIcons.length > 1) queue.push(...withIcons);
      else if (withIcons.length === 1) return withIcons[0];
    }
  }
  return null;
}

function injectToolbarButton(li) {
  if (!getSettings().translate.showBadgeOnHover) return;
  if (li.querySelector('.lq-tool-btn[data-lingua]')) return;

  const toolbar = findMessageToolbar(li);
  if (!toolbar) return;

  const prototype = findButtonPrototype(toolbar);
  if (!prototype || !prototype.parentNode) return;
  if (prototype.querySelectorAll("svg").length !== 1) return; // never clone a row

  prototype.parentNode.insertBefore(cloneIntoItem(li, prototype), prototype);
}

function injectAllToolbarButtons() {
  if (!getSettings().translate.showBadgeOnHover) return;
  try {
    const rows = document.querySelectorAll('li[id^="chat-messages-"]');
    for (const li of rows) injectToolbarButton(li);
  } catch (err) {
    Log.warn("toolbar button injection failed", err);
  }
}

function installToolbarButtons() {
  injectAllToolbarButtons();
  if (_toolBtnObserver) _toolBtnObserver.disconnect();
  _toolBtnObserver = new MutationObserver(debounce(injectAllToolbarButtons, 250));
  _toolBtnObserver.observe(document.body, { childList: true, subtree: true });
}

function removeToolbarButtons() {
  if (_toolBtnObserver) {
    _toolBtnObserver.disconnect();
    _toolBtnObserver = null;
  }
  document.querySelectorAll('.lq-tool-btn[data-lingua]').forEach((b) => b.parentNode && b.parentNode.removeChild(b));
}

/* ---------------- style picker ---------------- */

/**
 * Opened by the context-menu entry, not by right-clicking the message body.
 * Discord's own menu stays untouched.
 */
const TargetPicker = {
  el: null,
  onDocDown: null,
  onKey: null,

  close() {
    if (this.el && this.el.parentNode) this.el.parentNode.removeChild(this.el);
    this.el = null;
    if (this.onDocDown) {
      document.removeEventListener("mousedown", this.onDocDown, true);
      this.onDocDown = null;
    }
    if (this.onKey) {
      document.removeEventListener("keydown", this.onKey, true);
      this.onKey = null;
    }
  },

  open(x, y, li) {
    this.close();
    if (!li) return;

    const el = document.createElement("div");
    el.className = "lq-picker lq-scope";

    const head = document.createElement("div");
    head.className = "lq-picker-head";
    head.textContent = t("menu.translate_message");
    el.appendChild(head);

    const addItem = (label, onClick, options) => {
      const item = document.createElement("button");
      item.type = "button";
      item.className = "lq-picker-item";
      if (options && options.muted) item.setAttribute("data-muted", "true");
      item.textContent = label;
      item.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.close();
        onClick();
      });
      el.appendChild(item);
    };

    if (MessageTranslation.isTranslated(li)) {
      addItem(t("menu.restore"), () => MessageTranslation.restore(li), { muted: true });
    }

    if (mtIsEnabled()) {
      // Machine mode: no style choice, one direct action.
      addItem(t("menu.translate_message"), () => MessageTranslation.translate(li, null));
    } else {
      // A target that already has a stored result for this message gets a
      // separate "重译" button on its row: the name still serves the cached
      // translation, so re-requesting is always a deliberate second click.
      const raw = MessageTranslation.originalText(li);
      const variant = translationVariant();

      const addTargetRow = (target, cached) => {
        if (!cached) {
          addItem(target.name, () => MessageTranslation.translate(li, target.id));
          return;
        }

        const row = document.createElement("div");
        row.className = "lq-picker-row";

        const pick = document.createElement("button");
        pick.type = "button";
        pick.className = "lq-picker-item";
        pick.textContent = target.name;
        pick.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.close();
          MessageTranslation.translate(li, target.id);
        });

        const redo = document.createElement("button");
        redo.type = "button";
        redo.className = "lq-picker-redo";
        redo.textContent = t("menu.retranslate_short");
        redo.title = t("menu.retranslate");
        redo.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.close();
          MessageTranslation.translate(li, target.id, { force: true });
        });

        row.appendChild(pick);
        row.appendChild(redo);
        el.appendChild(row);
      };

      for (const target of enabledTargets()) {
        const cached = raw ? TranslationCache.peek(target.id, raw, variant) : null;
        addTargetRow(target, cached);
      }

      if (!enabledTargets().length) {
        addItem(t("targets.none_enabled"), () => {}, { muted: true });
      }
    }

    document.body.appendChild(el);
    this.el = el;

    const width = el.offsetWidth || 200;
    const height = el.offsetHeight || 120;
    const left = Math.min(window.innerWidth - width - 12, Math.max(12, x));
    const top = Math.min(window.innerHeight - height - 12, Math.max(58, y));
    el.style.left = Math.round(left) + "px";
    el.style.top = Math.round(top) + "px";

    this.onDocDown = (e) => {
      if (this.el && !this.el.contains(e.target)) this.close();
    };
    this.onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        this.close();
      }
    };
    setTimeout(() => {
      document.addEventListener("mousedown", this.onDocDown, true);
      document.addEventListener("keydown", this.onKey, true);
    }, 0);
  },
};

/* ---------------- selection translation ---------------- */

/** Text currently selected inside a message row, plus where to show it. */
function selectedTextInMessage() {
  try {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) return null;

    const text = String(selection.toString() || "").trim();
    if (!text) return null;

    const anchor = selection.anchorNode;
    const element = anchor && anchor.nodeType === 3 ? anchor.parentElement : anchor;
    const li = element && element.closest ? element.closest('li[id^="chat-messages-"]') : null;
    if (!li) return null;

    const rect = selection.getRangeAt(0).getBoundingClientRect();
    return { text, rect, li };
  } catch {
    return null;
  }
}

/** Small floating card that shows the translation of a selection. */
const SelectionPopover = {
  el: null,
  body: null,
  onDocDown: null,
  onKey: null,

  close() {
    if (this.el && this.el.parentNode) this.el.parentNode.removeChild(this.el);
    this.el = null;
    this.body = null;
    if (this.onDocDown) {
      document.removeEventListener("mousedown", this.onDocDown, true);
      this.onDocDown = null;
    }
    if (this.onKey) {
      document.removeEventListener("keydown", this.onKey, true);
      this.onKey = null;
    }
  },

  setText(text) {
    if (this.body) this.body.textContent = String(text || "");
  },

  show(rect, text) {
    this.close();

    const el = document.createElement("div");
    el.className = "lq-picker lq-scope lq-selection";

    const head = document.createElement("div");
    head.className = "lq-picker-head";
    head.textContent = t("menu.translate_selection");
    el.appendChild(head);

    const body = document.createElement("div");
    body.className = "lq-selection-body";
    body.textContent = String(text || "");
    el.appendChild(body);

    const actions = document.createElement("div");
    actions.className = "lq-selection-actions";

    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "lq-btn";
    copy.setAttribute("data-size", "sm");
    copy.setAttribute("data-variant", "ghost");
    copy.textContent = t("common.copy");
    copy.addEventListener("click", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        await navigator.clipboard.writeText(body.textContent || "");
        LqDialog.toast(t("common.copied"), "success");
      } catch {
        LqDialog.toast(t("common.error"), "error");
      }
    });

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "lq-btn";
    closeBtn.setAttribute("data-size", "sm");
    closeBtn.setAttribute("data-variant", "secondary");
    closeBtn.textContent = t("common.close");
    closeBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.close();
    });

    actions.appendChild(copy);
    actions.appendChild(closeBtn);
    el.appendChild(actions);

    document.body.appendChild(el);

    const width = el.offsetWidth || 340;
    const height = el.offsetHeight || 140;
    const left = Math.max(12, Math.min(window.innerWidth - width - 12, rect.left));
    let top = rect.bottom + 8;
    if (top + height > window.innerHeight - 12) top = Math.max(58, rect.top - height - 8);

    el.style.left = Math.round(left) + "px";
    el.style.top = Math.round(top) + "px";

    this.el = el;
    this.body = body;

    this.onDocDown = (e) => {
      if (this.el && !this.el.contains(e.target)) this.close();
    };
    this.onKey = (e) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      this.close();
    };
    setTimeout(() => {
      if (this.onDocDown) document.addEventListener("mousedown", this.onDocDown, true);
      if (this.onKey) document.addEventListener("keydown", this.onKey, true);
    }, 0);
  },
};

/** Last right-click position, so the picker can open where the user pointed. */
let _lastPointer = { x: 0, y: 0 };
/** Last message row right-clicked, as a fallback when props are unavailable. */
let _lastContextLi = null;

function installPointerTracker() {
  if (installPointerTracker._installed) return;
  installPointerTracker._installed = true;

  // Right-click: remember where the user pointed and which row it was.
  // Passive: never prevents Discord's own menu from opening.
  document.addEventListener(
    "contextmenu",
    (e) => {
      _lastInteractionAt = Date.now();
      _lastPointer = { x: e.clientX, y: e.clientY };
      try {
        _lastContextLi = e.target && e.target.closest ? e.target.closest('li[id^="chat-messages-"]') : null;
      } catch {
        _lastContextLi = null;
      }
    },
    true
  );

  // Any press inside a row also refreshes the target row. Discord's "⋯"
  // button opens a different menu by left-click, and that menu needs to know
  // which message it belongs to.
  document.addEventListener(
    "mousedown",
    (e) => {
      _lastInteractionAt = Date.now();
      try {
        const li = e.target && e.target.closest ? e.target.closest('li[id^="chat-messages-"]') : null;
        if (li) _lastContextLi = li;
      } catch {
        /* ignore */
      }
    },
    true
  );
}

/* ---------------- context menu ---------------- */

/**
 * Discord's menu is a tree of Groups containing Items. Pushing onto
 * `tree.props.children` puts the item in the wrong container, which renders
 * it detached from the popout. Instead we walk down to the array that
 * actually holds menu items and splice ours in next to a known one — the
 * same approach DevilBro's plugins use on this BetterDiscord version.
 */
const MENU_ANCHOR_IDS = new Set([
  "copy-text",
  "copy-link",
  "mark-unread",
  "reply",
  "quote",
  "edit",
  "pin",
  "unpin",
  "add-reaction",
  "add-reaction-1",
  "delete",
  "listen",
  "apps",
  "devmode-copy-id",
  "report",
]);

function locateMenuItemsArray(tree) {
  let anchored = null;
  let weakest = null; // fallback: the array that most looks like a list of items

  const walk = (node, depth) => {
    if (!node || depth > 14) return;
    const children = node.props ? node.props.children : null;

    if (Array.isArray(children)) {
      const elements = children.filter((c) => c && typeof c === "object" && c.props);

      const anchorIndex = children.findIndex(
        (child) => child && child.props && MENU_ANCHOR_IDS.has(child.props.id)
      );
      if (anchorIndex >= 0) {
        anchored = { array: children, index: anchorIndex };
        return;
      }

      // Menu items carry a label; groups and wrappers do not. A run of
      // labelled siblings is the item list even when ids are unfamiliar.
      const labelled = elements.filter((c) => c.props.label !== undefined).length;
      if (labelled >= 2 && (!weakest || labelled > weakest.score)) {
        weakest = { array: children, index: children.length - 1, score: labelled };
      }

      for (const child of children) walk(child, depth + 1);
      return;
    }

    if (children && typeof children === "object") walk(children, depth + 1);
  };

  walk(tree, 0);
  return anchored || weakest;
}

let _contextMenuPatch = null;
/** Why the context-menu patch is not active, for the self-check page. */
let _contextMenuStatus = "";

function installContextMenu() {
  if (_contextMenuPatch) return;

  if (!BdApi.ContextMenu || typeof BdApi.ContextMenu.patch !== "function") {
    _contextMenuStatus = "BetterDiscord exposes no ContextMenu API in this build";
    Log.warn(_contextMenuStatus);
    return;
  }

  const callback = (retVal, props) => {
    try {
      if (!getSettings().translate.showInContextMenu) return;
      if (!retVal || !retVal.props) return;

      const info = messageFromContextProps(props);
      const li =
        (info && info.id ? messageNodeById(info.id) : null) ||
        (props && props.message && props.message.id ? messageNodeById(props.message.id) : null) ||
        _lastContextLi;

      if (!li || !li.isConnected) return;

      const messageText = (info && info.text) || messageTextFromNode(li);
      const translated = MessageTranslation.isTranslated(li);

      const items = [
        BdApi.ContextMenu.buildItem({
          type: "item",
          id: "lingua-translate-message",
          label: t("menu.translate_message"),
          action: () => {
            // Machine mode has no styles to pick, so act immediately.
            if (mtIsEnabled()) {
              MessageTranslation.translate(li, null);
              return;
            }
            TargetPicker.open(_lastPointer.x, _lastPointer.y, li);
          },
        }),
      ];

      if (translated) {
        items.push(
          BdApi.ContextMenu.buildItem({
            type: "item",
            id: "lingua-restore-original",
            label: t("menu.restore"),
            action: () => MessageTranslation.restore(li),
          })
        );

        // The shown translation may be wrong; offer a fresh request that
        // skips the cache instead of making the user find another entry point.
        items.push(
          BdApi.ContextMenu.buildItem({
            type: "item",
            id: "lingua-retranslate",
            label: t("menu.retranslate"),
            action: () => {
              const target = MessageTranslation.appliedTargetId(li) || (defaultTarget() ? defaultTarget().id : null);
              MessageTranslation.translate(li, target, { force: true });
            },
          })
        );
      }

      // Selected text inside a message: translate just that part. Added
      // before the other actions so it sits next to the translate entries.
      const selection = selectedTextInMessage();
      if (selection) {
        items.push(
          BdApi.ContextMenu.buildItem({
            type: "item",
            id: "lingua-translate-selection",
            label: t("menu.translate_selection"),
            action: () => {
              SelectionPopover.show(selection.rect, t("translate.running"));
              translateMessageText(selection.text, defaultTarget())
                .then((out) => {
                  SelectionPopover.setText(out || t("translate.failed", { error: "empty response" }));
                })
                .catch((err) => {
                  SelectionPopover.setText(t("translate.failed", { error: err.message || String(err) }));
                });
            },
          })
        );
      }

      items.push(
        BdApi.ContextMenu.buildItem({
          type: "item",
          id: "lingua-ask-ai",
          label: t("menu.ask_ai"),
          action: () => {
            ChatUI.pendingDraft = messageText;
            ChatUI.show();
          },
        })
      );

      const located = locateMenuItemsArray(retVal);
      if (located) {
        // A regex patch can fire more than once for the same menu (nested
        // navIds); never insert our entry twice.
        const already = located.array.some(
          (el) => el && el.props && el.props.id === "lingua-translate-message"
        );
        if (!already) located.array.splice(located.index + 1, 0, ...items);
      } else {
        // Never push blindly: a mis-parented item renders detached from the
        // popout (it shows up floating over the message box). Silence is
        // better than a broken menu.
        Log.warn("no menu anchor found; message menu untouched");
      }
    } catch (err) {
      Log.warn("context menu patch failed", err);
    }
  };

  try {
    // Patch every message-related menu, not just the right-click one: the
    // "⋯" button on the hover toolbar opens its own navId. BetterDiscord's
    // ContextMenu accepts a RegExp, so one registration covers them all.
    const cancel = BdApi.ContextMenu.patch(/message/i, callback);
    _contextMenuPatch = {
      cancel: typeof cancel === "function" ? cancel : null,
      callback,
      navKey: /message/i,
    };
    _contextMenuStatus = "";
  } catch (err) {
    _contextMenuStatus = err && err.message ? err.message : String(err);
    Log.warn("ContextMenu.patch unavailable", err);
  }
}

function uninstallContextMenu() {
  const patch = _contextMenuPatch;
  _contextMenuPatch = null;
  if (!patch) return;
  try {
    if (patch.cancel) patch.cancel();
    else BdApi.ContextMenu.unpatch(patch.navKey || "message", patch.callback);
  } catch {
    /* ignore */
  }
}

/* ---------------- menu entry, injected at the DOM level ---------------- */

/**
 * Some of Discord's popout menus are not reachable through the React tree
 * BetterDiscord hands us. For those, we wait for the popout to render and
 * clone one of its own entries — the same trick that made the toolbar button
 * land correctly.
 */
let _menuObserver = null;
/** Why the DOM-level menu injection is not running, for the self-check page. */
let _domMenuStatus = "";
let _domMenuSeen = 0;
let _lastInteractionAt = 0;

function closeOpenMenus() {
  try {
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, bubbles: true })
    );
  } catch {
    /* ignore */
  }
}

function injectIntoDomMenu(menu) {
  if (!menu) return;

  const items = Array.from(menu.querySelectorAll('[role="menuitem"]'));
  const ours = menu.querySelector('[data-lingua="menu-item"]');

  // Guards against the quick-reaction bar, which is not a text menu:
  //   1. a real menu has several entries
  //   2. entries carry readable text (emoji buttons do not)
  const textItems = items.filter((el) => {
    if (el.querySelector("img, [data-emoji], [class*='emoji']")) return false;
    return (el.textContent || "").trim().length >= 2;
  });

  const qualifies = items.length >= 3 && textItems.length >= 3;

  // Has the React patch already added the entry? Compare against items that
  // are NOT the node we injected ourselves — otherwise the check stays true
  // right after injecting, we delete our own node, re-insert it, and the
  // menu flickers in an endless loop.
  const label = t("menu.translate_message");
  const reactHasOurs = items.some(
    (el) =>
      el !== ours &&
      el.getAttribute &&
      el.getAttribute("data-lingua") !== "menu-item" &&
      (el.textContent || "").trim() === label
  );

  if (!qualifies || reactHasOurs) {
    if (ours && ours.parentNode) ours.parentNode.removeChild(ours);
    menu.removeAttribute("data-lingua-menu");
    return;
  }

  if (ours) return; // already injected, nothing to do

  const source = textItems[0];
  if (!source || !source.parentNode) return;

  const clone = source.cloneNode(true);
  clone.setAttribute("data-lingua", "menu-item");
  clone.removeAttribute("id");
  clone.removeAttribute("aria-describedby");

  clone.querySelectorAll("svg, [class*='icon']").forEach((n) => n.remove());

  const textHolder =
    clone.querySelector('[class*="label"]') ||
    clone.querySelector('[class*="text"]') ||
    clone;
  textHolder.textContent = label;

  clone.addEventListener("mousedown", (e) => {
    e.preventDefault();
    e.stopPropagation();
  });
  clone.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    const li = _lastContextLi;
    closeOpenMenus();
    if (!li || !li.isConnected) return;
    setTimeout(() => TargetPicker.open(_lastPointer.x, _lastPointer.y, li), 30);
  });

  source.parentNode.insertBefore(clone, source.nextSibling);
  menu.setAttribute("data-lingua-menu", "done");
}

function scanForMenus() {
  try {
    // Only worth scanning just after a click; a busy channel mutates the DOM
    // constantly and menus are not open the rest of the time.
    if (Date.now() - _lastInteractionAt > 4000) return;

    const menus = document.querySelectorAll('[role="menu"]');
    if (!menus.length) return;
    if (!_domMenuSeen) {
      _domMenuSeen = 1;
      Log.info("menu scan: found", menus.length, "popout menu(s)");
    }
    if (!_lastContextLi || !_lastContextLi.isConnected) return;
    menus.forEach(injectIntoDomMenu);
  } catch (err) {
    Log.warn("menu scan failed", err);
  }
}

function installDomMenuInjection() {
  if (_menuObserver) return;
  try {
    _menuObserver = new MutationObserver(debounce(scanForMenus, 40));
    _menuObserver.observe(document.body, { childList: true, subtree: true });
    _domMenuStatus = "";
  } catch (err) {
    _domMenuStatus = err && err.message ? err.message : String(err);
    Log.warn("menu observer failed", err);
  }
}

function uninstallDomMenuInjection() {
  if (_menuObserver) {
    _menuObserver.disconnect();
    _menuObserver = null;
  }
  document.querySelectorAll('[data-lingua="menu-item"]').forEach((n) => n.parentNode && n.parentNode.removeChild(n));
  document.querySelectorAll('[data-lingua-menu]').forEach((n) => n.removeAttribute("data-lingua-menu"));
}
