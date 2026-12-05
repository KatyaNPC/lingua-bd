/* ------------------------------------------------------------------
 * Lingua — own dialog + toast layer
 *
 * We cannot borrow BetterDiscord's confirmation modal: it paints at
 * z-index 1000, which our console overlay (2147483000) covers, so a
 * "remove provider?" prompt would be invisible while its buttons stayed
 * clickable somewhere underneath.
 *
 * So dialogs and toasts are rendered by us, on our own stacking layer.
 * The BD-compatible call signatures are kept so call sites stay honest
 * about what they do.
 * ------------------------------------------------------------------ */

const LqDialog = {
  _active: null,

  /** True while a confirm dialog is on screen. */
  get isOpen() {
    return !!this._active;
  },

  /** Drop-in for BdApi.UI.showToast(message, { type }) */
  toast(message, typeOrOptions) {
    let type = "";
    if (typeof typeOrOptions === "string") type = typeOrOptions;
    else if (typeOrOptions && typeOrOptions.type) type = String(typeOrOptions.type);

    let host = document.getElementById("lingua-toast-host");
    if (!host) {
      host = document.createElement("div");
      host.id = "lingua-toast-host";
      host.className = "lq-toast-host lq-scope";
      document.body.appendChild(host);
    }

    const el = document.createElement("div");
    el.className = "lq-toast";
    el.setAttribute("data-type", type);
    el.textContent = String(message == null ? "" : message);
    host.appendChild(el);

    setTimeout(() => {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 3400);
  },

  /** Drop-in for BdApi.UI.showConfirmationModal(title, content, options) */
  showConfirmationModal(title, content, options) {
    const opts = options || {};
    this.confirm({
      title,
      message: content,
      confirmText: opts.confirmText,
      cancelText: opts.cancelText,
      danger: opts.danger,
    }).then((ok) => {
      try {
        if (ok && typeof opts.onConfirm === "function") opts.onConfirm();
        if (!ok && typeof opts.onCancel === "function") opts.onCancel();
      } catch (err) {
        Log.error("dialog callback failed", err);
      }
    });
  },

  /** @returns {Promise<boolean>} */
  confirm(options) {
    const opts = options || {};
    return new Promise((resolve) => {
      if (this._active) this._active(false);

      const root = document.createElement("div");
      root.className = "lq-scope lq-dialog-backdrop";

      const box = document.createElement("div");
      box.className = "lq-dialog";
      box.setAttribute("role", "dialog");
      box.setAttribute("aria-modal", "true");

      const title = document.createElement("div");
      title.className = "lq-dialog-title";
      title.textContent = opts.title || t("common.confirm");
      box.appendChild(title);

      if (opts.message) {
        const body = document.createElement("div");
        body.className = "lq-dialog-body";
        body.textContent = String(opts.message);
        box.appendChild(body);
      }

      const actions = document.createElement("div");
      actions.className = "lq-dialog-actions";

      const cancel = document.createElement("button");
      cancel.className = "lq-btn";
      cancel.setAttribute("data-variant", "secondary");
      cancel.textContent = opts.cancelText || t("common.cancel");

      const accept = document.createElement("button");
      accept.className = "lq-btn";
      if (opts.danger) accept.setAttribute("data-variant", "danger-solid");
      accept.textContent = opts.confirmText || t("common.confirm");

      actions.appendChild(cancel);
      actions.appendChild(accept);
      box.appendChild(actions);
      root.appendChild(box);

      let settled = false;
      const finish = (ok) => {
        if (settled) return;
        settled = true;
        this._active = null;
        document.removeEventListener("keydown", onKey, true);
        if (root.parentNode) root.parentNode.removeChild(root);
        resolve(ok);
      };
      this._active = finish;

      const onKey = (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          finish(false);
        } else if (e.key === "Enter") {
          e.preventDefault();
          e.stopPropagation();
          finish(true);
        }
      };

      cancel.addEventListener("click", () => finish(false));
      accept.addEventListener("click", () => finish(true));
      root.addEventListener("mousedown", (e) => {
        if (e.target === root) finish(false);
      });
      document.addEventListener("keydown", onKey, true);

      document.body.appendChild(root);
      try {
        accept.focus();
      } catch {
        /* ignore */
      }
    });
  },
};
