/* ------------------------------------------------------------------
 * Lingua — translation targets page
 *
 * A target is a label plus an instruction. The label is cosmetic; the
 * instruction is what the model actually receives. This is the whole
 * point of the feature, so the two are edited as separate fields and the
 * description says so.
 * ------------------------------------------------------------------ */

function TargetsPage() {
  const react = R();
  useBus();
  const targets = loadTargets();
  const [editingId, setEditingId] = react.useState(null);
  const [draft, setDraft] = react.useState({ name: "", prompt: "" });

  const startAdd = () => {
    setDraft({ name: "", prompt: "" });
    setEditingId("__new__");
  };

  const startEdit = (target) => {
    setDraft({ name: target.name || "", prompt: target.prompt || "" });
    setEditingId(target.id);
  };

  const save = () => {
    const list = loadTargets();
    if (editingId === "__new__") {
      list.push({ id: uuid(), name: draft.name || t("targets.name"), prompt: draft.prompt, builtin: false });
    } else {
      const idx = list.findIndex((x) => x.id === editingId);
      if (idx < 0) return;
      list[idx] = { ...list[idx], name: draft.name, prompt: draft.prompt };
    }
    saveTargets(list);
    setEditingId(null);
    UiBus.emit();
    BdApi.UI.showToast(t("toast.saved"), { type: "success" });
  };

  const setEnabled = (target, enabled) => {
    saveTargets(loadTargets().map((t) => (t.id === target.id ? { ...t, enabled } : t)));
    UiBus.emit();
  };

  const remove = (target) => {
    LqDialog.showConfirmationModal(t("common.delete"), t("targets.delete_confirm", { name: target.name }), {
      confirmText: t("common.delete"),
      cancelText: t("common.cancel"),
      danger: true,
      onConfirm: () => {
        saveTargets(loadTargets().filter((x) => x.id !== target.id));
        UiBus.emit();
      },
    });
  };

  return h(
    "div",
    null,
    h(
      "div",
      { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 } },
      h("div", { className: "lq-field-hint" }, t("targets.subtitle")),
      h(Btn, { onClick: startAdd }, t("targets.add"))
    ),

    h("div", { style: { marginBottom: 12 } }, h(Note, { tone: "info" }, t("targets.note"))),

    editingId
      ? h(
          Panel,
          { title: editingId === "__new__" ? t("targets.add") : t("common.edit"), style: { marginBottom: 12 } },
          h(Field, { label: t("targets.name"), hint: t("targets.prompt_hint") },
            h(TextInput, { value: draft.name, placeholder: t("targets.placeholder_name"), onChange: (v) => setDraft({ ...draft, name: v }) })),
          h(Field, { label: t("targets.prompt") },
            h(TextArea, { value: draft.prompt, rows: 5, placeholder: t("targets.placeholder_prompt"), onChange: (v) => setDraft({ ...draft, prompt: v }) })),
          h(
            "div",
            { style: { display: "flex", gap: 8 } },
            h(Btn, { onClick: save }, t("common.save")),
            h(Btn, { variant: "secondary", onClick: () => setEditingId(null) }, t("common.cancel"))
          )
        )
      : null,

    targets.length
      ? targets.map((target) =>
          h(
            Panel,
            {
              key: target.id,
              title: null,
              style: { marginBottom: 10, opacity: target.enabled === false ? 0.55 : 1 },
            },
            h(
              "div",
              { style: { display: "flex", justifyContent: "space-between", gap: 12 } },
              h(
                "div",
                { style: { minWidth: 0 } },
                h(
                  "div",
                  { style: { display: "flex", gap: 8, alignItems: "center", marginBottom: 6 } },
                  h("span", { style: { color: "var(--lq-head)", fontWeight: 600 } }, target.name),
                  target.builtin ? h(Badge, null, t("targets.builtin")) : null,
                  target.locked ? h(Badge, { tone: "info" }, t("targets.locked")) : null,
                  target.enabled === false ? h(Badge, { tone: "danger" }, t("targets.disabled")) : null
                ),
                h("div", { className: "lq-field-hint", style: { fontStyle: "italic" } }, target.prompt)
              ),
              h(
                "div",
                { style: { display: "flex", gap: 8, flex: "0 0 auto", alignItems: "center" } },
                h(Toggle, {
                  compact: true,
                  checked: target.locked ? true : target.enabled !== false,
                  disabled: target.locked === true,
                  title: target.locked ? t("targets.locked_hint") : t("targets.toggle_hint"),
                  onChange: (v) => setEnabled(target, v),
                }),
                target.locked
                  ? null
                  : h(Btn, { size: "sm", variant: "secondary", onClick: () => startEdit(target) }, t("common.edit")),
                target.locked
                  ? null
                  : h(Btn, { size: "sm", variant: "danger", onClick: () => remove(target) }, t("common.delete"))
              )
            )
          )
        )
      : h(Empty, null, t("targets.empty"))
  );
}
