/* ------------------------------------------------------------------
 * Lingua — in-channel translation bar
 *
 * Reworked: you type your own text into the bar, press translate, and the
 * translation is written into Discord's composer (never sent for you).
 * There is no style/target picker here — your own output is translated
 * plainly.
 *
 * Machine-translation switch: when on, every translation (this bar, hover
 * button, context menu) uses a machine engine, and the AI translation
 * surfaces are switched off. Back-translation ("what this looks like
 * through a machine translator") is always machine, in both modes.
 * ------------------------------------------------------------------ */

function readEditorEl() {
  return document.querySelector('div[role="textbox"][contenteditable="true"]');
}

/**
 * Put text into Discord's composer — through Slate, not around it.
 *
 * Discord's editor is Slate. Writing to the DOM (execCommand, textContent)
 * changes what you see but not Slate's model: the text cannot be sent or
 * deleted, and any keystroke re-renders the editor from the empty model and
 * wipes it. That is the failure this replaces.
 *
 * So we only accept methods where Slate itself handled the event — it calls
 * preventDefault() when it takes an event, which is a reliable signal that
 * its internal state was updated:
 *   1. beforeinput / insertText   — the same path real typing uses
 *   2. paste                      — Slate parses the clipboard itself
 *
 * If neither is handled we clear the composer and report failure. Leaving
 * un-mirrored DOM text behind is worse than doing nothing.
 *
 * @returns {"beforeinput"|"paste"|null}
 */
function slateInsertText(editor, text) {
  try {
    editor.focus();
  } catch {
    /* ignore */
  }
  try {
    const evt = new InputEvent("beforeinput", {
      inputType: "insertText",
      data: text,
      bubbles: true,
      cancelable: true,
    });
    editor.dispatchEvent(evt);
    return evt.defaultPrevented;
  } catch {
    return false;
  }
}

function slatePasteText(editor, text) {
  try {
    editor.focus();
  } catch {
    /* ignore */
  }
  try {
    const dt = new DataTransfer();
    dt.setData("text/plain", text);

    let evt;
    try {
      evt = new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true });
    } catch {
      evt = new Event("paste", { bubbles: true, cancelable: true });
    }
    if (!evt.clipboardData) {
      Object.defineProperty(evt, "clipboardData", { value: dt });
    }
    editor.dispatchEvent(evt);
    return evt.defaultPrevented;
  } catch {
    return false;
  }
}

function clearEditor(editor) {
  try {
    editor.textContent = "";
    editor.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward" }));
  } catch {
    /* ignore */
  }
}

function writeEditorText(text) {
  const editor = readEditorEl();
  if (!editor) return null;

  const target = String(text || "");
  if (!target) return null;

  // Replace whatever is in the box: let the browser select it, Slate follows.
  try {
    editor.focus();
    document.execCommand("selectAll", false, null);
  } catch {
    /* ignore */
  }

  if (slateInsertText(editor, target)) return "beforeinput";
  if (slatePasteText(editor, target)) return "paste";

  clearEditor(editor);
  return null;
}

/** Translate the user's own text. No targets, no styles. */
async function translateOwnText(text, sourceLang, targetLang) {
  const req = makeReqId();
  const started = Date.now();
  const chars = String(text || "").length;

  if (mtIsEnabled()) {
    try {
      const out = await MT.translate(text, sourceLang, targetLang);
      Log.info(
        `req=${req} translate-bar mt lang=${targetLang} chars=${chars} out=${(out || "").length} ${Date.now() - started}ms`
      );
      return { text: out, engine: "mt" };
    } catch (err) {
      Log.warn(
        `req=${req} translate-bar mt failed lang=${targetLang} chars=${chars} ${Date.now() - started}ms: ${err && err.message ? err.message : err}`
      );
      throw err;
    }
  }

  if (apiDisabled()) throw new Error(t("api.disabled_error"));

  const settings = getSettings();
  const ref = settings.translate.modelRef || pickDefaultModels().translate;
  const resolved = ref ? resolveModelRef(ref) : null;
  if (!resolved) throw new Error(t("chat.configure_first"));

  try {
    const result = await translateText({
      provider: resolved.provider,
      modelEntry: resolved.model,
      text,
      systemPrompt:
        `Translate the user's text into ${languageLabel(targetLang)}. ` +
        "Output only the translation, no explanation, no quotes.",
      targetLang,
      category: RequestCategory.TRANSLATE,
    });

    const tokens = `${result.usage.prompt}/${result.usage.completion}${result.estimated ? "≈" : ""}`;
    Log.info(
      `req=${req} translate-bar ai ${resolved.provider.name}/${resolved.model.id} lang=${targetLang} chars=${chars} out=${(result.text || "").length} tokens=${tokens} finish=${result.finishReason || "-"} ${result.ms}ms`
    );
    if (result.finishReason === "length") {
      Log.warn(`req=${req} translate-bar output hit the token limit — the translation is probably cut off`);
    }
    return { text: result.text, engine: "ai" };
  } catch (err) {
    Log.warn(
      `req=${req} translate-bar ai failed ${resolved.provider.name}/${resolved.model.id} lang=${targetLang} chars=${chars} status=${err && err.status ? err.status : "-"} ${Date.now() - started}ms: ${err && err.message ? err.message : err}`
    );
    throw err;
  }
}

const TranslateBar = {
  el: null,
  observer: null,
  busy: false,
  lastResult: "",

  install() {
    // A stopped bar must never come back: an observer that survived a failed
    // shutdown would re-inject it the moment Discord touches the DOM.
    this.stopped = false;

    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }

    const ensure = () => {
      try {
        if (this.stopped) return;
        if (!getSettings().translate.enabled) return;
        const editor = readEditorEl();
        if (!editor) {
          Log.debug("translate bar: editor not found");
          return;
        }
        const form = editor.closest("form");
        if (!form) {
          Log.debug("translate bar: form not found");
          return;
        }

        // If a bar is already there, leave it completely alone. Every kind of
        // "keep it in sync" work here turned into a trap: touching the bar on
        // each mutation closed open dropdowns, and rebuilding on a settings
        // change made the controls jump while typing.
        const existing = form.querySelector(".lq-bar");
        if (existing) {
          // Only the interface language forces a rebuild — every label is
          // baked in at build time. Nothing else is touched here, so an open
          // dropdown is never disturbed.
          if (existing.dataset.locale === this.localeKey()) return;
          const active = document.activeElement;
          if (active && existing.contains(active)) return;
          this.mount(form, existing);
          return;
        }

        form.insertBefore(this.buildBar(), form.firstChild);
        if (!this.loggedInjected) {
          this.loggedInjected = true;
          Log.info("translate bar injected");
        }
      } catch (err) {
        Log.warn("translate bar injection failed", err);
      }
    };

    ensure();
    this.observer = new MutationObserver(debounce(ensure, 350));
    this.observer.observe(document.body, { childList: true, subtree: true });
  },

  uninstall() {
    this.stopped = true;
    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }
    document.querySelectorAll(".lq-bar").forEach((b) => b.parentNode && b.parentNode.removeChild(b));
  },

  /** Which interface language the current bar was built in. */
  localeKey() {
    return activeLocale();
  },

  /** Replace the bar, keeping whatever the user had typed into it. */
  mount(form, existing) {
    let keep = "";
    if (existing) {
      const field = existing.querySelector(".lq-bar-input");
      keep = field ? field.value : "";
      if (existing.parentNode) existing.parentNode.removeChild(existing);
    }
    const bar = this.buildBar();
    form.insertBefore(bar, form.firstChild);
    if (keep) {
      const field = bar.querySelector(".lq-bar-input");
      if (field) field.value = keep;
    }
  },

  /**
   * Rebuild right away after the interface language changed, unless the user
   * is inside the bar (a dropdown open or text being typed) — then the
   * background check picks it up later instead.
   */
  refreshLanguage() {
    const editor = readEditorEl();
    const form = editor ? editor.closest("form") : null;
    if (!form) return;
    const existing = form.querySelector(".lq-bar");
    if (!existing) return;
    const active = document.activeElement;
    if (active && existing.contains(active)) return;
    this.mount(form, existing);
  },

  /** Keep the AI-only controls in sync with the machine-translation switch. */
  syncMode(bar) {
    if (!bar) return;
    const mtOn = mtIsEnabled();
    const toggle = bar.querySelector(".lq-bar-mt");
    const model = bar.querySelector(".lq-bar-model");
    if (toggle) {
      const next = String(mtOn);
      if (toggle.getAttribute("data-on") !== next) toggle.setAttribute("data-on", next);
    }
    if (model) {
      const display = mtOn ? "none" : "";
      if (model.style.display !== display) model.style.display = display;
      if (model.disabled !== mtOn) model.disabled = mtOn;
    }
  },

  buildBar() {
    const settings = getSettings();
    const bar = document.createElement("div");
    bar.className = "lq-bar lq-scope";
    bar.dataset.locale = this.localeKey();

    const makeSelect = (options, value, onChange, title, role) => {
      const sel = document.createElement("select");
      sel.title = title || "";
      if (role) sel.dataset.role = role;
      for (const opt of options) {
        const o = document.createElement("option");
        o.value = opt.value;
        o.textContent = opt.label;
        if (opt.value === value) o.selected = true;
        sel.appendChild(o);
      }
      sel.addEventListener("change", () => onChange(sel.value));
      return sel;
    };

    /* ---- machine translation switch ---- */
    const mtToggle = document.createElement("button");
    mtToggle.type = "button";
    mtToggle.className = "lq-chip lq-bar-mt";
    mtToggle.textContent = t("bar.machine");
    mtToggle.title = t("bar.machine_hint");
    mtToggle.setAttribute("data-on", String(mtIsEnabled()));
    mtToggle.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      saveSettings({ mt: { enabled: !mtIsEnabled() } });
      this.syncMode(bar);
      this.refreshStatus(bar);
    });

    /* ---- languages ---- */
    const sourceSelect = makeSelect(
      LANGUAGE_CODES.map((c) => ({ value: c, label: languageLabel(c) })),
      settings.translate.sourceLang,
      (v) => saveSettings({ translate: { sourceLang: v } }),
      t("prefs.source_lang"),
      "source"
    );

    const targetSelect = makeSelect(
      LANGUAGE_CODES.filter((c) => c !== "auto").map((c) => ({ value: c, label: languageLabel(c) })),
      settings.translate.targetLang,
      (v) => saveSettings({ translate: { targetLang: v } }),
      t("prefs.target_lang"),
      "target"
    );

    const modelSelect = document.createElement("select");
    modelSelect.className = "lq-bar-model";
    modelSelect.title = t("prefs.default_model");
    modelSelect.dataset.role = "model";
    modelSelect.appendChild(new Option("—", ""));
    const allChoices = listAllModelChoices();
    const chatChoices = allChoices.filter((c) => !isNonChatModelId(c.model.id));
    for (const choice of chatChoices.length ? chatChoices : allChoices) {
      const opt = new Option(
        `${choice.provider.name} · ${choice.model.id}${choice.model.unlisted ? " · " + t("providers.unlisted_model") : ""}`,
        choice.ref
      );
      if (settings.translate.modelRef === choice.ref) opt.selected = true;
      modelSelect.appendChild(opt);
    }
    modelSelect.addEventListener("change", () => {
      saveSettings({ translate: { modelRef: modelSelect.value || null } });
    });

    /* ---- my text ---- */
    const input = document.createElement("input");
    input.type = "text";
    input.className = "lq-bar-input";
    input.placeholder = t("bar.placeholder");
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        bar.querySelector(".lq-bar-go").click();
      }
      e.stopPropagation();
    });

    const go = document.createElement("button");
    go.type = "button";
    go.className = "lq-btn lq-bar-go";
    go.setAttribute("data-size", "sm");
    go.textContent = t("translate.run");

    const clear = document.createElement("button");
    clear.type = "button";
    clear.className = "lq-btn";
    clear.setAttribute("data-size", "sm");
    clear.setAttribute("data-variant", "ghost");
    clear.textContent = t("bar.clear");
    clear.addEventListener("click", (e) => {
      e.preventDefault();
      input.value = "";
      back.style.display = "none";
      back.textContent = "";
    });

    const spacer = document.createElement("div");
    spacer.className = "lq-bar-spacer";

    const aiBtn = document.createElement("button");
    aiBtn.type = "button";
    aiBtn.className = "lq-btn";
    aiBtn.setAttribute("data-size", "sm");
    aiBtn.setAttribute("data-variant", "ghost");
    aiBtn.textContent = "AI";
    aiBtn.title = t("chat.title") + " · Ctrl+Shift+K";
    aiBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      ChatUI.toggle();
    });

    const consoleBtn = document.createElement("button");
    consoleBtn.type = "button";
    consoleBtn.className = "lq-btn";
    consoleBtn.setAttribute("data-size", "sm");
    consoleBtn.setAttribute("data-variant", "ghost");
    consoleBtn.textContent = "⚙";
    consoleBtn.title = t("menu.open_console");
    consoleBtn.addEventListener("click", () => ConsoleUI.show("cost"));

    const status = document.createElement("span");
    status.className = "lq-bar-status";

    const back = document.createElement("div");
    back.className = "lq-bar-back";
    back.style.display = "none";

    /* ---- what other people's messages are translated into ---- */
    const selfTag = document.createElement("span");
    selfTag.className = "lq-bar-tag";
    selfTag.textContent = t("bar.self");
    selfTag.title = t("bar.self_hint");

    const incomingTag = document.createElement("span");
    incomingTag.className = "lq-bar-tag";
    incomingTag.textContent = t("bar.others");
    incomingTag.title = t("bar.others_hint");

    const incomingSelect = makeSelect(
      LANGUAGE_CODES.filter((c) => c !== "auto").map((c) => ({ value: c, label: languageLabel(c) })),
      incomingTargetLang(),
      (v) => saveSettings({ translate: { incomingTargetLang: v } }),
      t("bar.others_hint"),
      "incoming"
    );

    bar.appendChild(mtToggle);
    bar.appendChild(sourceSelect);
    bar.appendChild(selfTag);
    bar.appendChild(targetSelect);
    bar.appendChild(incomingTag);
    bar.appendChild(incomingSelect);
    bar.appendChild(modelSelect);
    bar.appendChild(input);
    bar.appendChild(go);
    bar.appendChild(clear);
    bar.appendChild(spacer);
    bar.appendChild(status);
    bar.appendChild(aiBtn);
    bar.appendChild(consoleBtn);
    bar.appendChild(back);

    go.addEventListener("click", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.busy) return;

      const text = input.value.trim();
      if (!text) {
        LqDialog.toast(t("translate.empty"), "warning");
        return;
      }

      const sourceLang = sourceSelect.value;
      const targetLang = targetSelect.value;

      this.busy = true;
      go.disabled = true;
      status.textContent = t("translate.running");

      try {
        const result = await translateOwnText(text, sourceLang, targetLang);
        const outText = (result.text || "").trim();
        if (!outText) throw new Error("empty translation");

        // Straight into the composer; never sent automatically.
        const writeMode = writeEditorText(outText);
        if (!writeMode) throw new Error(t("bar.write_failed"));
        this.lastResult = outText;

        status.textContent = result.engine === "mt" ? t("bar.engine_mt") : t("bar.engine_ai");
        if (writeMode === "fallback") {
          // Works visually but can desync Slate; say so rather than pretend.
          status.textContent += " · " + t("bar.write_fallback");
        }

        const myLang =
          sourceLang === "auto"
            ? getSettings().translate.sourceLang === "auto"
              ? uiLocale()
              : getSettings().translate.sourceLang
            : sourceLang;

        back.style.display = "block";
        back.innerHTML = "";
        const label = document.createElement("b");
        label.textContent = t("translate.back") + ": ";
        back.appendChild(label);

        try {
          const backText = await machineBackTranslation(outText, targetLang, myLang);
          back.appendChild(document.createTextNode(backText || "—"));
        } catch (err) {
          back.appendChild(document.createTextNode("(" + (err.message || String(err)) + ")"));
        }
      } catch (err) {
        status.textContent = "";
        LqDialog.toast(t("translate.failed", { error: err.message || String(err) }), "error");
      } finally {
        this.busy = false;
        go.disabled = false;
      }
    });

    // Reflect the current mode once mounted.
    setTimeout(() => {
      this.syncMode(bar);
      this.refreshStatus(bar);
    }, 0);

    return bar;
  },

  refreshStatus(bar) {
    const status = bar && bar.querySelector(".lq-bar-status");
    if (!status) return;
    if (apiDisabled() && !mtIsEnabled()) {
      status.textContent = t("api.badge");
      return;
    }
    status.textContent = mtIsEnabled() ? mtEngineLabel(mtConfig().engine) : "";
  },
};
