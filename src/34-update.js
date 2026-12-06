/* ------------------------------------------------------------------
 * Lingua — update check
 *
 * Asks GitHub for the latest release once per start. Nothing is downloaded
 * or installed: the plugin only says a newer version exists and links to the
 * release page. A version the user chose to ignore never asks again — a
 * later release does.
 * ------------------------------------------------------------------ */

const UPDATE_REPO_URL = "https://github.com/KatyaNPC/lingua-bd";
const UPDATE_LATEST_API = "https://api.github.com/repos/KatyaNPC/lingua-bd/releases/latest";

/** "v1.2.3" / "1.2.3-beta.1" → [1, 2, 3] */
function parseVersion(value) {
  const cleaned = String(value || "").trim().replace(/^v/i, "");
  const numbers = [];
  for (const part of cleaned.split(/[.\-+_]/)) {
    const n = parseInt(part, 10);
    if (!Number.isFinite(n)) break;
    numbers.push(n);
  }
  return numbers;
}

/** True when `candidate` is strictly newer than `current`. */
function isNewerVersion(candidate, current) {
  const a = parseVersion(candidate);
  const b = parseVersion(current);
  if (!a.length) return false;
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i++) {
    const left = a[i] || 0;
    const right = b[i] || 0;
    if (left !== right) return left > right;
  }
  return false;
}

function openExternal(url) {
  try {
    if (BdApi && BdApi.Shell && typeof BdApi.Shell.openExternal === "function") {
      BdApi.Shell.openExternal(url);
      return true;
    }
  } catch {
    /* ignore */
  }
  try {
    if (BdApi && BdApi.UI && typeof BdApi.UI.openExternal === "function") {
      BdApi.UI.openExternal(url);
      return true;
    }
  } catch {
    /* ignore */
  }
  try {
    window.open(url, "_blank", "noopener");
    return true;
  } catch {
    /* ignore */
  }
  return false;
}

async function fetchLatestRelease() {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    try {
      controller.abort();
    } catch {
      /* ignore */
    }
  }, 9000);

  try {
    const res = await fetch(UPDATE_LATEST_API, {
      signal: controller.signal,
      headers: { Accept: "application/vnd.github+json" },
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    return {
      tag: String(data.tag_name || ""),
      url: String(data.html_url || UPDATE_REPO_URL + "/releases/latest"),
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Three-button prompt: download, ignore this version, or decide later. */
function showUpdateDialog(latest) {
  const root = document.createElement("div");
  root.className = "lq-scope lq-dialog-backdrop";

  const box = document.createElement("div");
  box.className = "lq-dialog";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");

  const title = document.createElement("div");
  title.className = "lq-dialog-title";
  title.textContent = t("update.title");
  box.appendChild(title);

  const body = document.createElement("div");
  body.className = "lq-dialog-body";
  body.textContent = t("update.body", { current: PLUGIN_VERSION, latest: latest.tag });
  box.appendChild(body);

  const actions = document.createElement("div");
  actions.className = "lq-dialog-actions";

  const close = () => {
    document.removeEventListener("keydown", onKey, true);
    if (root.parentNode) root.parentNode.removeChild(root);
  };

  const button = (label, variant, onClick) => {
    const b = document.createElement("button");
    b.className = "lq-btn";
    if (variant) b.setAttribute("data-variant", variant);
    b.textContent = label;
    b.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      onClick();
    });
    return b;
  };

  const onKey = (e) => {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    close();
  };

  actions.appendChild(
    button(t("update.ignore"), "ghost", () => {
      saveSettings({ update: { ignoredVersion: latest.tag } });
      close();
    })
  );
  actions.appendChild(button(t("common.later"), "secondary", close));
  actions.appendChild(
    button(t("update.download"), "primary", () => {
      openExternal(latest.url);
      close();
    })
  );

  box.appendChild(actions);
  root.appendChild(box);

  root.addEventListener("mousedown", (e) => {
    if (e.target === root) close();
  });
  document.addEventListener("keydown", onKey, true);
  document.body.appendChild(root);
}

/**
 * Check once. Returns the release info when a newer version is offered,
 * otherwise null. `manual` skips the "checking disabled" setting and always
 * reports its outcome to the caller.
 */
async function checkForUpdate(options) {
  const manual = !!(options && options.manual);
  const settings = getSettings();

  if (!manual && settings.update && settings.update.check === false) return null;

  let latest = null;
  try {
    latest = await fetchLatestRelease();
  } catch (err) {
    Log.info("update check failed:", err && err.message ? err.message : String(err));
    if (manual) LqDialog.toast(t("update.check_failed"), "warning");
    return null;
  }

  if (!latest || !latest.tag) return null;

  if (!isNewerVersion(latest.tag, PLUGIN_VERSION)) {
    Log.info(`update check: current=${PLUGIN_VERSION} latest=${latest.tag} up-to-date`);
    if (manual) LqDialog.toast(t("update.up_to_date", { version: PLUGIN_VERSION }), "success");
    return null;
  }

  const ignored = (settings.update && settings.update.ignoredVersion) || "";
  if (ignored === latest.tag) {
    Log.info(`update check: latest=${latest.tag} ignored by user`);
    if (manual) LqDialog.toast(t("update.ignored", { version: latest.tag }), "info");
    return null;
  }

  Log.info(`update check: latest=${latest.tag} newer than ${PLUGIN_VERSION}`);
  showUpdateDialog(latest);
  return latest;
}
