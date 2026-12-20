/* ------------------------------------------------------------------
 * Lingua — UI primitives
 *
 * Deliberately small: a handful of composed components that read from the
 * `.lq-scope` design tokens. Nothing here animates.
 * ------------------------------------------------------------------ */

let _React = null;
function R() {
  if (!_React) {
    _React = BdApi.React;
    if (!_React) throw new Error("BdApi.React unavailable");
  }
  return _React;
}

function h(type, props, ...children) {
  return R().createElement(type, props, ...children);
}

function cx(...parts) {
  return parts.filter(Boolean).join(" ");
}

/* ---------------- Buttons ---------------- */

function Btn(props) {
  const { variant, size, onClick, disabled, children, title, type } = props;
  return h(
    "button",
    {
      className: "lq-btn",
      "data-variant": variant || "primary",
      "data-size": size || "md",
      onClick,
      disabled,
      title,
      type: type || "button",
    },
    children
  );
}

/* ---------------- Layout ---------------- */

function SectionTitle(props) {
  return h("div", { className: "lq-section-title" }, props.children);
}

function Card(props) {
  return h(
    "div",
    { className: "lq-card", style: props.style },
    props.label ? h("div", { className: "lq-card-label" }, props.label) : null,
    h("div", { className: "lq-card-value" }, props.value),
    props.sub ? h("div", { className: "lq-card-sub" }, props.sub) : null,
    props.children || null
  );
}

function Panel(props) {
  return h(
    "div",
    { className: "lq-panel", style: props.style },
    props.title
      ? h(
          "div",
          { className: "lq-panel-head" },
          h("span", null, props.title),
          props.action ? h("span", null, props.action) : null
        )
      : null,
    h("div", { className: props.pad === false ? null : "lq-panel-body" }, props.children)
  );
}

function Empty(props) {
  return h("div", { className: "lq-empty" }, props.children || t("common.none"));
}

function Note(props) {
  return h(
    "div",
    { className: "lq-note", "data-tone": props.tone || "warn" },
    props.children
  );
}

function Badge(props) {
  return h("span", { className: "lq-badge", "data-tone": props.tone || null }, props.children);
}

function Disclaimer() {
  return h(
    "div",
    { className: "lq-disclaimer" },
    h("span", { "aria-hidden": "true" }, "ⓘ"),
    h("span", null, t("disclaimer.ai_may_be_wrong"))
  );
}

/* ---------------- Form fields ---------------- */

function Field(props) {
  return h(
    "div",
    { className: "lq-field", style: props.style },
    props.label
      ? h("label", { className: "lq-field-label" },
          props.label,
          props.optional ? h("span", { style: { opacity: 0.6, fontWeight: 400 } }, " · " + t("common.optional")) : null
        )
      : null,
    props.children,
    props.hint ? h("div", { className: "lq-field-hint" }, props.hint) : null
  );
}

function TextInput(props) {
  return h("input", {
    className: "lq-input",
    "data-mono": props.mono ? "true" : null,
    type: props.type || "text",
    value: props.value == null ? "" : props.value,
    placeholder: props.placeholder,
    onChange: (e) => props.onChange && props.onChange(e.target.value),
    spellCheck: false,
  });
}

function TextArea(props) {
  return h("textarea", {
    className: "lq-textarea",
    value: props.value == null ? "" : props.value,
    placeholder: props.placeholder,
    rows: props.rows || 4,
    onChange: (e) => props.onChange && props.onChange(e.target.value),
  });
}

function NumberInput(props) {
  return h("input", {
    className: "lq-input",
    type: "number",
    min: props.min,
    max: props.max,
    step: props.step || "any",
    value: props.value == null ? "" : props.value,
    onChange: (e) => props.onChange && props.onChange(e.target.value === "" ? "" : Number(e.target.value)),
  });
}

function Select(props) {
  const options = props.options || [];
  return h(
    "select",
    {
      className: "lq-select",
      value: props.value == null ? "" : props.value,
      onChange: (e) => props.onChange && props.onChange(e.target.value),
    },
    options.map((opt) =>
      h("option", { key: opt.value, value: opt.value, disabled: !!opt.disabled }, opt.label)
    )
  );
}

function Toggle(props) {
  return h(
    "label",
    { className: "lq-toggle", title: props.title || "" },
    h("input", {
      type: "checkbox",
      checked: !!props.checked,
      disabled: !!props.disabled,
      onChange: (e) => props.onChange && props.onChange(e.target.checked),
    }),
    props.compact
      ? null
      : h(
          "span",
          { className: "lq-toggle-text" },
          h("span", null, props.label),
          props.hint ? h("span", { className: "lq-field-hint" }, props.hint) : null
        )
  );
}

/* ---------------- Data display ---------------- */

function Bars(props) {
  const series = props.series || [];
  const max = Math.max(1, ...series.map((d) => d.value));
  return h(
    "div",
    null,
    h(
      "div",
      { className: "lq-bars" },
      series.map((d) =>
        h(
          "div",
          { className: "lq-bar-wrap", key: d.day, title: `${d.day} · ${d.value} ${t("usage.requests")} · ${formatTokens(d.tokens || 0)} ${t("usage.tokens")}` },
          h("div", {
            className: "lq-bar",
            style: { height: Math.max(2, (d.value / max) * 100) + "%", opacity: d.value > 0 ? 1 : 0.25 },
          })
        )
      )
    ),
    h(
      "div",
      { className: "lq-bar-axis" },
      series.map((d, i) =>
        h(
          "span",
          { key: d.day },
          i === 0 || i === series.length - 1 || i === Math.floor(series.length / 2)
            ? d.day.slice(5)
            : ""
        )
      )
    )
  );
}

function DistList(props) {
  const rows = props.rows || [];
  const empty = props.emptyText || t("usage.empty");
  if (!rows.length) return h(Empty, null, empty);
  const max = Math.max(1, ...rows.map((r) => r.requests));
  return h(
    "div",
    null,
    rows.map((r) =>
      h(
        "div",
        { className: "lq-dist-row", key: r.key },
        h("div", { className: "lq-dist-name", title: r.label }, r.label),
        h(
          "div",
          { className: "lq-dist-track" },
          h("div", { className: "lq-dist-fill", style: { width: (r.requests / max) * 100 + "%" } })
        ),
        h(
          "div",
          { className: "lq-dist-amount" },
          `${r.requests} · ${formatTokens(r.tokens || 0)}`
        )
      )
    )
  );
}

/* ---------------- Selectors ---------------- */

function LanguageSelect(props) {
  const options = LANGUAGE_CODES.filter((c) => (props.allowAuto ? true : c !== "auto")).map((c) => ({
    value: c,
    label: languageLabel(c),
  }));
  return h(Select, { value: props.value, options, onChange: props.onChange });
}

function ModelSelect(props) {
  const all = listAllModelChoices();
  // Embedding / speech / image endpoints can't translate — keep them out of
  // a 75-entry picker so people can find a chat model.
  const chatOnly = all.filter((c) => !isNonChatModelId(c.model.id));
  const choices = chatOnly.length ? chatOnly : all;
  if (!choices.length) {
    return h("div", { className: "lq-field-hint" }, t("chat.configure_first"));
  }
  const groups = new Map();
  for (const c of choices) {
    if (!groups.has(c.provider.id)) groups.set(c.provider.id, { name: c.provider.name, items: [] });
    groups.get(c.provider.id).items.push(c);
  }
  const options = [{ value: "", label: "—" }];
  for (const [id, group] of groups) {
    for (const c of group.items) {
      options.push({
        value: c.ref,
        label: `${group.name} · ${c.model.id}${c.model.unlisted ? " · " + t("providers.unlisted_model") : ""}`,
      });
    }
  }
  return h(Select, { value: props.value || "", options, onChange: props.onChange });
}

/* ---------------- Root ---------------- */

function Scope(props) {
  return h("div", { className: "lq-scope", style: props.style }, props.children);
}
