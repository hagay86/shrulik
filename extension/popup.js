const { DEFAULT_WEIGHTS, DIMENSIONS } = window.ShrulikCore;
const defaults = { weights: { ...DEFAULT_WEIGHTS }, enabled: true, threshold: 85, stats: { checks: 0, blocked: 0, sentAnyway: 0, fixed: 0, edited: 0, missing: {} } };

function render(s) {
  document.getElementById("on").checked = s.enabled;
  document.getElementById("th").value = s.threshold;
  document.getElementById("thv").textContent = s.threshold;
  const st = s.stats;
  document.getElementById("stats").innerHTML =
    `<div class="row"><span>Prompts checked</span><b>${st.checks}</b></div>
     <div class="row"><span>Stopped</span><b>${st.blocked}</b></div>
     <div class="row"><span>Fixed by Claude / edited</span><b>${st.fixed} / ${st.edited}</b></div>
     <div class="row"><span>Sent anyway</span><b>${st.sentAnyway}</b></div>`;
  const max = Math.max(...Object.values(s.weights));
  document.getElementById("weights").innerHTML = Object.entries(s.weights)
    .sort((a, b) => b[1] - a[1])
    .map(([d, w]) => `<div class="row"><span>${DIMENSIONS[d].label}</span><span>${w.toFixed(1)}</span></div><div class="bar" style="width:${(w / max) * 100}%"></div>`)
    .join("");
}

chrome.storage.local.get("shrulik", (r) => {
  let s = { ...defaults, ...(r.shrulik || {}) };
  render(s);
  const save = () => { chrome.storage.local.set({ shrulik: s }); render(s); };
  document.getElementById("on").onchange = (e) => { s.enabled = e.target.checked; save(); };
  document.getElementById("th").oninput = (e) => { s.threshold = +e.target.value; save(); };
  document.getElementById("reset").onclick = () => { s = JSON.parse(JSON.stringify(defaults)); save(); };
});
