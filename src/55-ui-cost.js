/* ------------------------------------------------------------------
 * Lingua — usage page
 *
 * Requests and tokens only. Lingua does not price anything: a cost figure
 * computed from a local rate table was never the truth and it was wrong
 * the moment two vendors billed in different currencies.
 * ------------------------------------------------------------------ */

function CostPage() {
  const react = R();
  useBus();
  const [seriesDays, setSeriesDays] = react.useState(14);
  const [detailLimit, setDetailLimit] = react.useState(50);

  const ledger = loadLedger();
  const today = ledgerToday();
  const month = ledgerThisMonth();
  const totals = ledger.totals;
  const series = ledgerSeries(seriesDays).map((d) => ({ day: d.day, value: d.requests, tokens: d.tokens }));

  const yesterday = (() => {
    const d = new Date(Date.now() - 86400000);
    return ledger.days[dayKeyOf(d.getTime())] || { requests: 0 };
  })();
  const delta =
    yesterday.requests > 0 ? (today.requests - yesterday.requests) / yesterday.requests : null;

  const providerRows = bucketRows(totals.byProvider, (key) => {
    const provider = getProvider(key);
    return provider ? provider.name : key || t("common.unknown");
  });

  const modelRows = bucketRows(totals.byModel, (key) => key.split("::").slice(1).join("::") || key);
  const categoryRows = bucketRows(totals.byCategory, (key) => key);

  const onExport = () => {
    try {
      const payload = exportLedger();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `lingua-usage-${dayKeyOf(Date.now())}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (err) {
      Log.error("export failed", err);
    }
  };

  const onImport = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json";
    input.addEventListener("change", () => {
      const file = input.files && input.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          importLedger(JSON.parse(String(reader.result)));
          UiBus.emit();
        } catch (err) {
          LqDialog.toast(t("toast.failed", { error: err.message || String(err) }), "error");
        }
      };
      reader.readAsText(file);
    });
    input.click();
  };

  const onClear = () => {
    LqDialog.showConfirmationModal(t("usage.clear"), t("usage.clear_confirm"), {
      confirmText: t("common.delete"),
      cancelText: t("common.cancel"),
      danger: true,
      onConfirm: () => {
        clearLedger();
        UiBus.emit();
      },
    });
  };

  const recent = ledger.entries.slice(-detailLimit).reverse();

  return h(
    "div",
    null,

    /* ---- summary cards ---- */
    h(
      "div",
      { className: "lq-cards" },
      h(Card, {
        label: t("usage.today"),
        value: String(today.requests),
        sub:
          t("usage.requests") +
          (delta == null ? "" : ` · ${delta >= 0 ? "+" : ""}${(delta * 100).toFixed(0)}%`) +
          " · " + formatTokens((today.prompt || 0) + (today.completion || 0)) + " " + t("usage.tokens"),
      }),
      h(Card, {
        label: t("usage.month"),
        value: String(month.requests),
        sub: formatTokens((month.prompt || 0) + (month.completion || 0)) + " " + t("usage.tokens"),
      }),
      h(Card, {
        label: t("usage.alltime"),
        value: String(totals.requests),
        sub:
          formatTokens(totals.promptTokens + totals.completionTokens) + " " + t("usage.tokens"),
      })
    ),

    /* ---- trend ---- */
    h(
      "div",
      { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 28 } },
      h("div", { className: "lq-section-title", style: { margin: 0 } }, t("usage.trend", { days: seriesDays })),
      h(
        "div",
        { style: { display: "flex", gap: 6 } },
        [7, 14, 30].map((d) =>
          h(
            Btn,
            {
              key: d,
              size: "sm",
              variant: seriesDays === d ? "primary" : "secondary",
              onClick: () => setSeriesDays(d),
            },
            String(d) + "d"
          )
        )
      )
    ),
    h("div", { style: { marginTop: 12 } }, h(Panel, { title: null }, h(Bars, { series }))),

    /* ---- distribution ---- */
    h(
      "div",
      { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 12 } },
      h(Panel, { title: t("usage.by_provider") }, h(DistList, { rows: providerRows })),
      h(Panel, { title: t("usage.by_category") }, h(DistList, { rows: categoryRows }))
    ),

    h("div", { style: { marginTop: 12 } },
      h(Panel, { title: t("usage.by_model") }, h(DistList, { rows: modelRows.slice(0, 12) }))
    ),

    /* ---- detail table ---- */
    h(
      "div",
      { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 28 } },
      h("div", { className: "lq-section-title", style: { margin: 0 } }, t("usage.details")),
      h(
        "div",
        { style: { display: "flex", gap: 8 } },
        h(Btn, { size: "sm", variant: "secondary", onClick: onExport }, t("usage.export")),
        h(Btn, { size: "sm", variant: "secondary", onClick: onImport }, t("usage.import")),
        h(Btn, { size: "sm", variant: "danger", onClick: onClear }, t("usage.clear"))
      )
    ),

    h(
      "div",
      { style: { marginTop: 12 } },
      h(
        Panel,
        { pad: false, title: null },
        recent.length
          ? h(
              "table",
              { className: "lq-table" },
              h(
                "thead",
                null,
                h(
                  "tr",
                  null,
                  h("th", null, t("usage.th.time")),
                  h("th", null, t("usage.th.activity")),
                  h("th", null, t("usage.th.provider")),
                  h("th", null, t("usage.th.model")),
                  h("th", { className: "num" }, t("usage.th.in")),
                  h("th", { className: "num" }, t("usage.th.out"))
                )
              ),
              h(
                "tbody",
                null,
                recent.map((e) =>
                  h(
                    "tr",
                    { key: e.id },
                    h("td", { style: { color: "var(--lq-muted)", whiteSpace: "nowrap" } }, shortDateTime(e.ts)),
                    h("td", null, e.category),
                    h("td", null, e.providerName || e.providerId || "—"),
                    h("td", { style: { fontFamily: "var(--lq-mono)", fontSize: 11.5 } }, e.modelId || "—"),
                    h("td", { className: "num" }, formatTokens(e.prompt)),
                    h(
                      "td",
                      { className: "num" },
                      formatTokens(e.completion),
                      e.estimated ? h(Badge, { tone: "warn" }, "≈") : null
                    )
                  )
                )
              )
            )
          : h(Empty, null, t("usage.empty"))
      )
    ),

    recent.length >= detailLimit
      ? h(
          "div",
          { style: { textAlign: "center", marginTop: 12 } },
          h(Btn, { size: "sm", variant: "ghost", onClick: () => setDetailLimit((n) => n + 100) }, t("common.loading"))
        )
      : null,

    h("div", { style: { height: 24 } })
  );
}
