/* ------------------------------------------------------------------
 * Lingua — providers & models page
 * ------------------------------------------------------------------ */

function ProvidersPage() {
  const react = R();
  useBus();
  const providers = loadProviders();
  const [editing, setEditing] = react.useState({});
  const [testing, setTesting] = react.useState(null);
  const [discovering, setDiscovering] = react.useState(null);
  const [expandedModel, setExpandedModel] = react.useState(null);
  const [manualIds, setManualIds] = react.useState({});

  const addProvider = () => {
    const list = loadProviders();
    const provider = createProvider("openai");
    list.push(provider);
    saveProviders(list);
    setEditing((prev) => ({ ...prev, [provider.id]: true }));
    UiBus.emit();
  };

  const patchProvider = (id, patch) => {
    const list = loadProviders();
    const idx = list.findIndex((p) => p.id === id);
    if (idx < 0) return;
    list[idx] = { ...list[idx], ...patch };
    saveProviders(list);
    UiBus.emit();
  };

  const removeProvider = (provider) => {
    LqDialog.showConfirmationModal(
      t("providers.remove"),
      t("providers.remove_confirm", { name: provider.name }),
      {
        confirmText: t("common.delete"),
        cancelText: t("common.cancel"),
        danger: true,
        onConfirm: () => {
          saveProviders(loadProviders().filter((p) => p.id !== provider.id));
          UiBus.emit();
        },
      }
    );
  };

  const runTest = async (provider) => {
    setTesting(provider.id);
    const started = Date.now();
    try {
      const result = await testProvider(provider);
      const ms = Date.now() - started;
      if (result.ok) {
        Log.info(`provider test ok ${provider.name} models=${result.count} ${ms}ms`);
        // Remember what the vendor actually lists, so the pickers can put
        // confirmed models first and flag the ones that are gone.
        patchProvider(provider.id, {
          availableModels: (result.allIds || []).slice(0, 800),
          checkedAt: Date.now(),
        });
        // Registering discovered ids here is what makes the model picker
        // usable for relays whose ids exist in no built-in table.
        const added = registerDiscoveredModels(provider, result.allIds || []);
        LqDialog.toast(
          t("providers.test_ok", { count: result.count }) + (added ? ` · +${added}` : ""),
          "success"
        );
        UiBus.emit();
      } else {
        Log.warn(`provider test failed ${provider.name} ${ms}ms: ${result.error}`);
        LqDialog.toast(t("providers.test_fail", { error: result.error }), "error");
      }
    } finally {
      setTesting(null);
    }
  };

  const runDiscover = async (provider) => {
    setDiscovering(provider.id);
    try {
      const ids = await listProviderModels(provider);
      patchProvider(provider.id, { availableModels: ids.slice(0, 800), checkedAt: Date.now() });
      const added = registerDiscoveredModels(provider, ids);
      LqDialog.toast(`${ids.length} models · +${added}`, "success");
      UiBus.emit();
    } catch (err) {
      LqDialog.toast(t("providers.test_fail", { error: err.message || String(err) }), "error");
    } finally {
      setDiscovering(null);
    }
  };

  if (!providers.length) {
    return h(
      "div",
      null,
      h(Panel, { title: t("providers.title") },
        h(Empty, null, t("providers.empty")),
        h("div", { style: { textAlign: "center", marginTop: 12 } }, h(Btn, { onClick: addProvider }, t("providers.add")))
      ),
      h("div", { style: { marginTop: 12 } }, h(Note, { tone: "info" }, t("providers.official_only")))
    );
  }

  return h(
    "div",
    null,
    h(
      "div",
      { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 } },
      h("div", { className: "lq-field-hint" }, t("providers.subtitle")),
      h(Btn, { onClick: addProvider }, t("providers.add"))
    ),

    providers.map((provider) => {
      const preset = getProviderPreset(provider.kind);
      const models = listModelsForProvider(provider);
      const isEditing = editing[provider.id];

      return h(
        Panel,
        {
          key: provider.id,
          title: null,
          style: { marginBottom: 12 },
        },
        h(
          "div",
          null,
          h(
            "div",
            { style: { display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center" } },
            h(
              "div",
              { style: { display: "flex", gap: 10, alignItems: "center", minWidth: 0 } },
              h("div", { style: { color: "var(--lq-head)", fontWeight: 600 } }, provider.name),
              h(Badge, { tone: "brand" }, preset.name),
              provider.relay ? h(Badge, { tone: "warn" }, "relay") : null,
              provider.apiKey ? h(Badge, { tone: "ok" }, "key") : h(Badge, { tone: "danger" }, "no key")
            ),
            h(
              "div",
              { style: { display: "flex", gap: 8 } },
              h(Btn, { size: "sm", variant: "secondary", onClick: () => setEditing((p) => ({ ...p, [provider.id]: !p[provider.id] })) },
                isEditing ? t("common.close") : t("common.edit")),
              h(Btn, { size: "sm", variant: "secondary", disabled: testing === provider.id, onClick: () => runTest(provider) },
                testing === provider.id ? t("providers.testing") : t("providers.test")),
              billingUrlFor(provider)
                ? h(Btn, { size: "sm", variant: "ghost", title: billingUrlFor(provider), onClick: () => openExternal(billingUrlFor(provider)) },
                    t("providers.billing"))
                : null,
              h(Btn, { size: "sm", variant: "danger", onClick: () => removeProvider(provider) }, t("providers.remove"))
            )
          ),

          provider.relay ? h("div", { style: { marginTop: 10 } }, h(Note, null, t("providers.relay_warning"))) : null,

          isEditing
            ? h(
                "div",
                { style: { marginTop: 16 } },
                h(
                  "div",
                  { className: "lq-row" },
                  h(Field, { label: t("providers.name") },
                    h(TextInput, { value: provider.name, onChange: (v) => patchProvider(provider.id, { name: v }) })),
                  h(Field, { label: t("providers.kind") },
                    h(Select, {
                      value: provider.kind,
                      options: PROVIDER_PRESETS.map((p) => ({ value: p.kind, label: p.name })),
                      onChange: (v) => {
                        const np = getProviderPreset(v);
                        const prev = getProviderPreset(provider.kind);
                        const patch = {
                          kind: v,
                          baseUrl: np.baseUrl || provider.baseUrl,
                          relay: !!np.relay,
                          billingUrl: np.billing || "",
                        };
                        // Keep the default label in step with the type; a
                        // name the user typed is left alone.
                        if (!provider.name || provider.name === prev.name) patch.name = np.name;
                        patchProvider(provider.id, patch);
                      },
                    }))
                ),
                h(Field, { label: t("providers.base_url") },
                  h(TextInput, { mono: true, value: provider.baseUrl, onChange: (v) => patchProvider(provider.id, { baseUrl: v }) })),
                h(Field, { label: t("providers.api_key"), hint: t("providers.key_hint") },
                  h(TextInput, { mono: true, type: "password", value: provider.apiKey, onChange: (v) => patchProvider(provider.id, { apiKey: v }) })),
                h(Field, { label: t("providers.billing_url"), hint: t("providers.billing_hint") },
                  h(TextInput, {
                    mono: true,
                    value: billingUrlFor(provider),
                    placeholder: "https://…",
                    onChange: (v) => patchProvider(provider.id, { billingUrl: v.trim() }),
                  })),
                null,
                h(
                  "div",
                  { style: { display: "flex", gap: 8, marginTop: 4 } },
                  h(Btn, { size: "sm", variant: "secondary", disabled: discovering === provider.id, onClick: () => runDiscover(provider) },
                    discovering === provider.id ? t("common.loading") : t("providers.fetch_models"))
                ),
                h(
                  "div",
                  { style: { display: "flex", gap: 8, marginTop: 10, alignItems: "center" } },
                  h(TextInput, {
                    value: manualIds[provider.id] || "",
                    placeholder: "model-id",
                    onChange: (v) => setManualIds({ ...manualIds, [provider.id]: v }),
                  }),
                  h(
                    Btn,
                    {
                      size: "sm",
                      variant: "secondary",
                      onClick: () => {
                        const id = String(manualIds[provider.id] || "").trim();
                        if (!id) return;
                        const added = registerDiscoveredModels(provider, [id]);
                        setManualIds({ ...manualIds, [provider.id]: "" });
                        LqDialog.toast(added ? t("toast.saved") : id, added ? "success" : "");
                        UiBus.emit();
                      },
                    },
                    t("common.add")
                  )
                )
              )
            : null,

          h("div", { className: "lq-section-title", style: { marginTop: 18 } }, `${t("providers.models")} · ${models.length}`),

          h(
            "div",
            null,
            models.map((model) => {
              const key = makeModelRef(provider.id, model.id);
              const open = expandedModel === key;
              return h(
                "div",
                { key, style: { borderTop: "1px solid var(--lq-border)", padding: "8px 0" } },
                h(
                  "div",
                  { style: { display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center" } },
                  h(
                    "div",
                    { style: { display: "flex", gap: 8, alignItems: "center", minWidth: 0, flexWrap: "wrap" } },
                    h("span", { style: { fontFamily: "var(--lq-mono)", fontSize: 12, color: "var(--lq-head)" } }, model.id),
                    model.unregistered ? h(Badge, { tone: "warn" }, t("providers.unregistered")) : null,
                    model.unlisted ? h(Badge, { tone: "warn" }, t("providers.unlisted_model")) : null,
                    model.reasoning !== "none" && model.reasoning !== "unknown"
                      ? h(Badge, { tone: "brand" }, model.reasoning)
                      : null,
                    h("span", { style: { color: "var(--lq-muted)", fontSize: 11.5 } },
                      `${formatTokens(model.ctx)} ctx`)
                  ),
                  h(Btn, { size: "sm", variant: "ghost", onClick: () => setExpandedModel(open ? null : key) },
                    open ? t("common.close") : t("common.edit"))
                ),
                open ? h(ModelEditor, { provider, model }) : null
              );
            })
          )
        )
      );
    }),

    h("div", { style: { marginTop: 8 } },
      h(Note, { tone: "info" }, t("providers.metadata_note")))
  );
}

function ModelEditor(props) {
  const react = R();
  const { provider, model } = props;
  const [draft, setDraft] = react.useState(() => ({
    ctx: model.ctx || "",
    maxOut: model.maxOut || "",
    reasoning: model.reasoning || "unknown",
  }));

  const save = () => {
    setModelOverride(provider.id, model.id, {
      ctx: Number(draft.ctx) || 0,
      maxOut: Number(draft.maxOut) || 0,
      reasoning: draft.reasoning,
      updatedAt: Date.now(),
    });
    LqDialog.toast(t("toast.saved"), { type: "success" });
    UiBus.emit();
  };

  return h(
    "div",
    { style: { background: "var(--lq-bg-3)", borderRadius: 6, padding: 12, marginTop: 8 } },
    model.unregistered ? h("div", { className: "lq-field-hint", style: { marginBottom: 10 } }, t("providers.unregistered_hint")) : null,
    h(
      "div",
      { className: "lq-row" },
      h(Field, { label: t("providers.ctx") }, h(NumberInput, { value: draft.ctx, min: 0, onChange: (v) => setDraft({ ...draft, ctx: v }) })),
      h(Field, { label: t("providers.max_out") }, h(NumberInput, { value: draft.maxOut, min: 0, onChange: (v) => setDraft({ ...draft, maxOut: v }) }))
    ),
    h(
      "div",
      { className: "lq-row" },
      h(Field, { label: t("providers.reasoning") },
        h(Select, {
          value: draft.reasoning,
          options: [
            { value: "none", label: t("providers.reasoning.none") },
            { value: "effort", label: t("providers.reasoning.effort") },
            { value: "model", label: t("providers.reasoning.model") },
            { value: "unknown", label: t("providers.reasoning.unknown") },
          ],
          onChange: (v) => setDraft({ ...draft, reasoning: v }),
        }))
    ),
    h("div", { style: { marginTop: 8 } }, h(Btn, { size: "sm", onClick: save }, t("providers.save_model")))
  );
}
