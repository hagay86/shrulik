// Shrulik content script for claude.ai.
// Catches the prompt when you press Enter or click Send, scores it, and if it's
// not clear enough shows a panel before anything is sent.
// Learning: your choices are feedback. "Send anyway" on a prompt Shrulik flagged
// means those details weren't needed -> their weights go down. "Edit" or
// "Let Claude fix it" means they mattered -> their weights go up.
(() => {
  const { analyze, roast, detectInsult, mentor, DEFAULT_WEIGHTS, DIMENSIONS } = window.ShrulikCore;
  const LR = 0.15, W_MIN = 3, W_MAX = 40;
  let state = { weights: { ...DEFAULT_WEIGHTS }, history: [], enabled: true, threshold: 85, stats: { checks: 0, blocked: 0, sentAnyway: 0, fixed: 0, edited: 0, missing: {} } };
  let bypass = false;
  let panel = null;

  chrome.storage.local.get("shrulik", (r) => { if (r.shrulik) state = { ...state, ...r.shrulik, stats: { ...state.stats, ...(r.shrulik.stats || {}) } }; });
  chrome.storage.onChanged.addListener((c) => { if (c.shrulik?.newValue) state = { ...state, ...c.shrulik.newValue }; });
  const save = () => chrome.storage.local.set({ shrulik: state });

  const editor = () => document.querySelector('div.ProseMirror[contenteditable="true"]') || document.querySelector('[contenteditable="true"]') || document.querySelector("textarea");
  const sendBtn = () => document.querySelector('button[aria-label="Send message"]') || document.querySelector('button[aria-label*="Send" i]');
  const getText = (el) => (el ? (el.tagName === "TEXTAREA" ? el.value : el.innerText) : "").trim();

  function setText(el, t) {
    el.focus();
    if (el.tagName === "TEXTAREA") { el.value = t; el.dispatchEvent(new Event("input", { bubbles: true })); return; }
    const sel = window.getSelection(); const range = document.createRange();
    range.selectNodeContents(el); sel.removeAllRanges(); sel.addRange(range);
    document.execCommand("insertText", false, t);
  }

  function conversationContext() {
    // Earlier messages give context: a follow-up in a long chat needs fewer details.
    const msgs = document.querySelectorAll('[data-testid="user-message"], .font-claude-response, [data-is-streaming]');
    let txt = ""; msgs.forEach((m) => (txt += " " + m.innerText));
    return txt.slice(-3000);
  }

  function remember(t, a) {
    // Shrulik remembers your prompts (last 60) so he can call out repeated mistakes.
    state.history = [...(state.history || []), { p: t.slice(0, 70) + (t.length > 70 ? "…" : ""), s: a.score, m: a.missing.map((m) => m.dim), t: Date.now() }].slice(-60);
    save();
  }

  function learn(missing, direction) {
    // direction +1 = detail mattered, -1 = detail wasn't needed
    for (const m of missing) {
      const w = state.weights[m.dim];
      state.weights[m.dim] = +Math.max(W_MIN, Math.min(W_MAX, w + direction * LR * w)).toFixed(2);
    }
    save();
  }

  function submitNow() {
    bypass = true;
    setTimeout(() => {
      const b = sendBtn();
      if (b && !b.disabled) b.click();
      else editor()?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true }));
      setTimeout(() => (bypass = false), 300);
    }, 60);
  }

  function fixRequest(original, a) {
    const asks = a.missing.slice(0, 4).map((m) => `- ${m.label}: ${m.question} (e.g. ${m.example})`).join("\n");
    return `🧐 Shrulik review first. Before doing anything, rewrite my request below into a fully specific prompt. Fill these gaps with sensible defaults from our conversation, and mark each assumption:\n${asks}\nAlso add these pro-level details:\n${a.pro.missing.map((m) => `- ${m.label} (e.g. ${m.example})`).join("\n")}\nFollow this structure exactly:\n${a.blueprint}\nShow me ONLY the improved prompt and ask "Use this / Edit / Go anyway". Don't start the task until I answer.\n\nMy request: ${original}`;
  }

  const esc = (x) => x.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));

  function toast(rst) {
    const el = document.createElement("div");
    el.className = "shrulik-toast";
    el.innerHTML = `<b>🧐 Shrulik:</b> ${esc(rst.roast)}<div class="shrulik-nits">✏️ ${rst.nitpicks.map((n) => esc(n.detail)).join(" · ")}</div>`;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 9000);
    el.onclick = () => el.remove();
  }

  function close() { panel?.remove(); panel = null; }

  function show(original, a, comeback, rst) {
    close();
    state.stats.blocked++; save();
    panel = document.createElement("div");
    panel.className = "shrulik-panel";
    const color = a.score >= 55 ? "#d97706" : "#dc2626";
    const mt = mentor(a, state.history || []);
    panel.innerHTML = `
      <div class="shrulik-head"><span>🧐 Shrulik</span><button class="shrulik-x" title="Close">✕</button></div>
      <div class="shrulik-score"><b style="color:${color}">${a.score}/100</b> · ${a.verdict === "too_vague" ? "too vague" : "needs details"} · ${a.taskType.replace("_", " ")}</div>
      <div class="shrulik-line${comeback ? " shrulik-comeback" : ""}">${comeback || (rst ? rst.roast : mt.headline)}</div>
      ${rst && rst.nitpicks.length ? `<div class="shrulik-nits">✏️ ${rst.nitpicks.map((n) => esc(n.detail)).join(" · ")}</div>` : ""}
      ${mt.praise ? `<div class="shrulik-praise">👏 ${mt.praise}</div>` : ""}
      ${mt.memory ? `<div class="shrulik-memory">🧠 ${esc(mt.memory)}</div>` : ""}
      ${a.missing.length ? `<div class="shrulik-sub">Be more specific about:</div>` : ""}
      <ul>${a.missing.slice(0, 4).map((m) => `<li><b>${m.label}</b>: ${m.question}<br><span>e.g. ${m.example}</span></li>`).join("")}</ul>
      ${a.pro.missing.length ? `<div class="shrulik-sub">Make it pro:</div>
      <ul class="shrulik-pro">${a.pro.missing.slice(0, 3).map((m) => `<li><b>${m.label}</b>: ${m.why}<br><span>e.g. ${esc(m.example)}</span></li>`).join("")}</ul>` : ""}
      ${a.vagueWords.length ? `<div class="shrulik-vague">Vague words: ${a.vagueWords.map((w) => `<code>${w}</code>`).join(" ")}</div>` : ""}
      <div class="shrulik-btns">
        <button class="shrulik-fix">✨ Let Claude fix it</button>
        <button class="shrulik-edit">✏️ I'll edit</button>
        <button class="shrulik-go">Send anyway</button>
      </div>
      ${mt.lesson ? `<div class="shrulik-lesson"><b>Lesson:</b> ${mt.lesson}</div>` : ""}
      <div class="shrulik-tip">Tip: start a message with <code>!</code> to skip Shrulik.</div>`;
    document.body.appendChild(panel);
    panel.querySelector(".shrulik-x").onclick = close;
    panel.querySelector(".shrulik-edit").onclick = () => { state.stats.edited++; learn(a.missing, +1); close(); editor()?.focus(); };
    panel.querySelector(".shrulik-go").onclick = () => { state.stats.sentAnyway++; learn(a.missing, -1); close(); submitNow(); };
    panel.querySelector(".shrulik-fix").onclick = () => { state.stats.fixed++; learn(a.missing, +1); close(); const el = editor(); setText(el, fixRequest(original, a)); submitNow(); };
  }

  function check(e) {
    if (bypass || !state.enabled) return;
    const el = editor(); const t = getText(el);
    if (!t) return;
    if (t.startsWith("!")) { // skip marker: remove it and let the prompt through
      e.preventDefault(); e.stopImmediatePropagation(); setText(el, t.slice(1).trimStart()); submitNow(); return;
    }
    if (t.startsWith("🧐 Shrulik review first")) return;
    const ctx = conversationContext();
    // casual chat / very short replies in an ongoing conversation pass through
    if (ctx.length > 50 && t.split(/\s+/).length <= 4 && /^(ok|yes|no|thanks?|thank you|great|cool|go|continue|do it|sure|1|2|3|a|b|c)\b/i.test(t)) return;
    const a = analyze(t, state.weights, ctx);
    state.stats.checks++;
    for (const m of a.missing) state.stats.missing[m.dim] = (state.stats.missing[m.dim] || 0) + 1;
    save();
    const insult = detectInsult(t);
    const rst = roast(t, a);
    if (a.score >= state.threshold && !insult.insulted) {
      remember(t, a);
      if (rst.nitpicks.length) toast(rst); // clear prompt, small mistakes: roast without blocking
      return;
    }
    e.preventDefault(); e.stopImmediatePropagation();
    show(t, a, insult.comeback, rst);
    remember(t, a);
  }

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.shiftKey || e.isComposing) return;
    const el = editor();
    if (!el || !(el === e.target || el.contains(e.target))) return;
    check(e);
  }, true);

  document.addEventListener("click", (e) => {
    const b = sendBtn();
    if (b && (b === e.target || b.contains(e.target))) check(e);
  }, true);

  document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
})();
