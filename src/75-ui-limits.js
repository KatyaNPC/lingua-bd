/* ------------------------------------------------------------------
 * Lingua — known limits page
 *
 * Everything the plugin genuinely cannot do, written down in the client
 * instead of buried in a README. If a claim here is wrong, the bug is in
 * the code, not in the user's expectations.
 * ------------------------------------------------------------------ */

const LIMIT_KEYS = [
  "limits.usage",
  "limits.usage_stream",
  "limits.relay",
  "limits.cache",
  "limits.reasoning",
  "limits.context",
  "limits.dom",
  "limits.tos",
  "limits.keys",
  "limits.mt_privacy",
  "limits.channel_context",
  "limits.locales",
];

function LimitsPage() {
  useBus();
  return h(
    "div",
    null,
    h(Note, { tone: "info" }, t("limits.intro")),
    h("div", { style: { marginTop: 16 } },
      LIMIT_KEYS.map((key, i) =>
        h(
          "div",
          { key, style: { borderTop: i === 0 ? "none" : "1px solid var(--lq-border)", padding: "12px 0" } },
          h("div", { style: { color: "var(--lq-head)", fontSize: 13, fontWeight: 600, marginBottom: 4 } },
            t("limits.title") + " #" + (i + 1)),
          h("div", { style: { color: "var(--lq-text)", fontSize: 12.5, lineHeight: 1.6 } }, t(key))
        )
      )
    ),
    h("div", { style: { marginTop: 20 } }, h(Disclaimer, null))
  );
}
