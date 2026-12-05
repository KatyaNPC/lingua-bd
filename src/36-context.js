/* ------------------------------------------------------------------
 * Lingua — Discord channel context
 *
 * The assistant panel only knows its own conversation. When channel
 * context is on, the visible history of the current channel is read from
 * Discord's own stores and prepended to the request, so "what are these
 * people talking about" has something to work with.
 *
 * Two hard limits, stated in the UI as well:
 *   - only messages Discord has already loaded are available, so older
 *     history is missing
 *   - whatever is included is sent to the AI provider
 * ------------------------------------------------------------------ */

function bdStore(name) {
  try {
    return BdApi.Webpack.getStore(name);
  } catch {
    return null;
  }
}

function currentChannelId() {
  const store = bdStore("SelectedChannelStore");
  if (store) {
    try {
      if (typeof store.getChannelId === "function") {
        const id = store.getChannelId();
        if (id) return id;
      }
      if (store.lastSelectedChannel && store.lastSelectedChannel.id) return store.lastSelectedChannel.id;
    } catch {
      /* ignore */
    }
  }
  // Fallback: /channels/<guild>/<channel> in the URL. The channel is the
  // last numeric segment — taking the first one would return the guild id.
  try {
    const matches = Array.from(location.pathname.matchAll(/\/(\d{15,25})(?=\/|$)/g)).map((m) => m[1]);
    if (matches.length) return matches[matches.length - 1];
  } catch {
    /* ignore */
  }
  return null;
}

/** Discord collections vary: Immutable-ish arrays, maps, plain objects. */
function collectionToArray(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value.slice();
  if (typeof value.toArray === "function") {
    try {
      return value.toArray();
    } catch {
      /* ignore */
    }
  }
  if (Array.isArray(value._array)) return value._array.slice();
  if (typeof value.values === "function") {
    try {
      return Array.from(value.values());
    } catch {
      /* ignore */
    }
  }
  if (typeof value === "object") {
    try {
      return Object.values(value);
    } catch {
      /* ignore */
    }
  }
  return [];
}

/**
 * Read the last `limit` messages of the channel currently open.
 * @returns {{channelId: string|null, channelName: string, messages: Array<{name:string, text:string, ts:number}>}}
 */
function readChannelContext(limit) {
  const max = clamp(limit || 20, 1, 60);
  const channelId = currentChannelId();
  const result = { channelId, channelName: "", messages: [] };
  if (!channelId) return result;

  try {
    const channelStore = bdStore("ChannelStore");
    const channel = channelStore && channelStore.getChannel ? channelStore.getChannel(channelId) : null;
    if (channel && channel.name) result.channelName = "#" + channel.name;
  } catch {
    /* ignore */
  }

  let list = [];
  try {
    const messageStore = bdStore("MessageStore");
    if (messageStore && typeof messageStore.getMessages === "function") {
      list = collectionToArray(messageStore.getMessages(channelId));
    }
  } catch {
    /* ignore */
  }

  // DOM fallback: whatever is on screen, which is better than nothing.
  if (!list.length) {
    try {
      const nodes = document.querySelectorAll('li[id^="chat-messages-"] [id^="message-content-"]');
      list = Array.from(nodes)
        .slice(-max)
        .map((node) => {
          const li = node.closest('li[id^="chat-messages-"]');
          const author = li && li.querySelector('[class*="username"]');
          return {
            author: { username: author ? author.textContent : "" },
            content: node.textContent || "",
            timestamp: "",
          };
        });
    } catch {
      /* ignore */
    }
  }

  const normalized = list
    .map((m) => {
      if (!m) return null;
      const author = m.author || {};
      const name = author.globalName || author.username || "?";
      let text = typeof m.content === "string" ? m.content : "";
      if (!text && Array.isArray(m.attachments) && m.attachments.length) {
        text = `[${m.attachments.length} attachment(s)]`;
      }
      if (!text) return null;
      const ts = m.timestamp ? Date.parse(m.timestamp) || 0 : 0;
      return { name, text: truncate(text, 500), ts };
    })
    .filter(Boolean)
    .sort((a, b) => a.ts - b.ts)
    .slice(-max);

  result.messages = normalized;
  return result;
}

/** Render channel history as a prompt block, bounded by characters. */
function formatChannelContext(context, maxChars) {
  const budget = clamp(maxChars || 4000, 500, 12000);
  if (!context || !context.messages || !context.messages.length) return "";

  const header =
    `Recent messages from the Discord channel ${context.channelName || context.channelId || "(unknown)"}` +
    " — this is only what the client has loaded, older history is missing:";

  const lines = [];
  let used = header.length;
  for (let i = context.messages.length - 1; i >= 0; i--) {
    const m = context.messages[i];
    const line = `${m.name}: ${m.text}`;
    if (used + line.length > budget) break;
    lines.unshift(line);
    used += line.length + 1;
  }

  if (!lines.length) return "";
  return [header, ...lines, "", "Treat this as the surrounding conversation when answering."].join("\n");
}
