/* ------------------------------------------------------------------
 * Lingua — plugin entry
 * ------------------------------------------------------------------ */

/**
 * One-time corrections for settings written by earlier builds.
 *
 * Google's free translation endpoint is unreachable on some networks, so
 * anyone still on that default is moved once to an engine that answers
 * everywhere. A deliberate later choice is never touched, because the
 * migration flag is set after the first run.
 */
function migrateLegacyDefaults() {
  try {
    const settings = getSettings();
    if (settings.mt && settings.mt.engine === "google-free" && !settings.mt.engineMigrated) {
      saveSettings({ mt: { engine: "mymemory", engineMigrated: true } });
      Log.info("migrated default MT engine to mymemory");
    }
  } catch (err) {
    Log.warn("migration failed", err);
  }
}

class LinguaPlugin {  constructor(meta) {
    this.meta = meta;
    this.started = false;
  }

  start() {
    try {
      injectStyles();
      // Purge anything an earlier build injected into the message rows before
      // installing the current control. Otherwise both can end up on screen.
      removeMessageBadges();
      migrateLegacyDefaults();
      detectAndFreezeLocale();
      ensureTargetLangDefault();
      ensureIncomingTargetLang();
      installUserAreaButton();
      installHotkey();
      installContextMenu();
      installDomMenuInjection();
      installPointerTracker();
      installToolbarButtons();
      MessageHoverBar.install();
      TranslateBar.install();
      this.started = true;
      Log.info(`started v${PLUGIN_VERSION} (${activeLocale()})`);

      // Ask GitHub once, after the client has settled. Failure is silent.
      setTimeout(() => {
        try {
          checkForUpdate().catch(() => {});
        } catch (err) {
          Log.info("update check skipped", err);
        }
      }, 4000);
    } catch (err) {
      Log.error("start failed", err);
      LqDialog.toast(`${PLUGIN_ID}: ${err.message || err}`, "error");
    }
  }

  stop() {
    // Each surface is removed on its own: one throwing must not strand the
    // rest on screen, which is exactly how the translate bar survived a
    // disable.
    const steps = [
      ["console", () => ConsoleUI.hide()],
      ["assistant", () => ChatUI.hide()],
      ["translation bar", () => TranslateBar.uninstall()],
      ["toolbar buttons", () => removeToolbarButtons()],
      ["hover control", () => MessageHoverBar.uninstall()],
      ["message badges", () => removeMessageBadges()],
      ["translated messages", () => MessageTranslation.restoreAll()],
      ["context menu", () => uninstallContextMenu()],
      ["menu observer", () => uninstallDomMenuInjection()],
      ["user area button", () => removeUserAreaButton()],
      ["hotkey", () => removeHotkey()],
      ["styles", () => removeStyles()],
    ];

    for (const [name, fn] of steps) {
      try {
        fn();
      } catch (err) {
        Log.warn(`stop: ${name} failed`, err);
      }
    }

    // Whatever the steps managed, nothing of ours may remain on screen.
    const purge = () => {
      try {
        document
          .querySelectorAll(
            ".lq-bar, .lq-tool-btn[data-lingua], #lingua-msgbar, #lingua-userarea-btn, .lq-picker, .lq-badge-btn"
          )
          .forEach((el) => el.remove());
      } catch {
        /* ignore */
      }
    };
    purge();
    setTimeout(purge, 900);

    this.started = false;
    Log.info("stopped");
  }

  /** BetterDiscord's plugin settings panel: a launcher, not the console itself. */
  getSettings() {
    return [
      {
        type: "switch",
        name: "Translation bar",
        note: "Show the translation bar above the message editor.",
        id: "translate.enabled",
        value: getSettings().translate.enabled,
      },
      {
        type: "switch",
        name: "Hover badge",
        note: "Show a translate button when hovering a message.",
        id: "translate.showBadgeOnHover",
        value: getSettings().translate.showBadgeOnHover,
      },
      {
        type: "switch",
        name: "Right-click menu",
        note: "Add translation entries to the message context menu.",
        id: "translate.showInContextMenu",
        value: getSettings().translate.showInContextMenu,
      },
    ];
  }

  getSettingsPanel() {
    const panel = document.createElement("div");
    panel.className = "lq-scope";
    panel.style.cssText = "padding:16px;display:flex;flex-direction:column;gap:10px;";

    const brand = document.createElement("div");
    brand.style.cssText = "display:flex;align-items:center;gap:10px;margin-bottom:2px;";

    const logo = document.createElement("img");
    logo.src = PLUGIN_ICON;
    logo.alt = "";
    logo.width = 36;
    logo.height = 36;
    logo.style.cssText = "border-radius:9px;display:block;flex:none;";

    const titles = document.createElement("div");
    const nameEl = document.createElement("div");
    nameEl.style.cssText = "font-weight:700;font-size:15px;line-height:1.2;";
    nameEl.textContent = t("app.name");
    const versionEl = document.createElement("div");
    versionEl.className = "lq-field-hint";
    versionEl.textContent = `v${PLUGIN_VERSION}`;
    titles.appendChild(nameEl);
    titles.appendChild(versionEl);

    brand.appendChild(logo);
    brand.appendChild(titles);
    panel.appendChild(brand);

    const intro = document.createElement("div");
    intro.className = "lq-field-hint";
    intro.textContent = t("app.tagline");
    panel.appendChild(intro);

    const openBtn = document.createElement("button");
    openBtn.className = "lq-btn";
    openBtn.textContent = t("menu.open_console");
    openBtn.addEventListener("click", () => ConsoleUI.show("cost"));
    panel.appendChild(openBtn);

    const chatBtn = document.createElement("button");
    chatBtn.className = "lq-btn";
    chatBtn.setAttribute("data-variant", "secondary");
    chatBtn.textContent = t("chat.title");
    chatBtn.addEventListener("click", () => ChatUI.toggle());
    panel.appendChild(chatBtn);

    for (const item of this.getSettings()) {
      const row = document.createElement("label");
      row.className = "lq-toggle";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = !!item.value;
      input.addEventListener("change", () => {
        const [group, key] = item.id.split(".");
        const next = JSON.parse(JSON.stringify(getSettings()));
        setPath(next, `${group}.${key}`, input.checked);
        _settingsCache = next;
        Store.write(Store.KEYS.settings, next);
        if (key === "showBadgeOnHover") {
          // Turning it off must also remove buttons already cloned into the
          // message toolbars, not just the fallback chip.
          if (input.checked) installToolbarButtons();
          else {
            removeToolbarButtons();
            MessageHoverBar.hide();
          }
        }
        if (key === "enabled") {
          if (input.checked) TranslateBar.install();
          else TranslateBar.uninstall();
        }
      });
      const text = document.createElement("span");
      text.className = "lq-toggle-text";
      const label = document.createElement("span");
      label.textContent = item.name;
      const note = document.createElement("span");
      note.className = "lq-field-hint";
      note.textContent = item.note;
      text.appendChild(label);
      text.appendChild(note);
      row.appendChild(input);
      row.appendChild(text);
      panel.appendChild(row);
    }

    const footer = document.createElement("div");
    footer.className = "lq-field-hint";
    footer.textContent = t("disclaimer.ai_may_be_wrong");
    panel.appendChild(footer);

    return panel;
  }
}

/**
 * Debug surface. Attached to the exported class so tests (and curious
 * users) can exercise the billing math without a running client. Nothing
 * here is used by the plugin itself.
 */
LinguaPlugin.__debug = {
  PLUGIN_VERSION,
  complete,
  buildChatPayload,
  registerDiscoveredModels,
  TranslationCache,
  MessageTranslation,
  MT_ENGINES,
  mtLang,
  guessSourceLang,
  splitForMT,
  engineOrder,
  enabledTargets,
  defaultTargetLang,
  ensureTargetLangDefault,
  ensureIncomingTargetLang,
  incomingTargetLang,
  TranslationCache,
  translationVariant,
  extractProtected,
  restoreProtected,
  normalizeMessageText,
  splitRichMarkers,
  buildTranslationMessages,
  stripTranslationWrapping,
  parseVersion,
  isNewerVersion,
  checkForUpdate,
  readChannelContext,
  formatChannelContext,
  collectionToArray,
  estimateTokens,
  parseUsage,
  findBuiltinModel,
  resolveModel,
  makeModelRef,
  splitModelRef,
  fillTargetPrompt,
  normalizeUiLocale,
  detectAndFreezeLocale,
  recordUsage,
  loadLedger,
  clearLedger,
  ledgerToday,
  ledgerThisMonth,
  ledgerSeries,
  bucketRows,
  conversationUsageSummary,
  getSettings,
  saveSettings,
  invalidateSettingsCache,
  loadProviders,
  saveProviders,
  createProvider,
  loadTargets,
  saveTargets,
  dayKeyOf,
  monthKeyOf,
  formatTokens,
  t,
  registerLocale,
  LOCALE_DICTS,
  SUPPORTED_UI_LOCALES,
  MODEL_REGISTRY,
  Store,
};
