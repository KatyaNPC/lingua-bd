/* ------------------------------------------------------------------
 * Lingua — console shell
 *
 * A full-window overlay with its own left navigation. BetterDiscord has
 * no routing, so this is the "separate page" the console needs: it is
 * reachable from the user area, the message context menu, and
 * Ctrl+Shift+L — never buried inside the plugin's settings panel.
 * ------------------------------------------------------------------ */

const UiBus = {
  listeners: new Set(),
  emit() {
    for (const fn of Array.from(this.listeners)) {
      try {
        fn();
      } catch (err) {
        Log.warn("listener failed", err);
      }
    }
  },
  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  },
};

function useBus() {
  const react = R();
  const [, force] = react.useState(0);
  react.useEffect(() => {
    const fn = () => force((x) => x + 1);
    return UiBus.subscribe(fn);
  }, []);
}

const ConsoleUI = {
  container: null,
  root: null,
  page: "cost",
  open: false,

  show(page) {
    if (page) this.page = page;
    this.open = true;
    this.render();
    UiBus.emit();
  },

  hide() {
    this.open = false;
    if (this.root) {
      try {
        this.root.unmount();
      } catch {
        /* ignore */
      }
      this.root = null;
    }
    if (this.container && this.container.parentNode) this.container.parentNode.removeChild(this.container);
    this.container = null;
  },

  toggle(page) {
    if (this.open) this.hide();
    else this.show(page);
  },

  setPage(page) {
    this.page = page;
    UiBus.emit();
  },

  render() {
    const reactDom = BdApi.ReactDOM;
    if (!reactDom) {
      Log.error("ReactDOM unavailable; cannot open console");
      return;
    }

    if (!this.container) {
      this.container = document.createElement("div");
      this.container.id = "lingua-console-root";
    }
    // Always re-append to the end of <body>. Discord opens its settings and
    // popouts as portals added after us; at equal stacking level the later
    // node wins, so sitting last is as important as the z-index.
    document.body.appendChild(this.container);

    const element = h(ConsoleApp, null);

    if (reactDom.createRoot) {
      if (!this.root) {
        this.root = reactDom.createRoot(this.container);
        this.root.render(element);
      } else {
        this.root.render(element);
      }
    } else {
      reactDom.render(element, this.container);
    }
  },
};

const CONSOLE_PAGES = [
  { id: "cost", labelKey: "nav.cost", icon: "◎" },
  { id: "providers", labelKey: "nav.providers", icon: "⌗" },
  { id: "targets", labelKey: "nav.targets", icon: "⇄" },
  { id: "preferences", labelKey: "nav.preferences", icon: "⚙" },
  { id: "health", labelKey: "nav.health", icon: "✚" },
  { id: "limits", labelKey: "nav.limitations", icon: "!" },
];

/** Entries that act instead of switching page. */
const CONSOLE_ACTIONS = [
  { id: "open-assistant", labelKey: "chat.title", icon: "✦", run: () => { ConsoleUI.hide(); ChatUI.show(); } },
];

function ConsoleApp() {
  const react = R();
  useBus();
  const settings = getSettings();

  react.useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") {
        // A dialog or picker sits on top of the console; closing the console
        // underneath it would be a surprise. Capture-phase stopPropagation
        // does not block siblings on the same node, so check explicitly.
        if (LqDialog.isOpen || (TargetPicker && TargetPicker.el)) return;
        e.stopPropagation();
        ConsoleUI.hide();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, []);

  const page = ConsoleUI.page;

  let body;
  switch (page) {
    case "providers":
      body = h(ProvidersPage, null);
      break;
    case "targets":
      body = h(TargetsPage, null);
      break;
    case "preferences":
      body = h(PreferencesPage, null);
      break;
    case "health":
      body = h(HealthPage, null);
      break;
    case "limits":
      body = h(LimitsPage, null);
      break;
    case "cost":
    default:
      body = h(CostPage, null);
      break;
  }

  const activeLabel = CONSOLE_PAGES.find((p) => p.id === page);

  return h(
    Scope,
    null,
    h("div", { className: "lq-overlay", role: "dialog", "aria-label": t("app.name") },
      h(
        "div",
        { className: "lq-sidebar" },
        h(
          "div",
          { className: "lq-brand" },
          h("img", { className: "lq-brand-mark", src: PLUGIN_ICON, alt: "" }),
          h(
            "div",
            null,
            h("div", { className: "lq-brand-name" }, t("app.name")),
            h("div", { className: "lq-brand-tag" }, t("app.tagline"))
          )
        ),
        CONSOLE_PAGES.map((p) =>
          h(
            "div",
            {
              key: p.id,
              className: "lq-nav-item",
              "data-active": String(ConsoleUI.page === p.id),
              onClick: () => ConsoleUI.setPage(p.id),
              role: "button",
              tabIndex: 0,
            },
            h("span", { style: { width: 16, textAlign: "center", opacity: 0.8 } }, p.icon),
            h("span", null, t(p.labelKey))
          )
        ),
        h("div", { style: { height: 1, background: "var(--lq-border)", margin: "8px 6px" } }),
        CONSOLE_ACTIONS.map((a) =>
          h(
            "div",
            {
              key: a.id,
              className: "lq-nav-item",
              onClick: () => a.run(),
              role: "button",
              tabIndex: 0,
            },
            h("span", { style: { width: 16, textAlign: "center", opacity: 0.8 } }, a.icon),
            h("span", null, t(a.labelKey))
          )
        ),
        h(
          "div",
          { className: "lq-sidebar-foot" },
          h("div", null, `${t("app.name")} v${PLUGIN_VERSION}`),
          h("div", { style: { marginTop: 6, opacity: 0.75, lineHeight: 1.4 } }, t("disclaimer.ai_may_be_wrong"))
        )
      ),
      h(
        "div",
        { className: "lq-main" },
        h(
          "div",
          { className: "lq-topbar" },
          h("h1", null, activeLabel ? t(activeLabel.labelKey) : t("app.name")),
          h(
            "div",
            { style: { display: "flex", gap: 8, alignItems: "center" } },
            apiDisabled() ? h(Badge, { tone: "warn" }, t("api.badge")) : null,
            h(Btn, { variant: "ghost", size: "sm", onClick: () => ChatUI.toggle() }, t("chat.title")),
            h(Btn, { variant: "secondary", size: "sm", onClick: () => ConsoleUI.hide() }, t("common.close"))
          )
        ),
        h("div", { className: "lq-content" }, body)
      )
    )
  );
}

/* ------------------------------------------------------------------ */
/* Entry points                                                        */
/* ------------------------------------------------------------------ */

let _userAreaObserver = null;
let _hotkeyHandler = null;

/** Inject a small button next to the settings cog in the user area. */
const SETTINGS_COG_LABELS = [
  "User Settings",
  "Settings",
  "用户设置",
  "使用者設定",
  "設定",
  "Настройки",
  "Einstellungen",
  "Configuración",
  "Réglages",
  "Configurações",
  "설정",
  "Impostazioni",
  "Instellingen",
  "Ustawienia",
  "Ayarlar",
];

function findSettingsCog() {
  for (const label of SETTINGS_COG_LABELS) {
    const exact = document.querySelector(`button[aria-label="${label}"]`);
    if (exact) return exact;
  }
  // Discord localises the aria-label, so an English-only selector silently
  // misses on every non-English client. Fall back to a contains match.
  const buttons = document.querySelectorAll("button[aria-label]");
  for (const btn of buttons) {
    const label = btn.getAttribute("aria-label") || "";
    if (/settings|设置|設定|настройки|einstellungen|configuración|réglages|configurações|설정|impostazioni|instellingen|ustawienia|ayarlar/i.test(label)) {
      return btn;
    }
  }
  return null;
}

function installUserAreaButton() {
  if (_userAreaObserver) return;

  const ensure = () => {
    try {
      if (document.getElementById("lingua-userarea-btn")) return;
      const cog = findSettingsCog();
      if (!cog || !cog.parentElement) return;
      const btn = document.createElement("div");
      btn.id = "lingua-userarea-btn";
      btn.className = "lq-badge-btn";
      btn.title = t("menu.open_console");
      btn.textContent = "L";
      btn.style.marginLeft = "4px";
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        ConsoleUI.toggle("cost");
      });
      cog.parentElement.insertBefore(btn, cog.nextSibling);
    } catch (err) {
      Log.warn("user area button injection failed", err);
    }
  };

  ensure();
  _userAreaObserver = new MutationObserver(debounce(ensure, 400));
  _userAreaObserver.observe(document.body, { childList: true, subtree: true });
}

function removeUserAreaButton() {
  if (_userAreaObserver) {
    _userAreaObserver.disconnect();
    _userAreaObserver = null;
  }
  const el = document.getElementById("lingua-userarea-btn");
  if (el && el.parentNode) el.parentNode.removeChild(el);
}

function installHotkey() {
  _hotkeyHandler = (e) => {
    if (!e.ctrlKey || !e.shiftKey) return;
    const key = String(e.key || "").toLowerCase();
    if (key === "l") {
      e.preventDefault();
      e.stopPropagation();
      ConsoleUI.toggle("cost");
    } else if (key === "k") {
      e.preventDefault();
      e.stopPropagation();
      ChatUI.toggle();
    }
  };
  document.addEventListener("keydown", _hotkeyHandler, true);
}

function removeHotkey() {
  if (_hotkeyHandler) document.removeEventListener("keydown", _hotkeyHandler, true);
  _hotkeyHandler = null;
}
