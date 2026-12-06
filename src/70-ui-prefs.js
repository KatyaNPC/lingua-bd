/* ------------------------------------------------------------------
 * Lingua — preferences page
 * ------------------------------------------------------------------ */

function PreferencesPage() {
  const react = R();
  useBus();
  const settings = getSettings();
  const [detectedHint, setDetectedHint] = react.useState(null);

  const patch = (path, value) => {
    const next = JSON.parse(JSON.stringify(getSettings()));
    setPath(next, path, value);
    _settingsCache = next;
    Store.write(Store.KEYS.settings, next);
    UiBus.emit();
  };

  const providerCount = getEnabledProviders().length;

  return h(
    "div",
    null,

    h(SectionTitle, null, t("prefs.ui_locale")),
    h(
      Panel,
      { title: null },
      h(Field, { label: t("prefs.ui_locale"), hint: t("prefs.ui_locale_hint") },
        h(Select, {
          value: settings.uiLocale || "en",
          options: SUPPORTED_UI_LOCALES.map((code) => ({ value: code, label: languageLabel(code) })),
          onChange: (v) => {
            patch("uiLocale", v);
            // The bar is plain DOM; rebuild it now so its labels follow.
            TranslateBar.refreshLanguage();
          },
        })
      ),
      h("div", { className: "lq-field-hint" },
        `${t("common.none")}: ${Object.keys(LOCALE_DICTS).length} / ${SUPPORTED_UI_LOCALES.length}`)
    ),

    h(SectionTitle, null, t("prefs.translate")),
    h(
      Panel,
      { title: null },
      h(Toggle, {
        label: t("prefs.back_translation"),
        hint: t("prefs.back_hint"),
        checked: settings.translate.showBackTranslation,
        onChange: (v) => patch("translate.showBackTranslation", v),
      }),
      h(Toggle, {
        label: t("prefs.badge"),
        checked: settings.translate.showBadgeOnHover,
        onChange: (v) => patch("translate.showBadgeOnHover", v),
      }),
      h(Toggle, {
        label: t("prefs.context_menu"),
        checked: settings.translate.showInContextMenu,
        onChange: (v) => patch("translate.showInContextMenu", v),
      }),
      h(
        "div",
        { className: "lq-row", style: { marginTop: 10 } },
        h(Field, { label: t("prefs.source_lang") },
          h(LanguageSelect, {
            allowAuto: true,
            value: settings.translate.sourceLang,
            onChange: (v) => patch("translate.sourceLang", v),
          })),
        h(Field, { label: t("prefs.target_lang") },
          h(LanguageSelect, {
            value: settings.translate.targetLang,
            onChange: (v) => patch("translate.targetLang", v),
          })),
        h(Field, { label: t("prefs.default_model") },
          h(ModelSelect, {
            value: settings.translate.modelRef || "",
            onChange: (v) => patch("translate.modelRef", v || null),
          }))
      ),
      providerCount === 0 ? h(Note, { tone: "info" }, t("chat.configure_first")) : null
    ),

    h(SectionTitle, null, t("mt.title")),
    h(
      Panel,
      { title: null },
      h(Toggle, {
        label: t("mt.enabled"),
        hint: t("mt.enabled_hint"),
        checked: mtIsEnabled(),
        onChange: (v) => {
          patch("mt.enabled", v);
          UiBus.emit();
        },
      }),
      h(Field, { label: t("mt.engine") },
        h(Select, {
          value: mtConfig().engine,
          options: MT_ENGINES.map((e) => ({ value: e.id, label: e.name })),
          onChange: (v) => {
            patch("mt.engine", v);
            UiBus.emit();
          },
        })),
      (mtConfig().engine || "mymemory") === "mymemory"
        ? h(Field, { label: t("mt.email"), optional: true, hint: t("mt.email_hint") },
            h(TextInput, {
              mono: true,
              value: mtConfig().email || "",
              onChange: (v) => patch("mt.email", v),
            }))
        : null,
      mtConfig().engine === "libretranslate"
        ? h(
            "div",
            null,
            h(Field, { label: t("mt.endpoint") },
              h(TextInput, {
                mono: true,
                value: mtConfig().libreEndpoint,
                onChange: (v) => patch("mt.libreEndpoint", v),
              })),
            h(Field, { label: t("mt.libre_key"), optional: true },
              h(TextInput, {
                mono: true,
                type: "password",
                value: mtConfig().libreKey || "",
                onChange: (v) => patch("mt.libreKey", v),
              }))
          )
        : null,
      h(
        "div",
        { style: { display: "flex", gap: 8, marginTop: 4 } },
        h(
          Btn,
          {
            size: "sm",
            variant: "secondary",
            onClick: async () => {
              try {
                const result = await MT.testEngine();
                LqDialog.toast(t("mt.test_ok", { text: truncate(result.out, 60) }), "success");
              } catch (err) {
                LqDialog.toast(String(err.message || err), "error");
              }
            },
          },
          t("mt.test")
        )
      ),
      h("div", { className: "lq-field-hint", style: { marginTop: 10 } }, t("mt.note"))
    ),

    h(SectionTitle, null, t("api.title")),
    h(
      Panel,
      { title: null },
      h(Toggle, {
        label: t("api.disabled"),
        hint: t("api.disabled_hint"),
        checked: apiDisabled(),
        onChange: (v) => {
          patch("api.disabled", v);
          UiBus.emit();
        },
      })
    ),

    h(SectionTitle, null, t("prefs.chat")),
    h(
      Panel,
      { title: null },
      h(Field, { label: t("prefs.default_model") },
        h(ModelSelect, {
          value: settings.chat.modelRef || "",
          onChange: (v) => patch("chat.modelRef", v || null),
        })),
      h(Toggle, {
        label: t("prefs.store_text"),
        hint: t("prefs.store_text_hint"),
        checked: settings.privacy.storeMessageText,
        onChange: (v) => patch("privacy.storeMessageText", v),
      })
    ),

    h(SectionTitle, null, t("prefs.advanced")),
    h(
      Panel,
      { title: null },
      h(Field, { label: t("prefs.stream_usage"), hint: t("prefs.stream_usage_hint") },
        h(Select, {
          value: settings.advanced.streamUsageMode,
          options: [
            { value: "auto", label: t("common.auto") },
            { value: "always", label: "always" },
            { value: "never", label: "never" },
          ],
          onChange: (v) => patch("advanced.streamUsageMode", v),
        })),
      h(Toggle, {
        label: t("prefs.debug"),
        checked: settings.advanced.debug,
        onChange: (v) => patch("advanced.debug", v),
      }),
      h(Toggle, {
        label: t("prefs.check_updates"),
        hint: t("prefs.check_updates_hint"),
        checked: getSettings().update.check !== false,
        onChange: (v) => patch("update.check", v),
      }),
      h(
        "div",
        { style: { marginTop: 4, display: "flex", gap: 8 } },
        h(
          Btn,
          {
            size: "sm",
            variant: "secondary",
            onClick: () => checkForUpdate({ manual: true }),
          },
          t("prefs.check_now")
        )
      ),
      h(
        "div",
        { style: { marginTop: 12, display: "flex", gap: 8 } },
        h(Btn, {
          size: "sm",
          variant: "secondary",
          onClick: () => {
            Store.write(Store.KEYS.settings, defaultSettings());
            invalidateSettingsCache();
            UiBus.emit();
            LqDialog.toast(t("toast.saved"), { type: "success" });
          },
        }, t("common.reset"))
      )
    ),

    h("div", { style: { marginTop: 20 } }, h(Disclaimer, null))
  );
}
