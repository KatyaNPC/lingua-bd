/* ------------------------------------------------------------------
 * Lingua — runtime log page
 *
 * Shows the in-memory ring buffer and exports it as a text file, so a user
 * reporting a bug can attach one file instead of retyping console output.
 * ------------------------------------------------------------------ */

const LOG_LEVELS = ["all", "debug", "info", "warn", "error"];

function formatLogTime(at) {
  try {
    return new Date(at).toLocaleTimeString();
  } catch {
    return String(at);
  }
}

function logExportText(entries) {
  const lines = [
    `${t("app.name")} ${PLUGIN_VERSION} — ${new Date().toISOString()}`,
    `locale: ${activeLocale()} · entries: ${entries.length}`,
    "",
  ];
  for (const entry of entries) {
    lines.push(`[${formatLogTime(entry.at)}] ${entry.level.toUpperCase().padEnd(5)} ${entry.text}`);
  }
  return lines.join("\n");
}

function LogPage() {
  const react = R();
  const [entries, setEntries] = react.useState(() => Log.entries());
  const [level, setLevel] = react.useState("all");
  const boxRef = react.useRef(null);
  const pinnedRef = react.useRef(true);

  react.useEffect(() => {
    let timer = null;
    const refresh = () => {
      timer = null;
      setEntries(Log.entries());
    };
    const unsubscribe = Log.subscribe(() => {
      // Coalesce bursts: a translation can emit several lines at once.
      if (timer) return;
      timer = setTimeout(refresh, 250);
    });
    return () => {
      unsubscribe();
      if (timer) clearTimeout(timer);
    };
  }, []);

  react.useEffect(() => {
    const box = boxRef.current;
    if (!box || !pinnedRef.current) return;
    box.scrollTop = box.scrollHeight;
  }, [entries]);

  const visible = entries.filter((entry) => level === "all" || entry.level === level);

  const onScroll = () => {
    const box = boxRef.current;
    if (!box) return;
    pinnedRef.current = box.scrollHeight - box.scrollTop - box.clientHeight < 30;
  };

  const copyAll = async () => {
    try {
      await navigator.clipboard.writeText(logExportText(entries));
      LqDialog.toast(t("logs.copied"), "success");
    } catch {
      LqDialog.toast(t("common.error"), "error");
    }
  };

  const exportAll = () => {
    try {
      const blob = new Blob([logExportText(entries)], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `lingua-log-${dayKeyOf(Date.now())}.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      LqDialog.toast(t("logs.exported"), "success");
    } catch (err) {
      LqDialog.toast(t("toast.failed", { error: err.message || String(err) }), "error");
    }
  };

  return h(
    "div",
    null,
    h(
      "div",
      { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 12 } },
      h("div", { className: "lq-field-hint" }, t("logs.intro")),
      h(
        "div",
        { style: { display: "flex", gap: 8, flex: "none", alignItems: "center" } },
        h(Select, {
          value: level,
          options: LOG_LEVELS.map((id) => ({
            value: id,
            label: id === "all" ? t("logs.level_all") : id.toUpperCase(),
          })),
          onChange: setLevel,
        }),
        h(Btn, { size: "sm", variant: "secondary", onClick: () => Log.clear() }, t("logs.clear")),
        h(Btn, { size: "sm", variant: "secondary", onClick: copyAll }, t("logs.copy")),
        h(Btn, { size: "sm", variant: "primary", onClick: exportAll }, t("logs.export"))
      )
    ),

    h(
      "div",
      {
        ref: boxRef,
        className: "lq-log-box",
        onScroll,
      },
      visible.length
        ? visible.map((entry, index) =>
            h(
              "div",
              { key: `${entry.at}-${index}`, className: "lq-log-line", "data-level": entry.level },
              h("span", { className: "lq-log-time" }, formatLogTime(entry.at)),
              h("span", { className: "lq-log-level" }, entry.level.toUpperCase()),
              h("span", { className: "lq-log-text" }, entry.text),
              entry.count > 1 ? h("span", { className: "lq-log-count" }, `×${entry.count}`) : null
            )
          )
        : h("div", { className: "lq-log-empty" }, t("logs.empty"))
    ),

    h(
      "div",
      { style: { marginTop: 8, display: "flex", justifyContent: "space-between" } },
      h("span", { className: "lq-field-hint" }, t("logs.note")),
      h("span", { className: "lq-field-hint" }, `${visible.length} / ${entries.length}`)
    )
  );
}
