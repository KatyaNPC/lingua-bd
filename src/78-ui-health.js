/* ------------------------------------------------------------------
 * Lingua — self-check page
 *
 * Every surface this plugin draws is a DOM injection, and all of them fail
 * silently by design (a broken selector must not crash the client). The cost
 * of that safety is that a failure looks like "the feature is weird". This
 * page turns each injection point into a visible line: hit or miss.
 * ------------------------------------------------------------------ */

function collectHealth() {
  const rows = [];
  const push = (key, ok, detail) => rows.push({ key, ok: !!ok, detail: detail || "" });

  /* --- in-channel translation bar --- */
  const bar = document.querySelector(".lq-bar");
  push("health.translate_bar", bar, bar ? "" : t("health.missing"));

  /* --- message hover control (row button, else fallback chip) --- */
  const rowButton = document.querySelector('.lq-tool-btn[data-lingua]');
  const hoverChip = document.getElementById("lingua-msgbar");
  push(
    "health.toolbar_button",
    rowButton || hoverChip,
    rowButton ? t("health.in_toolbar") : hoverChip ? t("health.fallback_chip") : t("health.missing")
  );

  /* --- context menu patches --- */
  push("health.context_menu", _contextMenuPatch, _contextMenuPatch ? "" : _contextMenuStatus || t("health.missing"));
  push("health.dom_menu", _menuObserver, _menuObserver ? "" : _domMenuStatus || t("health.missing"));

  /* --- composer writability (Slate editor present) --- */
  const editor = readEditorEl();
  push("health.slate", editor, editor ? "" : t("health.missing"));

  /* --- machine translation --- */
  const mt = mtConfig();
  push(
    "health.mt",
    true,
    `${mt.enabled ? t("health.on") : t("health.off")} · ${mtEngineLabel(mt.engine)}`
  );

  /* --- api kill switch --- */
  push("health.api", !apiDisabled(), apiDisabled() ? t("api.badge") : t("health.on"));

  /* --- translation target --- */
  const settings = getSettings();
  push(
    "health.target",
    true,
    `${languageLabel(settings.translate.targetLang)} → ${languageLabel(incomingTargetLang())}${
      settings.translate.targetLangDetected ? "" : " · " + t("health.target_pending")
    }`
  );

  /* --- ledger --- */
  const ledger = loadLedger();
  push("health.ledger", true, `${ledger.totals.requests} ${t("usage.requests")}`);

  push("health.version", true, PLUGIN_VERSION);

  /* --- runtime environment, for compatibility reports --- */
  push("health.env", true, describeEnvironment());
  return rows;
}

/** Client and library versions, best effort — null becomes "?" */
function describeEnvironment() {
  const parts = [];

  try {
    const ua = String(navigator.userAgent || "");
    const discord = (ua.match(/Discord\/([\d.]+)/i) || [])[1];
    const electron = (ua.match(/Electron\/([\d.]+)/i) || [])[1];
    if (discord) parts.push(`Discord ${discord}`);
    if (electron) parts.push(`Electron ${electron}`);
  } catch {
    /* ignore */
  }

  try {
    const bd = (BdApi && (BdApi.version || (BdApi.meta && BdApi.meta.version))) || "";
    parts.push(bd ? `BD ${bd}` : `BD ${BdApi && BdApi.ContextMenu ? "api" : "?"}`);
  } catch {
    parts.push("BD ?");
  }

  return parts.join(" · ");
}

/** Re-run every installer whose surface is currently missing. */
function repairSurfaces() {
  const steps = [
    () => installContextMenu(),
    () => installDomMenuInjection(),
    () => {
      if (!document.querySelector(".lq-tool-btn[data-lingua]")) installToolbarButtons();
    },
    () => {
      if (!document.querySelector(".lq-bar")) TranslateBar.install();
    },
  ];
  for (const step of steps) {
    try {
      step();
    } catch (err) {
      Log.warn("remount failed", err);
    }
  }
}

function HealthPage() {
  const react = R();
  const [rows, setRows] = react.useState(() => collectHealth());
  const [checkedAt, setCheckedAt] = react.useState(Date.now());

  const rerun = () => {
    setRows(collectHealth());
    setCheckedAt(Date.now());
  };

  const repair = () => {
    repairSurfaces();
    // Give the installers a moment to attach before reporting.
    setTimeout(rerun, 400);
  };

  const failing = rows.filter((r) => !r.ok).length;

  return h(
    "div",
    null,
    h(
      "div",
      { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, gap: 12 } },
      h("div", { className: "lq-field-hint" }, t("health.intro")),
      h(
        "div",
        { style: { display: "flex", gap: 8, flex: "none" } },
        h(Btn, { size: "sm", variant: "primary", onClick: repair }, t("health.repair")),
        h(Btn, { size: "sm", variant: "secondary", onClick: rerun }, t("health.rerun"))
      )
    ),

    failing
      ? h("div", { style: { marginBottom: 12 } }, h(Note, { tone: "warn" }, t("health.summary_missing", { count: failing })))
      : h("div", { style: { marginBottom: 12 } }, h(Note, { tone: "info" }, t("health.summary_ok"))),

    h(
      Panel,
      { title: null, pad: false },
      h(
        "table",
        { className: "lq-table" },
        h(
          "tbody",
          null,
          rows.map((row) =>
            h(
              "tr",
              { key: row.key },
              h(
                "td",
                { style: { width: 120, whiteSpace: "nowrap" } },
                row.ok ? h(Badge, { tone: "ok" }, "OK") : h(Badge, { tone: "danger" }, t("health.bad"))
              ),
              h("td", null, t(row.key)),
              h("td", { style: { color: "var(--lq-muted)", fontSize: 12 } }, row.detail)
            )
          )
        )
      )
    ),

    h(
      "div",
      { style: { marginTop: 10, display: "flex", gap: 8 } },
      h("span", { className: "lq-field-hint" }, shortDateTime(checkedAt))
    ),

    h("div", { style: { marginTop: 20 } }, h(Disclaimer, null))
  );
}
