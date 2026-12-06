/* ------------------------------------------------------------------
 * Lingua — stylesheet
 *
 * Discord's own design tokens are used everywhere, with fallbacks for
 * the 2024+ token rename so the panel still looks native on both old and
 * new client builds. No animations: the request was a calm, premium
 * surface, not a motion demo.
 * ------------------------------------------------------------------ */

const LINGUA_CSS = `
.lq-scope {
  --lq-bg: var(--background-primary, var(--background-base-lowest, #313338));
  --lq-bg-2: var(--background-secondary, var(--background-base-low, #2b2d31));
  --lq-bg-3: var(--background-secondary-alt, var(--background-base-lower, #232428));
  --lq-bg-mod: var(--background-modifier-accent, rgba(255,255,255,0.06));
  --lq-hover: var(--background-modifier-hover, rgba(255,255,255,0.06));
  --lq-active: var(--background-modifier-selected, rgba(255,255,255,0.09));
  --lq-border: var(--background-modifier-accent, rgba(255,255,255,0.08));
  --lq-text: var(--text-normal, #dbdee1);
  --lq-head: var(--header-primary, #f2f3f5);
  --lq-head-2: var(--header-secondary, #b5bac1);
  --lq-muted: var(--text-muted, #8a8e94);
  --lq-brand: var(--brand-experiment, var(--brand-560, #5865f2));
  --lq-brand-hover: var(--brand-experiment-560, #4752c4);
  --lq-danger: var(--status-danger, #f23f43);
  --lq-warn: var(--status-warning, #f0b232);
  --lq-ok: var(--status-positive, #23a55a);
  --lq-radius: 8px;
  --lq-radius-sm: 6px;
  --lq-font: var(--font-primary, "gg sans", "Noto Sans", "Helvetica Neue", Helvetica, "Segoe UI", Arial, sans-serif);
  --lq-mono: "SF Mono", Consolas, "Liberation Mono", Menlo, monospace;
}

/* ---------------- Console overlay ---------------- */

.lq-overlay {
  position: fixed;
  inset: 0;
  z-index: 2147483000;
  display: flex;
  background: var(--lq-bg);
  color: var(--lq-text);
  font-family: var(--lq-font);
  font-size: 14px;
  line-height: 1.5;
}

.lq-sidebar {
  width: 232px;
  flex: 0 0 232px;
  background: var(--lq-bg-2);
  border-right: 1px solid var(--lq-border);
  display: flex;
  flex-direction: column;
  padding: 20px 12px;
  gap: 4px;
}

.lq-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 8px 18px;
}

.lq-brand-mark {
  width: 28px;
  height: 28px;
  border-radius: 7px;
  object-fit: cover;
  flex: none;
  display: block;
}
  font-size: 14px;
  letter-spacing: -0.02em;
}

.lq-brand-name { color: var(--lq-head); font-weight: 600; font-size: 15px; }
.lq-brand-tag { color: var(--lq-muted); font-size: 11px; }

.lq-nav-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: var(--lq-radius-sm);
  color: var(--lq-head-2);
  cursor: pointer;
  user-select: none;
  font-size: 14px;
  font-weight: 500;
}
.lq-nav-item:hover { background: var(--lq-hover); color: var(--lq-head); }
.lq-nav-item[data-active="true"] { background: var(--lq-active); color: var(--lq-head); }

.lq-sidebar-foot { margin-top: auto; padding: 12px 8px 0; color: var(--lq-muted); font-size: 11px; }

.lq-main { flex: 1; display: flex; flex-direction: column; min-width: 0; }

.lq-topbar {
  height: 56px;
  flex: 0 0 56px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 24px;
  border-bottom: 1px solid var(--lq-border);
}

.lq-topbar h1 { color: var(--lq-head); font-size: 16px; font-weight: 600; margin: 0; }
.lq-content { flex: 1; overflow-y: auto; padding: 24px; }

.lq-section-title {
  color: var(--lq-head);
  font-size: 13px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.02em;
  margin: 28px 0 12px;
}
.lq-section-title:first-child { margin-top: 0; }

/* ---------------- Cards ---------------- */

.lq-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; }

.lq-card {
  background: var(--lq-bg-2);
  border: 1px solid var(--lq-border);
  border-radius: var(--lq-radius);
  padding: 16px;
  min-width: 0;
}
.lq-card-label { color: var(--lq-muted); font-size: 12px; margin-bottom: 6px; }
.lq-card-value { color: var(--lq-head); font-size: 24px; font-weight: 600; letter-spacing: -0.02em; }
.lq-card-sub { color: var(--lq-muted); font-size: 12px; margin-top: 6px; }

.lq-panel {
  background: var(--lq-bg-2);
  border: 1px solid var(--lq-border);
  border-radius: var(--lq-radius);
  overflow: hidden;
}
.lq-panel-head {
  padding: 12px 16px;
  border-bottom: 1px solid var(--lq-border);
  color: var(--lq-head);
  font-size: 13px;
  font-weight: 600;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}
.lq-panel-body { padding: 16px; }

/* ---------------- Chart ---------------- */

.lq-bars { display: flex; align-items: flex-end; gap: 6px; height: 120px; padding-top: 8px; }
.lq-bar-wrap { flex: 1; display: flex; flex-direction: column; justify-content: flex-end; height: 100%; min-width: 0; }
.lq-bar { background: var(--lq-brand); border-radius: 3px 3px 0 0; min-height: 2px; }
.lq-bar-axis { display: flex; gap: 6px; margin-top: 6px; }
.lq-bar-axis span { flex: 1; font-size: 10px; color: var(--lq-muted); text-align: center; min-width: 0; overflow: hidden; }
.lq-bar-tag { font-size: 11px; color: var(--lq-muted); white-space: nowrap; flex: none; }

.lq-dist-row { display: flex; align-items: center; gap: 10px; padding: 6px 0; }
.lq-dist-name { flex: 0 0 190px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--lq-text); font-size: 13px; }
.lq-dist-track { flex: 1; height: 5px; background: var(--lq-bg-mod); border-radius: 3px; overflow: hidden; }
.lq-dist-fill { height: 100%; background: var(--lq-brand); }
.lq-dist-amount { flex: 0 0 92px; text-align: right; color: var(--lq-head-2); font-size: 12px; font-variant-numeric: tabular-nums; }

/* ---------------- Table ---------------- */

.lq-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
.lq-table th {
  text-align: left;
  color: var(--lq-muted);
  font-weight: 500;
  padding: 8px 10px;
  border-bottom: 1px solid var(--lq-border);
  white-space: nowrap;
}
.lq-table td { padding: 8px 10px; border-bottom: 1px solid var(--lq-border); color: var(--lq-text); }
.lq-table tr:last-child td { border-bottom: none; }
.lq-table td.num { text-align: right; font-variant-numeric: tabular-nums; }

/* ---------------- Controls ---------------- */

.lq-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 7px 14px;
  border-radius: var(--lq-radius-sm);
  border: none;
  background: var(--lq-brand);
  color: #fff;
  font-family: inherit;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
}
.lq-btn:hover { background: var(--lq-brand-hover); }
.lq-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.lq-btn[data-variant="secondary"] { background: var(--lq-bg-3); color: var(--lq-head); }
.lq-btn[data-variant="secondary"]:hover { background: var(--lq-hover); }
.lq-btn[data-variant="ghost"] { background: transparent; color: var(--lq-head-2); }
.lq-btn[data-variant="ghost"]:hover { background: var(--lq-hover); color: var(--lq-head); }
.lq-btn[data-variant="danger"] { background: transparent; color: var(--lq-danger); border: 1px solid var(--lq-danger); }
.lq-btn[data-variant="danger"]:hover { background: rgba(242,63,67,0.1); }
.lq-btn[data-size="sm"] { padding: 4px 9px; font-size: 12px; }

.lq-input, .lq-select, .lq-textarea {
  width: 100%;
  background: var(--lq-bg-3);
  border: 1px solid var(--lq-border);
  border-radius: var(--lq-radius-sm);
  color: var(--lq-text);
  font-family: inherit;
  font-size: 13px;
  padding: 8px 10px;
  outline: none;
  box-sizing: border-box;
}
.lq-input:focus, .lq-select:focus, .lq-textarea:focus { border-color: var(--lq-brand); }
.lq-textarea { resize: vertical; min-height: 84px; line-height: 1.5; }
.lq-input[data-mono="true"] { font-family: var(--lq-mono); font-size: 12px; }

.lq-field { display: flex; flex-direction: column; gap: 6px; margin-bottom: 14px; }
.lq-field-label { color: var(--lq-head-2); font-size: 12px; font-weight: 500; }
.lq-field-hint { color: var(--lq-muted); font-size: 11.5px; line-height: 1.45; }

.lq-row { display: flex; gap: 12px; align-items: flex-end; flex-wrap: wrap; }
.lq-row > * { flex: 1; min-width: 140px; }

.lq-toggle { display: flex; align-items: flex-start; gap: 10px; padding: 8px 0; cursor: pointer; }
.lq-toggle input { margin-top: 3px; accent-color: var(--lq-brand); }
.lq-toggle-text { display: flex; flex-direction: column; gap: 2px; }

.lq-badge {
  display: inline-block;
  padding: 1px 7px;
  border-radius: 4px;
  font-size: 10.5px;
  font-weight: 600;
  background: var(--lq-bg-mod);
  color: var(--lq-head-2);
  white-space: nowrap;
}
.lq-badge[data-tone="warn"] { background: rgba(240,178,50,0.15); color: var(--lq-warn); }
.lq-badge[data-tone="ok"] { background: rgba(35,165,90,0.15); color: var(--lq-ok); }
.lq-badge[data-tone="danger"] { background: rgba(242,63,67,0.15); color: var(--lq-danger); }
.lq-badge[data-tone="brand"] { background: rgba(88,101,242,0.18); color: #a5adf5; }

.lq-empty { padding: 40px 16px; text-align: center; color: var(--lq-muted); font-size: 13px; }

.lq-note {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  padding: 10px 12px;
  border-radius: var(--lq-radius-sm);
  background: var(--lq-bg-3);
  color: var(--lq-head-2);
  font-size: 12px;
  line-height: 1.5;
  border-left: 3px solid var(--lq-warn);
}
.lq-note[data-tone="info"] { border-left-color: var(--lq-brand); }

.lq-disclaimer { color: var(--lq-muted); font-size: 11px; display: flex; gap: 6px; align-items: center; }

/* ---------------- Assistant panel ---------------- */

.lq-chat {
  position: fixed;
  right: 20px;
  bottom: 20px;
  z-index: 2147483001;
  display: flex;
  flex-direction: column;
  background: var(--lq-bg-2);
  border: 1px solid var(--lq-border);
  border-radius: 10px;
  box-shadow: 0 8px 28px rgba(0,0,0,0.45);
  overflow: hidden;
  resize: both;
  min-width: 340px;
  min-height: 380px;
  max-width: 900px;
  max-height: 90vh;
}

.lq-chat-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--lq-border);
  background: var(--lq-bg-3);
  flex: 0 0 auto;
}
.lq-chat-title { color: var(--lq-head); font-size: 13px; font-weight: 600; }

.lq-chat-meta {
  display: flex;
  gap: 10px;
  align-items: center;
  padding: 6px 14px;
  border-bottom: 1px solid var(--lq-border);
  color: var(--lq-muted);
  font-size: 11px;
  flex-wrap: wrap;
  flex: 0 0 auto;
}
.lq-chat-meta .lq-metric { display: flex; gap: 4px; align-items: center; font-variant-numeric: tabular-nums; }

.lq-context-track { width: 54px; height: 4px; border-radius: 2px; background: var(--lq-bg-mod); overflow: hidden; }
.lq-context-fill { height: 100%; background: var(--lq-ok); }
.lq-context-fill[data-state="warn"] { background: var(--lq-warn); }
.lq-context-fill[data-state="over"] { background: var(--lq-danger); }

.lq-chat-body { flex: 1; overflow-y: auto; padding: 14px; display: flex; flex-direction: column; gap: 12px; min-height: 0; }

.lq-msg { display: flex; flex-direction: column; gap: 4px; max-width: 100%; }
.lq-msg-role { font-size: 10.5px; color: var(--lq-muted); text-transform: uppercase; letter-spacing: 0.04em; }
.lq-msg-body {
  padding: 9px 12px;
  border-radius: 8px;
  font-size: 13px;
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: break-word;
  background: var(--lq-bg-3);
  color: var(--lq-text);
}
.lq-msg[data-role="user"] .lq-msg-body { background: var(--lq-brand); color: #fff; align-self: flex-end; }
.lq-msg[data-role="user"] { align-items: flex-end; }
.lq-msg-reasoning {
  border-left: 2px solid var(--lq-border);
  padding: 4px 10px;
  color: var(--lq-muted);
  font-size: 12px;
  white-space: pre-wrap;
}
.lq-msg-actions button { background: none; border: none; color: var(--lq-muted); font-size: 11px; cursor: pointer; padding: 0; font-family: inherit; }
.lq-msg-actions button:hover { color: var(--lq-head); text-decoration: underline; }

.lq-chat-foot { border-top: 1px solid var(--lq-border); padding: 10px 12px; background: var(--lq-bg-2); flex: 0 0 auto; }
.lq-chat-input-row { display: flex; gap: 8px; align-items: flex-end; }
.lq-chat-input {
  flex: 1;
  background: var(--lq-bg-3);
  border: 1px solid var(--lq-border);
  border-radius: 8px;
  color: var(--lq-text);
  font-family: inherit;
  font-size: 13px;
  padding: 9px 11px;
  resize: none;
  min-height: 40px;
  max-height: 140px;
  outline: none;
}
.lq-chat-input:focus { border-color: var(--lq-brand); }
.lq-chat-toolbar { display: flex; gap: 8px; align-items: center; margin-top: 8px; flex-wrap: wrap; }

.lq-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px;
  border-radius: 999px;
  background: var(--lq-bg-3);
  color: var(--lq-head-2);
  font-size: 11.5px;
  cursor: pointer;
  border: 1px solid transparent;
  font-family: inherit;
}
.lq-chip:hover { border-color: var(--lq-border); }
.lq-chip[data-on="true"] { background: rgba(88,101,242,0.18); color: #a5adf5; }

.lq-select-sm {
  background: var(--lq-bg-3);
  border: 1px solid var(--lq-border);
  border-radius: var(--lq-radius-sm);
  color: var(--lq-head-2);
  font-family: inherit;
  font-size: 11.5px;
  padding: 4px 6px;
  outline: none;
  max-width: 220px;
}

.lq-slider-row { display: flex; align-items: center; gap: 8px; }
.lq-slider-row input[type="range"] { width: 84px; accent-color: var(--lq-brand); }

/* ---------------- In-channel translate bar ---------------- */

.lq-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 6px 10px;
  margin: 0 0 6px;
  border-radius: var(--lq-radius-sm);
  background: var(--lq-bg-2);
  border: 1px solid var(--lq-border);
  font-family: var(--lq-font);
  font-size: 12px;
  color: var(--lq-text);
}
.lq-bar select {
  background: var(--lq-bg-3);
  border: 1px solid var(--lq-border);
  border-radius: 5px;
  color: var(--lq-head-2);
  font-family: inherit;
  font-size: 11.5px;
  padding: 3px 5px;
  outline: none;
}
.lq-bar .lq-bar-back {
  flex-basis: 100%;
  color: var(--lq-muted);
  font-size: 11.5px;
  border-top: 1px dashed var(--lq-border);
  padding-top: 6px;
  white-space: pre-wrap;
  word-break: break-word;
}
.lq-bar .lq-bar-back b { color: var(--lq-head-2); font-weight: 600; }
.lq-bar .lq-bar-spacer { flex: 1; }

.lq-bar .lq-bar-input {
  flex: 1;
  min-width: 180px;
  background: var(--lq-bg-3);
  border: 1px solid var(--lq-border);
  border-radius: 5px;
  color: var(--lq-text);
  font-family: inherit;
  font-size: 12px;
  padding: 4px 8px;
  outline: none;
}
.lq-bar .lq-bar-input:focus { border-color: var(--lq-brand); }
.lq-bar .lq-bar-status { color: var(--lq-muted); font-size: 11px; white-space: nowrap; }

/* ---------------- Hover badge ---------------- */

.lq-badge-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 24px;
  min-width: 24px;
  padding: 0 6px;
  margin-left: 2px;
  border-radius: 4px;
  background: var(--lq-bg-3);
  color: var(--lq-head-2);
  font-family: var(--lq-font);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  border: 1px solid var(--lq-border);
  opacity: 0.9;
}
.lq-badge-btn:hover { background: var(--lq-brand); color: #fff; border-color: var(--lq-brand); }

/* ---------------- in-place translated message ---------------- */

.lq-badge-btn[data-state="translated"] {
  background: var(--lq-brand);
  color: #fff;
  border-color: var(--lq-brand);
}
.lq-badge-btn[data-state="busy"] { opacity: 0.6; cursor: progress; }

/* ---------------- clone-based toolbar button ---------------- */

/*
 * Nothing here sets width, height, position or background: the node is a
 * deep clone of a real Discord toolbar button, so all of that comes from
 * Discord's own classes. Only the label metrics are ours.
 */
.lq-tool-btn .lq-tool-btn-label {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  font-family: var(--lq-font);
  font-size: 11px;
  font-weight: 700;
  line-height: 1;
}

.lq-tool-btn[data-state="translated"] .lq-tool-btn-label { color: var(--lq-brand); }
.lq-tool-btn[data-state="busy"] { opacity: 0.55; cursor: progress; }

/* ---------------- hover translate control ---------------- */

/*
 * Rendered as a bare icon (no box, no shadow) and positioned next to
 * Discord's own button row. Adding width/height/background to a node inside
 * the toolbar is what broke alignment before; this one is measured and placed
 * by us, so it cannot be re-flowed.
 */

.lq-msgbar {
  position: fixed;
  z-index: 2147483000;
  display: none;
  align-items: center;
  gap: 2px;
  padding: 0;
  background: transparent;
  border: none;
  box-shadow: none;
  font-family: var(--lq-font);
}

.lq-msgbar-chip {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--interactive-normal, #b5bac1);
  font-family: inherit;
  font-size: 11px;
  font-weight: 700;
  line-height: 1;
  cursor: pointer;
  user-select: none;
}
.lq-msgbar-chip:hover {
  color: var(--interactive-hover, #dbdee1);
  background: var(--background-modifier-hover, rgba(255, 255, 255, 0.06));
}
.lq-msgbar-chip[data-primary="true"] { color: var(--lq-brand); }
.lq-msgbar-chip[data-muted="true"] { opacity: 0.8; }
.lq-msgbar-chip:disabled { opacity: 0.5; cursor: progress; }

/* ---------------- message hover / right-click bar ---------------- */

.lq-msgbar {
  position: fixed;
  z-index: 2147483000;
  display: none;
  align-items: center;
  gap: 3px;
  padding: 4px;
  border-radius: 8px;
  background: var(--lq-bg-2);
  border: 1px solid var(--lq-border);
  box-shadow: 0 6px 22px rgba(0, 0, 0, 0.45);
  max-width: 72vw;
  flex-wrap: wrap;
  font-family: var(--lq-font);
}

.lq-msgbar-chip {
  border: none;
  background: transparent;
  color: var(--lq-head-2);
  font-family: inherit;
  font-size: 12px;
  padding: 4px 9px;
  border-radius: 5px;
  cursor: pointer;
  white-space: nowrap;
}
.lq-msgbar-chip:hover { background: var(--lq-brand); color: #fff; }
.lq-msgbar-chip[data-primary="true"] { background: var(--lq-bg-3); color: var(--lq-head); }
.lq-msgbar-chip[data-primary="true"]:hover { background: var(--lq-brand); color: #fff; }
.lq-msgbar-chip[data-muted="true"] { opacity: 0.75; }
.lq-msgbar-chip:disabled { opacity: 0.5; cursor: progress; }

/* ---------------- style picker (opened from the native menu) ---------------- */

.lq-picker {
  position: fixed;
  z-index: 2147483002;
  min-width: 190px;
  max-width: 320px;
  padding: 5px;
  border-radius: 8px;
  background: var(--lq-bg-2);
  border: 1px solid var(--lq-border);
  box-shadow: 0 8px 26px rgba(0, 0, 0, 0.5);
  font-family: var(--lq-font);
}

.lq-picker-head {
  padding: 5px 9px 7px;
  color: var(--lq-muted);
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

.lq-picker-item {
  display: block;
  width: 100%;
  text-align: left;
  border: none;
  background: transparent;
  color: var(--lq-text);
  font-family: inherit;
  font-size: 13px;
  padding: 7px 9px;
  border-radius: 5px;
  cursor: pointer;
}
.lq-picker-item:hover { background: var(--lq-active); color: var(--lq-head); }
.lq-picker-item[data-muted="true"] { color: var(--lq-muted); }

/* One target with a stored result: the name stays a normal action, "重译"
 * is a separate button so nobody re-requests by accident. */
.lq-picker-row { display: flex; align-items: center; gap: 6px; }
.lq-picker-row > .lq-picker-item { flex: 1; min-width: 0; text-align: left; }
.lq-picker-redo {
  flex: none;
  font-family: var(--lq-font);
  font-size: 11px;
  line-height: 1;
  padding: 6px 9px;
  border-radius: 4px;
  border: 1px solid var(--lq-border);
  background: transparent;
  color: var(--lq-muted);
  cursor: pointer;
}
.lq-picker-redo:hover { color: var(--lq-head); border-color: var(--lq-brand); }

/* Selection translation card */
.lq-selection { width: 340px; max-width: 90vw; }.lq-selection-body {
  padding: 10px 12px;
  font-size: 13px;
  line-height: 1.55;
  color: var(--lq-text);
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 220px;
  overflow: auto;
}
.lq-selection-actions { display: flex; gap: 8px; padding: 0 12px 10px; }

/* Runtime log */
.lq-log-box {
  height: 46vh;
  min-height: 240px;
  overflow: auto;
  padding: 10px 12px;
  border-radius: var(--lq-radius-sm);
  border: 1px solid var(--lq-border);
  background: var(--lq-bg-2);
  font-family: var(--lq-mono, Consolas, "Courier New", monospace);
  font-size: 11.5px;
  line-height: 1.55;
}
.lq-log-line { display: flex; gap: 8px; white-space: pre-wrap; word-break: break-word; }
.lq-log-time { flex: none; color: var(--lq-muted); font-variant-numeric: tabular-nums; }
.lq-log-level { flex: none; width: 42px; color: var(--lq-muted); letter-spacing: .04em; }
.lq-log-text { flex: 1; min-width: 0; color: var(--lq-text); }
.lq-log-line[data-level="warn"] .lq-log-level,
.lq-log-line[data-level="warn"] .lq-log-text { color: var(--lq-warn); }
.lq-log-line[data-level="error"] .lq-log-level,
.lq-log-line[data-level="error"] .lq-log-text { color: var(--lq-danger); }
.lq-log-line[data-level="debug"] .lq-log-level,
.lq-log-line[data-level="debug"] .lq-log-text { color: var(--lq-muted); }
.lq-log-empty { color: var(--lq-muted); }
.lq-log-count { flex: none; color: var(--lq-warn); font-variant-numeric: tabular-nums; }

/* Mentions inside a translation look interactive but are inert: the arrow
 * cursor says so, and clicking raises a reminder every time. */
.lq-translated [data-lingua-cloned] {
  cursor: default;
}

.lq-inline-cancel {
  display: inline-block;
  margin-left: 8px;
  padding: 0 7px;
  font-family: var(--lq-font);
  font-size: 11px;
  line-height: 17px;
  border-radius: 4px;
  border: 1px solid var(--lq-border);
  background: var(--lq-bg-3);
  color: var(--lq-head-2);
  cursor: pointer;
  vertical-align: baseline;
  user-select: none;
}
.lq-inline-cancel:hover {
  background: var(--lq-danger);
  border-color: var(--lq-danger);
  color: #fff;
}

/* ---------------- dialogs + toasts ---------------- */

.lq-dialog-backdrop {
  position: fixed;
  inset: 0;
  z-index: 2147483004;
  background: rgba(0, 0, 0, 0.62);
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: var(--lq-font);
}

.lq-dialog {
  width: 420px;
  max-width: calc(100vw - 40px);
  background: var(--lq-bg-2);
  border: 1px solid var(--lq-border);
  border-radius: 10px;
  padding: 20px;
  box-shadow: 0 12px 44px rgba(0, 0, 0, 0.55);
  color: var(--lq-text);
}

.lq-dialog-title {
  color: var(--lq-head);
  font-size: 16px;
  font-weight: 600;
  margin-bottom: 10px;
}

.lq-dialog-body {
  font-size: 13px;
  line-height: 1.6;
  color: var(--lq-text);
  margin-bottom: 20px;
  white-space: pre-wrap;
  word-break: break-word;
}

.lq-dialog-actions { display: flex; gap: 8px; justify-content: flex-end; }

.lq-btn[data-variant="danger-solid"] { background: var(--lq-danger); color: #fff; }
.lq-btn[data-variant="danger-solid"]:hover { background: #d83c3f; }

.lq-toast-host {
  position: fixed;
  left: 50%;
  transform: translateX(-50%);
  bottom: 28px;
  z-index: 2147483005;
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: center;
  pointer-events: none;
  font-family: var(--lq-font);
}

.lq-toast {
  background: var(--lq-bg-2);
  border: 1px solid var(--lq-border);
  border-left: 3px solid var(--lq-brand);
  color: var(--lq-text);
  padding: 9px 15px;
  border-radius: 8px;
  font-size: 12.5px;
  max-width: 520px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
  word-break: break-word;
}
.lq-toast[data-type="error"] { border-left-color: var(--lq-danger); }
.lq-toast[data-type="success"] { border-left-color: var(--lq-ok); }
.lq-toast[data-type="warning"] { border-left-color: var(--lq-warn); }

/* ---------------- long-translation guards ----------------
 * German and Russian strings run 30-50% longer than English. Every place
 * that displays translated text must shrink, wrap or ellipsize instead of
 * pushing the layout sideways.
 */
.lq-nav-item { min-width: 0; }
.lq-nav-item > span:last-child {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.lq-btn { max-width: 100%; min-width: 0; overflow: hidden; text-overflow: ellipsis; }

.lq-topbar { gap: 12px; }
.lq-topbar h1 {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.lq-chat-head { flex-wrap: wrap; min-width: 0; }
.lq-chat-title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.lq-dist-name { flex: 1 1 140px; min-width: 0; }
.lq-dist-amount { flex: 0 0 auto; white-space: nowrap; }

.lq-picker-item { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.lq-msgbar-chip { max-width: 200px; overflow: hidden; text-overflow: ellipsis; }

.lq-table td { word-break: break-word; }
.lq-table th { white-space: normal; }

.lq-chip { max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
.lq-select, .lq-select-sm { min-width: 0; max-width: 100%; }

.lq-card-label, .lq-section-title { overflow-wrap: anywhere; }

/* ---------------- always-visible assistant launcher ---------------- */
`;

function injectStyles() {
  try {
    BdApi.DOM.addStyle(PLUGIN_ID, LINGUA_CSS);
  } catch (err) {
    Log.warn("style injection failed", err);
  }
}

function removeStyles() {
  try {
    BdApi.DOM.removeStyle(PLUGIN_ID);
  } catch {
    /* ignore */
  }
}
