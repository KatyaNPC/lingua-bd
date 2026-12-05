/* ------------------------------------------------------------------
 * Lingua — assistant panel
 *
 * Floating, resizable (CSS `resize: both` gives native edges with the
 * min/max box already declared in the stylesheet), multi-conversation,
 * with per-conversation cost that rolls into the global ledger.
 * ------------------------------------------------------------------ */

const ChatUI = {
  container: null,
  root: null,
  open: false,
  activeId: null,
  pendingDraft: "",

  show(conversationId) {
    if (conversationId) this.activeId = conversationId;
    this.open = true;
    this.render();
    // Panel already mounted: the initialiser will not run again, so hand the
    // draft to the live component instead of dropping it.
    if (this.applyDraft && this.pendingDraft) {
      const draft = this.pendingDraft;
      this.pendingDraft = "";
      this.applyDraft(draft);
    }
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

  toggle(conversationId) {
    if (this.open) this.hide();
    else this.show(conversationId);
  },

  render() {
    const reactDom = BdApi.ReactDOM;
    if (!reactDom) return;
    if (!this.container) {
      this.container = document.createElement("div");
      this.container.id = "lingua-chat-root";
    }
    // Only attach when it is actually detached. Re-appending on every render
    // moves the element, and moving a subtree resets the scroll position of
    // any scrollable child — which yanked the conversation back to the top.
    if (!this.container.parentNode) document.body.appendChild(this.container);
    const element = h(ChatPanel, null);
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

function ChatPanel() {
  const react = R();
  const [state, setState] = react.useState(() => loadChats());
  const [input, setInput] = react.useState(() => {
    const draft = ChatUI.pendingDraft || "";
    ChatUI.pendingDraft = "";
    return draft;
  });
  const [streaming, setStreaming] = react.useState(null); // { text, reasoning }
  const [error, setError] = react.useState(null);
  const abortRef = react.useRef(null);
  const bodyRef = react.useRef(null);
  const streamingRef = react.useRef({ text: "", reasoning: "" });
  const [, bumpRender] = react.useState(0);
  const conversations = state.conversations || [];
  const active = conversations.find((c) => c.id === (ChatUI.activeId || state.activeId)) || conversations[0] || null;

  react.useEffect(() => {
    // Lets ChatUI push a draft (from "Ask Lingua AI") into an already open
    // panel, where the useState initialiser is not re-run.
    ChatUI.applyDraft = (text) => setInput(text);
    return () => {
      if (ChatUI.applyDraft) ChatUI.applyDraft = null;
    };
  }, []);

  react.useEffect(() => {
    if (!conversations.length) {
      // Guarantee a conversation exists so the first message is never dropped.
      const conv = createConversation({
        modelRef: getSettings().chat.modelRef || null,
        reasoningEffort: getSettings().chat.reasoningEffort || "auto",
      });
      ChatUI.activeId = conv.id;
      persist({ conversations: [conv], activeId: conv.id });
    } else if (!active) {
      ChatUI.activeId = conversations[0].id;
      setState({ ...state, activeId: conversations[0].id });
    }
  }, []);

  react.useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
  }, [active && active.id, active && active.messages.length, streaming && streaming.text]);

  const persist = (next) => {
    setState(next);
    saveChats(next);
  };

  const newConversation = () => {
    const conv = createConversation({
      modelRef: getSettings().chat.modelRef || null,
      reasoningEffort: getSettings().chat.reasoningEffort || "auto",
    });
    const next = { conversations: [conv, ...conversations], activeId: conv.id };
    ChatUI.activeId = conv.id;
    persist(next);
  };

  const exportConversation = () => {
    if (!active) return;
    const lines = [`# ${active.title || t("chat.untitled")}`, ""];

    for (const msg of active.messages) {
      const who = msg.role === "user" ? t("chat.role_user") : t("chat.role_assistant");
      lines.push(`**${who}**${msg.ts ? " · " + shortDateTime(msg.ts) : ""}`);
      lines.push("");
      if (msg.reasoning) {
        lines.push(...String(msg.reasoning).split("\n").map((line) => "> " + line));
        lines.push("");
      }
      lines.push(typeof msg.content === "string" ? msg.content : contentToText(msg.content));
      lines.push("");
    }

    try {
      const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `lingua-chat-${dayKeyOf(Date.now())}.md`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      LqDialog.toast(t("chat.exported"), "success");
    } catch (err) {
      LqDialog.toast(t("toast.failed", { error: err.message || String(err) }), "error");
    }
  };

  const deleteConversation = (id) => {    LqDialog.showConfirmationModal(t("common.delete"), t("chat.delete_confirm"), {
      confirmText: t("common.delete"),
      cancelText: t("common.cancel"),
      danger: true,
      onConfirm: () => {
        const rest = conversations.filter((c) => c.id !== id);
        const next = { conversations: rest, activeId: rest[0] ? rest[0].id : null };
        ChatUI.activeId = rest[0] ? rest[0].id : null;
        persist(next);
      },
    });
  };

  const patchActive = (patch) => {
    if (!active) return;
    const next = {
      ...state,
      conversations: conversations.map((c) => (c.id === active.id ? { ...c, ...patch, updatedAt: Date.now() } : c)),
    };
    persist(next);
  };

  const resolved = (() => {
    const ref = (active && active.modelRef) || getSettings().chat.modelRef || pickDefaultModels().chat;
    return ref ? resolveModelRef(ref) : null;
  })();

  const model = resolved ? resolved.model : null;
  const provider = resolved ? resolved.provider : null;

  const onSend = async () => {
    const text = input.trim();
    if (!text || streaming) return;
    if (apiDisabled()) {
      setError(t("api.disabled_error"));
      return;
    }
    if (!provider) {
      setError(t("chat.no_model"));
      return;
    }
    if (!active) {
      newConversation();
      return;
    }

    const userMsg = { role: "user", content: text, ts: Date.now() };
    const withUser = { ...active, messages: [...active.messages, userMsg], updatedAt: Date.now() };
    const nextState = {
      ...state,
      conversations: conversations.map((c) => (c.id === active.id ? withUser : c)),
    };
    persist(nextState);
    setInput("");
    setError(null);
    streamingRef.current = { text: "", reasoning: "" };
    setStreaming({ text: "", reasoning: "" });

    const controller = new AbortController();
    abortRef.current = controller;

    const messages = [
      { role: "system", content: buildAssistantSystemPrompt() },
      ...withUser.messages.map((m) => ({ role: m.role, content: m.content })),
    ];

    // Surrounding channel history, so the assistant knows what is being
    // talked about. Bounded in both message count and characters.
    let contextCount = 0;
    if (getSettings().chat.includeChannelContext) {
      try {
        const context = readChannelContext(24);
        const block = formatChannelContext(context, 4000);
        if (block) {
          messages[0] = { role: "system", content: messages[0].content + "\n\n" + block };
          contextCount = context.messages.length;
        }
      } catch (err) {
        Log.warn("channel context failed", err);
      }
    }

    try {
      const result = await complete({
        provider,
        modelEntry: model,
        modelId: model.id,
        messages,
        temperature: 0.7,
        maxTokens: Math.min(model.maxOut || 2048, 2048),
        reasoningEffort: withUser.reasoningEffort || "auto",
        stream: true,
        signal: controller.signal,
        onDelta: (delta, kind) => {
          const base = streamingRef.current;
          streamingRef.current = {
            text: kind === "text" ? base.text + delta : base.text,
            reasoning: kind === "reasoning" ? base.reasoning + delta : base.reasoning,
          };
          setStreaming(streamingRef.current);
        },
      });

      const reported = result.usage.reported;

      recordUsage({
        category: RequestCategory.CHAT,
        providerId: provider.id,
        providerName: provider.name,
        modelId: model.id,
        usage: result.usage,
        estimated: !reported,
        conversationId: active.id,
      });

      const assistantMsg = {
        role: "assistant",
        content: result.text || "",
        reasoning: result.reasoning || "",
        contextMessages: contextCount,
        usage: result.usage,
        ts: Date.now(),
      };

      const latest = loadChats();
      const conv = latest.conversations.find((c) => c.id === active.id);
      if (conv) {
        conv.messages = [...conv.messages, assistantMsg];
        conv.updatedAt = Date.now();
        conv.requests = (conv.requests || 0) + 1;
        conv.lastPromptTokens = result.usage.prompt || 0;
        if (!conv.title) conv.title = truncate(text, 40);
        saveChats(latest);
        setState({ ...latest });
      }
    } catch (err) {
      if (controller.signal.aborted) {
        // Keep the partial text as a message. Done outside the state updater:
        // persisting inside an updater can run twice and duplicate the row.
        const partial = streamingRef.current;
        if (partial && partial.text) {
          const latest = loadChats();
          const conv = latest.conversations.find((c) => c.id === active.id);
          if (conv) {
            conv.messages = [...conv.messages, { role: "assistant", content: partial.text, ts: Date.now(), stopped: true }];
            saveChats(latest);
            setState({ ...latest });
          }
        }
        setStreaming(null);
      } else {
        setError(err.message || String(err));
        setStreaming(null);
      }
    } finally {
      abortRef.current = null;
      streamingRef.current = { text: "", reasoning: "" };
      setStreaming(null);
    }
  };

  const onStop = () => {
    if (abortRef.current) {
      try {
        abortRef.current.abort();
      } catch {
        /* ignore */
      }
    }
  };

  const settings = getSettings();
  const contextUsed = active ? active.lastPromptTokens || 0 : 0;
  const contextMax = model ? model.ctx || 0 : 0;
  const contextRatio = contextMax > 0 ? contextUsed / contextMax : 0;
  const summary = active
    ? conversationUsageSummary(active.id)
    : { requests: 0, prompt: 0, completion: 0 };

  const supportsReasoning = model && model.reasoning === "effort";

  return h(
    Scope,
    null,
    h(
      "div",
      {
        className: "lq-chat",
        style: {
          width: (settings.chat.panelWidth || 460) + "px",
          height: (settings.chat.panelHeight || 620) + "px",
        },
      },
      /* header */
      h(
        "div",
        { className: "lq-chat-head" },
        h("div", { className: "lq-chat-title" }, t("chat.title")),
        h(
          "div",
          { style: { display: "flex", gap: 6, alignItems: "center" } },
          conversations.length
            ? h("select", {
                className: "lq-select-sm",
                value: active ? active.id : "",
                onChange: (e) => {
                  ChatUI.activeId = e.target.value;
                  setState({ ...loadChats(), activeId: e.target.value });
                },
              },
              conversations.map((c) =>
                h("option", { key: c.id, value: c.id }, c.title || t("chat.untitled"))
              ))
            : null,
          h(Btn, { size: "sm", variant: "secondary", onClick: newConversation }, "+"),
          active ? h(Btn, { size: "sm", variant: "ghost", onClick: exportConversation, title: t("chat.export") }, "⤓") : null,
          active ? h(Btn, { size: "sm", variant: "ghost", onClick: () => deleteConversation(active.id) }, "🗑") : null,
          h(Btn, { size: "sm", variant: "ghost", onClick: () => ChatUI.hide() }, "×")
        )
      ),

      /* meta strip */
      h(
        "div",
        { className: "lq-chat-meta" },
        h(ModelSelect, {
          value: active && active.modelRef ? active.modelRef : getSettings().chat.modelRef || "",
          onChange: (v) => active && patchActive({ modelRef: v }),
        }),
        h(
          "span",
          { className: "lq-metric", title: t("chat.context") },
          h("span", null, t("chat.context")),
          h(
            "span",
            { className: "lq-context-track" },
            h("span", {
              className: "lq-context-fill",
              "data-state": contextRatio >= 0.9 ? "over" : contextRatio >= 0.7 ? "warn" : "ok",
              style: { width: Math.min(100, contextRatio * 100) + "%" },
            })
          ),
          h("span", null, contextMax ? `${formatTokens(contextUsed)}/${formatTokens(contextMax)}` : `${formatTokens(contextUsed)}/—`)
        ),
        h(
          "span",
          { className: "lq-metric", title: t("usage.requests") },
          h("span", null, t("usage.requests")),
          h("span", null, String(summary.requests))
        )
      ),

      /* body */
      h(
        "div",
        { className: "lq-chat-body", ref: bodyRef },
        !active || !active.messages.length
          ? h(
              "div",
              { className: "lq-empty" },
              h("div", { style: { color: "var(--lq-head)", marginBottom: 6 } }, t("chat.empty_title")),
              h("div", null, t("chat.empty_body")),
              !provider
                ? h(
                    "div",
                    { style: { marginTop: 14 } },
                    h("div", { style: { color: "var(--lq-warn)", fontSize: 12, marginBottom: 8 } }, t("chat.configure_first")),
                    h(
                      Btn,
                      {
                        size: "sm",
                        onClick: () => {
                          ChatUI.hide();
                          ConsoleUI.show("providers");
                        },
                      },
                      t("nav.providers")
                    )
                  )
                : null,
              h(
                "div",
                { style: { marginTop: 16, textAlign: "left", display: "inline-block" } },
                h("div", { className: "lq-field-hint", style: { marginBottom: 6 } }, t("chat.scope")),
                ASSISTANT_SCOPE_KEYS.map((k) =>
                  h("div", { key: k, style: { fontSize: 12, color: "var(--lq-muted)", padding: "2px 0" } }, "· " + t(k))
                )
              )
            )
          : active.messages.map((m, i) =>
              h(
                "div",
                { className: "lq-msg", "data-role": m.role, key: i },
                h("div", { className: "lq-msg-role" }, m.role),
                m.reasoning
                  ? h("div", { className: "lq-msg-reasoning" }, m.reasoning)
                  : null,
                h("div", { className: "lq-msg-body" }, typeof m.content === "string" ? m.content : contentToText(m.content)),
                m.usage && (m.usage.prompt || m.usage.completion)
                  ? h(
                      "div",
                      { className: "lq-msg-actions" },
                      h("span", { className: "lq-field-hint" },
                        formatTokens(m.usage.prompt || 0) +
                          " → " + formatTokens(m.usage.completion || 0) +
                          (m.contextMessages ? " · " + t("chat.context_count", { count: m.contextMessages }) : "")
                      )
                    )
                  : null
              )
            ),
        streaming
          ? h(
              "div",
              { className: "lq-msg", "data-role": "assistant" },
              h("div", { className: "lq-msg-role" }, "assistant"),
              streaming.reasoning
                ? h("div", { className: "lq-msg-reasoning" }, streaming.reasoning)
                : null,
              h("div", { className: "lq-msg-body" }, streaming.text || "…")
            )
          : null
      ),

      /* composer */
      h(
        "div",
        { className: "lq-chat-foot" },
        error ? h("div", { className: "lq-field-hint", style: { color: "var(--lq-danger)", marginBottom: 6 } }, error) : null,
        h(
          "div",
          { className: "lq-chat-input-row" },
          h("textarea", {
            className: "lq-chat-input",
            placeholder: t("chat.placeholder"),
            value: input,
            onChange: (e) => setInput(e.target.value),
            onKeyDown: (e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                onSend();
              }
            },
          }),
          streaming
            ? h(Btn, { variant: "danger", onClick: onStop }, t("chat.stop"))
            : h(Btn, { onClick: onSend }, t("chat.send"))
        ),
        h(
          "div",
          { className: "lq-chat-toolbar" },
          h(
            "button",
            {
              className: "lq-chip",
              "data-on": String(getSettings().chat.includeChannelContext),
              title: t("chat.context_hint"),
              onClick: () => {
                const next = !getSettings().chat.includeChannelContext;
                if (!next) {
                  saveSettings({ chat: { includeChannelContext: false } });
                  bumpRender((n) => n + 1);
                  return;
                }

                const enable = () => {
                  saveSettings({ chat: { includeChannelContext: true } });
                  bumpRender((n) => n + 1);
                };

                // Shown once, ever. After that the switch is the control.
                if (!getSettings().chat.contextWarned) {
                  saveSettings({ chat: { contextWarned: true } });
                  LqDialog.showConfirmationModal(t("chat.context_warn_title"), t("chat.context_warn_body"), {
                    confirmText: t("common.enable"),
                    cancelText: t("common.cancel"),
                    onConfirm: enable,
                  });
                  return;
                }
                enable();
              },
            },
            "⌗ " + t("chat.channel_context")
          ),
          supportsReasoning
            ? h(
                "span",
                { className: "lq-slider-row", title: t("chat.reasoning") },
                h("span", { style: { fontSize: 11.5 } }, t("chat.reasoning")),
                h(Select, {
                  value: (active && active.reasoningEffort) || "auto",
                  options: [
                    { value: "auto", label: t("chat.reasoning_auto") },
                    { value: "low", label: t("chat.reasoning_low") },
                    { value: "medium", label: t("chat.reasoning_medium") },
                    { value: "high", label: t("chat.reasoning_high") },
                  ],
                  onChange: (v) => active && patchActive({ reasoningEffort: v }),
                })
              )
            : model
            ? h("span", { className: "lq-field-hint", title: t("chat.reasoning_unsupported") }, t("chat.reasoning_unsupported"))
            : null
        ),
        h("div", { style: { marginTop: 8 } }, h(Disclaimer, null))
      )
    )
  );
}

/** System prompt assembled from the configured scope and boundaries. */
function buildAssistantSystemPrompt() {
  const settings = getSettings();
  const targetLang = settings.translate.targetLang || "en";
  return [
    DEFAULT_SYSTEM_PROMPT,
    `The user's own language is ${languageLabel(settings.translate.sourceLang === "auto" ? uiLocale() : settings.translate.sourceLang)}.`,
    `Default translation target: ${languageLabel(targetLang)}.`,
    "Hard boundaries: no actions on the user's computer, no sending messages, no credentials.",
    "You have no web access and cannot view images in this conversation. For anything time-sensitive or visual, say plainly that you cannot verify it.",
  ].join("\n");
}
