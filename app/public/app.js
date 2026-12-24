// 회로팀 업무관리 웹 - 화면
"use strict";
let M = null; // meta
const $ = (s, el = document) => el.querySelector(s);
const app = () => $("#app");

// ── 도우미 ──
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (k === "html") el.innerHTML = v;
    else if (k === "value") el.value = v;
    else if (k === "checked" || k === "disabled" || k === "readOnly" || k === "selected") el[k] = !!v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}
async function api(method, path, body) {
  const r = await fetch(path, { method, headers: { "content-type": "application/json", "x-req": "1" }, body: body === undefined ? undefined : JSON.stringify(body) });
  let d = {}; try { d = await r.json(); } catch {}
  if (r.status === 401 && path !== "/api/login") { showLogin(); throw new Error(d.error || "로그인이 필요합니다"); }
  if (!r.ok) throw new Error(d.error || `오류 ${r.status}`);
  return d;
}
function toast(msg, isErr) { const t = h("div", { class: isErr ? "e" : "" }, msg); $("#toast").append(t); setTimeout(() => t.remove(), isErr ? 6000 : 2500); }
const fmtPct = v => (v == null ? "-" : Math.round(v * 100) + "%");
const fmtH = v => (v == null ? "" : (Math.round(v * 10) / 10).toString());
const WD = ["일", "월", "화", "수", "목", "금", "토"];
const dd = s => { const d = new Date(s + "T00:00:00"); return `${d.getMonth() + 1}/${d.getDate()}(${WD[d.getDay()]})`; };
const addDays = (s, n) => { const d = new Date(s + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const monday = s => { const d = new Date(s + "T00:00:00Z"); const w = (d.getUTCDay() + 6) % 7; return addDays(s, -w); };
const userName = id => M.users.find(u => u.id === id)?.name || "";
const modelName = id => M.models.find(m => m.id === id)?.name || "";
// 0.8.0: 모델 여러 개 고르기 (칩 + 검색 상자) · 비우면 공통 · .value = [모델 id …]
function modelMulti(list, ids, { disabled } = {}) {
  let cur = ids.filter(Boolean);
  const box = h("div", { class: "mm" });
  const label = m => `${m.name} (${m.part} · ${m.phase || "-"})`;
  const draw = () => {
    const pick = searchSel([["", cur.length ? "+ 모델 추가" : "공통 (모델 없음) · 고르면 추가"], ...list.filter(m => !cur.includes(m.id)).map(m => [m.id, label(m)])], "", { disabled });
    pick.addEventListener("change", e => { if (e.target !== pick) return; if (pick.value && !cur.includes(Number(pick.value))) { cur.push(Number(pick.value)); draw(); } });   // 안쪽 입력 칸의 change 는 무시
    box.replaceChildren(
      ...cur.map(id => h("span", { class: "mm-chip" }, modelName(id) || "?", disabled ? "" : h("button", { type: "button", title: "빼기", onclick: () => { cur = cur.filter(x => x !== id); draw(); } }, "✕"))),
      disabled ? (cur.length ? "" : h("span", { class: "muted" }, "공통")) : pick,
      cur.length > 1 ? h("div", { class: "muted small", style: "flex-basis:100%" }, "모델 여러 개: 시간을 넣으면 모델별로 시간 · 한 일을 나눕니다 (기본: 똑같이)") : "");
  };
  draw(); Object.defineProperty(box, "value", { get: () => [...cur] }); return box;
}
const taskModelIds = t => { try { const a = JSON.parse(t.models || "[]"); if (Array.isArray(a) && a.length > 1) return a.map(Number); } catch {} return t.model_id ? [t.model_id] : []; };
const badge = (cls, txt) => (txt ? h("span", { class: "badge " + (cls || "") }, txt) : "");
const roleKo = { member: "팀원", pl: "PL", lead: "팀장", exec: "임원", master: "마스터" };
const isLeadRole = r => r === "lead" || r === "exec";   // 0.8.3: 팀장 · 임원 (개인 업무 화면 없음 · 받은 업무)
function sel(options, value, attrs = {}) {
  return h("select", attrs, options.map(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; return h("option", { value: v, selected: String(v) === String(value ?? "") }, t); }));
}
// 실수 방지: 정해진 낱말을 직접 입력해야 진행
function typeBox(msg, word) {
  return new Promise(res => {
    const inp = h("input", { class: "inp", placeholder: word, style: "width:160px" }); let done = false;
    const close = modal("한 번 더 확인", h("div", {}, h("p", { class: "pre" }, msg), inp), [{ text: "진행", cls: "pri", fn: () => { if (inp.value.trim() !== word) { toast(`'${word}'를 입력해야 진행합니다`, true); return false; } done = true; res(true); } }]);
    const ob = new MutationObserver(() => { if (!document.body.contains(inp)) { ob.disconnect(); if (!done) res(false); } }); ob.observe(document.body, { childList: true, subtree: true });
    setTimeout(() => inp.focus(), 50);
  });
}
// 0.7.3: 모든 창은 제목 줄을 끌어 옮길 수 있음 (닫으면 다음엔 다시 가운데).
// opts.modeless: 뒤 화면을 가리지 않음 — 창을 띄운 채 뒤 목록을 스크롤 · 검색하고 다른 이슈를 열어 볼 수 있음 (등록 · 수정 창)
let MODAL_Z = 100;
const topBg = () => [...document.querySelectorAll(".modal-bg")].sort((a, b) => (+a.style.zIndex || 0) - (+b.style.zIndex || 0)).pop();
function dragByHeader(box, hd) {
  hd.addEventListener("pointerdown", e => {
    if (e.button !== 0 || e.target.closest("button,input,select,textarea,a,label")) return;
    const r = box.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    box.classList.add("moved"); box.style.left = r.left + "px"; box.style.top = r.top + "px"; box.style.width = r.width + "px";
    hd.setPointerCapture(e.pointerId); e.preventDefault();
    const mv = ev => { const x = Math.min(innerWidth - 80, Math.max(80 - r.width, ev.clientX - dx)), y = Math.min(innerHeight - 40, Math.max(0, ev.clientY - dy)); box.style.left = x + "px"; box.style.top = y + "px"; };
    const up = () => { hd.removeEventListener("pointermove", mv); hd.removeEventListener("pointerup", up); hd.removeEventListener("pointercancel", up); };
    hd.addEventListener("pointermove", mv); hd.addEventListener("pointerup", up); hd.addEventListener("pointercancel", up);
  });
}
function modal(title, body, buttons, opts = {}) {
  const bg = h("div", { class: "modal-bg" + (opts.modeless ? " modeless" : "") });
  bg.style.zIndex = ++MODAL_Z;
  bg.addEventListener("pointerdown", () => { if (bg !== topBg()) bg.style.zIndex = ++MODAL_Z; }, true);   // 누른 창을 맨 앞으로
  let gone = false;
  const close = () => { if (gone) return; gone = true; bg.remove(); opts.onClose?.(); };
  const tryClose = async () => { if (opts.beforeClose && !(await opts.beforeClose())) return; close(); };
  // 0.7.5: Esc 로 닫기 — 쓴 내용이 있으면 "저장하지 않고 닫을까요?" (이슈 창처럼 자체 확인이 있으면 그것을 씀)
  let dirty = false;
  bg.addEventListener("input", e => { if (!e.target.closest?.(".no-dirty")) dirty = true; }); bg.addEventListener("change", e => { if (e.target.matches?.("input,textarea,select") && !e.target.closest(".no-dirty")) dirty = true; });   // 0.8.5: 바로 저장되는 칸(진척 기록)은 제외
  bg._esc = opts.noClose ? null : async () => {
    if (opts.beforeClose) return tryClose();
    if (dirty && !opts.noDirty && !(await confirmBox("저장하지 않고 닫을까요?\n쓴 내용은 사라집니다."))) return;
    close();
  };
  const ft = h("div", { class: "ft" });
  let busy = false;
  const runB = async b => { if (busy) return; busy = true; try { const r = await b.fn?.(); if (r !== false) close(); } catch (e) { toast(e.message, true); } finally { busy = false; } };
  for (const b of buttons || []) ft.append(h("button", { class: "btn " + (b.cls || ""), onclick: () => runB(b) }, b.text));
  // 0.8.4: Ctrl + Enter = 주 버튼(저장 · 보내기 …) 누르기 → 저장되면 창이 닫힘 (검사에 걸리면 안 닫히고 안내)
  const priB = (buttons || []).find(b => /\bpri\b/.test(b.cls || ""));
  bg._save = priB ? () => runB(priB) : null;
  if (priB && body?.querySelector?.("textarea, input:not([type=checkbox]):not([type=radio]):not([type=file]), select, .ssel"))
    ft.prepend(h("span", { class: "muted small ctrl-hint" }, `Ctrl + Enter = ${priB.text === "저장" ? "저장하고 닫기" : priB.text}`));
  if (!opts.noClose) ft.append(h("button", { class: "btn", onclick: tryClose }, "닫기"));
  const hd = h("div", { class: "hd", title: "제목 줄을 끌어서 창을 옮길 수 있습니다" }, title);
  const box = h("div", { class: "modal" + (opts.cls ? " " + opts.cls : "") }, hd, h("div", { class: "bd" }, body), ft);
  bg.append(box); dragByHeader(box, hd);
  // 0.8.0: 크기 조절 · 창 종류마다 마지막 크기 기억 (이 PC) · 제목 줄 더블클릭 = 원래 크기 · 공지 · 알림 팝업은 고정
  // 0.8.2: 네 변 · 네 모서리 어디든 잡고 늘림 (예전엔 오른쪽 아래 작은 모서리만). opts.grow = 창 높이를 따라 늘어날 칸 (한 일 칸)
  if (!opts.noClose && !/\bboard\b/.test(opts.cls || "")) {
    box.classList.add("rsz");
    const key = "wm_sz:" + (opts.key || `${opts.cls || ""}:${typeof title === "string" ? title.replace(/[0-9]+/g, "#").slice(0, 30) : "-"}`);
    const bd = box.querySelector(":scope > .bd"), grow = opts.grow || null;
    const fit = () => {   // 창 높이가 정해져 있으면 grow 칸이 남는 높이를 채움
      if (!grow || !box.style.height) return;
      grow.style.height = "";
      const cs = getComputedStyle(bd), used = [...bd.children].reduce((a, c) => a + c.offsetHeight, 0) + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
      const extra = bd.clientHeight - used;
      if (extra > 0) grow.style.height = (grow.offsetHeight + extra) + "px";
    };
    try { const s = JSON.parse(localStorage.getItem(key) || "null"); if (s?.w && s?.h) { box.style.width = Math.min(s.w, innerWidth - 16) + "px"; box.style.height = Math.min(s.h, innerHeight - 16) + "px"; requestAnimationFrame(fit); } } catch {}
    for (const d of ["n", "s", "e", "w", "ne", "nw", "se", "sw"]) {
      const g = h("div", { class: "rsz-g rsz-" + d });
      g.addEventListener("pointerdown", e => {
        if (e.button !== 0) return;
        e.preventDefault(); e.stopPropagation(); g.setPointerCapture(e.pointerId);
        const r = box.getBoundingClientRect();
        box.classList.add("moved"); box.style.left = r.left + "px"; box.style.top = r.top + "px"; box.style.width = r.width + "px"; box.style.height = r.height + "px";
        const x0 = e.clientX, y0 = e.clientY, MW = 360, MH = 200;
        document.body.classList.add("mresizing");
        const mv = ev => {
          const dx = ev.clientX - x0, dy = ev.clientY - y0;
          let L = r.left, T = r.top, W = r.width, H = r.height;
          if (d.includes("e")) W = Math.min(innerWidth - L - 4, Math.max(MW, r.width + dx));
          if (d.includes("s")) H = Math.min(innerHeight - T - 4, Math.max(MH, r.height + dy));
          if (d.includes("w")) { W = Math.max(MW, Math.min(r.right - 4, r.width - dx)); L = r.right - W; }
          if (d.includes("n")) { H = Math.max(MH, Math.min(r.bottom - 4, r.height - dy)); T = r.bottom - H; }
          box.style.left = L + "px"; box.style.top = T + "px"; box.style.width = W + "px"; box.style.height = H + "px"; fit();
        };
        const up = () => {
          g.removeEventListener("pointermove", mv); g.removeEventListener("pointerup", up); g.removeEventListener("pointercancel", up);
          document.body.classList.remove("mresizing");
          try { localStorage.setItem(key, JSON.stringify({ w: box.offsetWidth, h: box.offsetHeight })); } catch {}
        };
        g.addEventListener("pointermove", mv); g.addEventListener("pointerup", up); g.addEventListener("pointercancel", up);
      });
      box.append(g);
    }
    hd.addEventListener("dblclick", e => {
      if (e.target.closest("input,button,select")) return;
      box.classList.remove("moved"); for (const k of ["width", "height", "left", "top"]) box.style[k] = "";
      if (grow) grow.style.height = "";
      try { localStorage.removeItem(key); } catch {}
    });
  }
  bg.addEventListener("mousedown", e => { if (e.target === bg && !opts.noBgClose) (opts.bgEsc && bg._esc ? bg._esc() : close()); });   // 0.8.1: bgEsc = 바깥을 눌러도 쓴 게 있으면 물어봄
  document.body.append(bg);
  return close;
}
document.addEventListener("keydown", e => {
  if (e.key !== "Escape" || e.defaultPrevented || e.isComposing) return;
  if (document.querySelector(".note-inl")) return;                    // 한 줄 입력 칸이 먼저 처리
  const t = e.target; if (t?.classList?.contains("ssel-in") && t.parentElement?.querySelector(".ssel-list:not([hidden])")) return;   // 열린 고르기 목록
  const bg = topBg(); if (!bg || !bg._esc) return;                      // 공지 · 알림 팝업(확인 버튼만)은 Esc 로 안 닫힘
  e.preventDefault(); bg._esc();
});
// 0.8.4: Ctrl + Enter — 맨 위 창의 주 버튼 (한글 입력 중이면 글자가 확정된 뒤)
document.addEventListener("keydown", e => {
  if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey)) return;
  const bg = topBg(); if (!bg || !bg._save) return;
  e.preventDefault(); e.stopPropagation();
  if (e.isComposing) { let done = false; const go = () => { if (done) return; done = true; setTimeout(() => bg.isConnected && bg._save(), 0); }; e.target.addEventListener("compositionend", go, { once: true }); setTimeout(go, 250); return; }
  bg._save();
}, true);
function confirmBox(msg) {
  return new Promise(res => { let ok = false; const body = h("div", { class: "pre" }, msg);
    modal("확인", body, [{ text: "확인", cls: "pri", fn: () => { ok = true; res(true); } }]);
    const obs = new MutationObserver(() => { if (!body.isConnected) { obs.disconnect(); if (!ok) res(false); } }); obs.observe(document.body, { childList: true }); });
}
function field(label, el, full) { return [h("label", {}, label), full ? h("div", { class: "full" }, el) : el]; }
const modelsFor = part => M.models.filter(m => m.active && !m.hidden && (!part || m.part === part));
// 검색되는 고르기 칸: 누르면 목록, 글자를 치면 그 글자가 들어간 것만 (띄어 쓰면 모두 들어간 것) · ↑↓ Enter
function searchSel(options, value, attrs = {}) {
  const opts = options.map(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; return { v: String(v ?? ""), t: String(t) }; });
  let cur = String(value ?? ""); if (!opts.some(o => o.v === cur)) cur = opts[0]?.v ?? "";
  const label = v => opts.find(o => o.v === v)?.t ?? "";
  const inp = h("input", { class: "ssel-in", value: label(cur), placeholder: "글자를 치면 검색", disabled: attrs.disabled, autocomplete: "off", spellcheck: "false", title: "눌러서 고르기 · 글자를 치면 검색" });
  const list = h("div", { class: "ssel-list" }); list.hidden = true;
  const wrap = h("span", { class: "ssel" + (attrs.class ? " " + attrs.class : "") }, inp, h("i", { class: "ssel-car" }, "▾"), list);
  let hi = -1, shown = [];
  const mark = () => { [...list.children].forEach((el, k) => el.classList.toggle("hi", k === hi)); list.children[hi]?.scrollIntoView({ block: "nearest" }); };
  const draw = kw => {
    const ws = kw.trim().toLowerCase().split(/\s+/).filter(Boolean);
    shown = opts.filter(o => ws.every(w => o.t.toLowerCase().includes(w)));
    hi = ws.length ? (shown.length ? 0 : -1) : shown.findIndex(o => o.v === cur);
    list.replaceChildren(...(shown.length ? shown.map((o, k) => h("div", { class: "ssel-op" + (o.v === cur ? " cur" : ""), "data-i": k }, o.t)) : [h("div", { class: "ssel-no" }, "맞는 항목이 없습니다")]));
    mark();
  };
  const open = () => { if (inp.disabled) return; list.hidden = false; draw(""); inp.select(); };
  const close = () => { list.hidden = true; inp.value = label(cur); };
  const pick = o => { if (!o) return; const ch = o.v !== cur; cur = o.v; close(); if (ch) wrap.dispatchEvent(new Event("change", { bubbles: true })); };
  inp.addEventListener("focus", open);
  inp.addEventListener("mousedown", () => { if (list.hidden && document.activeElement === inp) open(); });
  inp.addEventListener("mouseup", e => { if (inp.value === label(cur)) { e.preventDefault(); setTimeout(() => inp.select(), 0); } });   // 0.8.0: 이미 커서가 있어도 누르면 전체 선택 → 바로 검색어 입력
  inp.addEventListener("input", () => { list.hidden = false; draw(inp.value); });
  inp.addEventListener("blur", close);
  inp.addEventListener("keydown", e => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (list.hidden) return open(); if (shown.length) { hi = (hi + (e.key === "ArrowDown" ? 1 : -1) + shown.length) % shown.length; mark(); } }
    else if (e.key === "Enter") { if (!list.hidden) { e.preventDefault(); pick(shown[hi]); } }
    else if (e.key === "Escape") { if (!list.hidden) { e.stopPropagation(); close(); } }
  });
  list.addEventListener("mousedown", e => { e.preventDefault(); const el = e.target.closest(".ssel-op"); if (el) pick(shown[Number(el.dataset.i)]); });
  Object.defineProperty(wrap, "value", { get() { return cur; }, set(v) { cur = opts.some(o => o.v === String(v ?? "")) ? String(v ?? "") : cur; inp.value = label(cur); } });
  return wrap;
}
const assignable = () => M.users.filter(u => u.active && !u.gone && !isLeadRole(u.role));
const isPLUser = id => M.users.find(u => u.id === id)?.role === "pl";
// 이름 "홍길동 책임" → 이름은 줄바꿈 없이, 직급은 작게
const nameTag = full => { if (!full) return ""; const [n, ...r] = String(full).split(" "); return h("span", { class: "nm" }, h("b", {}, n), r.length ? h("small", {}, " " + r.join(" ")) : ""); };

// ── 날짜 입력: 연(4) · 월(2) · 일(2) 칸, 다 채우면 다음 칸으로, Tab이면 0을 채워 넘어감 ──
function dateInput(value, attrs = {}) {
  const [y0, m0, d0] = (value || "").split("-");
  const mk = (cls, len, ph, v) => h("input", { class: "dp " + cls, inputmode: "numeric", maxlength: len, placeholder: ph, value: v || "", disabled: attrs.disabled, autocomplete: "off" });
  const y = mk("y", 4, "연도", y0), m = mk("m", 2, "월", m0), d = mk("d", 2, "일", d0);
  const pick = h("input", { type: "date", class: "dp-native", tabindex: -1, disabled: attrs.disabled });
  const cal = h("button", { type: "button", class: "dp-cal", tabindex: -1, title: "달력에서 고르기", disabled: attrs.disabled }, "📅");
  const wrap = h("span", { class: "dt" + (attrs.disabled ? " dis" : "") }, y, h("i", {}, "-"), m, h("i", {}, "-"), d, cal, pick);
  const pad = el => { if (el.value.length === 1) el.value = "0" + el.value; };
  const setAll = s => { const mm = String(s).match(/(\d{4})\D?(\d{1,2})\D?(\d{1,2})/); if (!mm) return false; y.value = mm[1]; m.value = mm[2].padStart(2, "0"); d.value = mm[3].padStart(2, "0"); wrap.dispatchEvent(new Event("change", { bubbles: true })); return true; };
  const digits = el => { const v = el.value.replace(/\D/g, ""); if (v !== el.value) el.value = v; };
  y.addEventListener("input", () => { digits(y); if (y.value.length === 4) { m.focus(); m.select(); } });
  m.addEventListener("input", () => { digits(m); if (m.value.length === 2) { d.focus(); d.select(); } });
  d.addEventListener("input", () => digits(d));
  for (const el of [m, d]) el.addEventListener("blur", () => pad(el));
  for (const [el, prev] of [[m, y], [d, m]]) el.addEventListener("keydown", e => { if (e.key === "Backspace" && !el.value) { e.preventDefault(); prev.focus(); } });
  for (const el of [y, m, d]) {
    el.addEventListener("paste", e => { const t = e.clipboardData.getData("text"); if (setAll(t)) e.preventDefault(); });
    el.addEventListener("focus", () => el.select());
    el.addEventListener("change", e => { e.stopPropagation(); wrap.dispatchEvent(new Event("change", { bubbles: true })); });
  }
  // 빈 칸일 때 달력 값을 오늘로 미리 넣으면, 오늘을 눌러도 값이 그대로라 '바뀜'이 안 생겨 입력되지 않았음 → 빈 값으로 열기
  cal.addEventListener("click", () => { pick.value = wrap.value || ""; try { pick.showPicker(); } catch { pick.click(); } });
  for (const ev of ["change", "input"]) pick.addEventListener(ev, () => pick.value && pick.value !== wrap.value && setAll(pick.value));
  Object.defineProperty(wrap, "value", {
    get() { pad(m); pad(d); if (!y.value && !m.value && !d.value) return ""; return `${y.value}-${m.value}-${d.value}`; },
    set(v) { const [a, b, c] = (v || "").split("-"); y.value = a || ""; m.value = b || ""; d.value = c || ""; },
  });
  Object.defineProperty(wrap, "disabled", { set(v) { for (const el of [y, m, d, cal]) el.disabled = !!v; wrap.classList.toggle("dis", !!v); } });
  return wrap;
}

// ── 개인 설정 (열 너비 · 행 높이 · 접기) : 서버에 사람별로 저장 ──
const prefTimers = {};
function getPref(k, def) { const v = M?.prefs?.[k]; if (v == null) return def; try { return JSON.parse(v); } catch { return v; } }
function setPref(k, v) {
  M.prefs = M.prefs || {}; if (v == null) delete M.prefs[k]; else M.prefs[k] = JSON.stringify(v);
  clearTimeout(prefTimers[k]); prefTimers[k] = setTimeout(() => api("PUT", "/api/prefs", { [k]: v == null ? null : JSON.stringify(v) }).catch(() => {}), 500);
}

// 표 열 너비 · 행 높이 조절 (머리글 오른쪽 끝 / 첫 칸 아래쪽 끝을 끌기, 두 번 누르면 원래대로)
function resizable(table, key) {
  const widths = getPref("cw:" + key, {}) || {};
  const rowH = getPref("rh:" + key, 0);
  if (rowH) table.style.setProperty("--rowh", rowH + "px");
  table.classList.add("rsz");
  const ths = table.tHead ? [...table.tHead.rows[0].cells] : [];
  ths.forEach((th, i) => {
    if (widths[i]) { th.style.width = th.style.minWidth = th.style.maxWidth = widths[i] + "px"; }
    const g = h("span", { class: "col-grip", title: "끌어서 열 너비 조절 · 두 번 누르면 원래대로" });
    g.addEventListener("mousedown", e => {
      e.preventDefault(); e.stopPropagation();
      const x0 = e.clientX, w0 = th.getBoundingClientRect().width;
      document.body.classList.add("resizing");
      const mv = ev => { const w = Math.max(40, Math.round(w0 + ev.clientX - x0)); th.style.width = th.style.minWidth = th.style.maxWidth = w + "px"; widths[i] = w; };
      const up = () => { document.removeEventListener("mousemove", mv); document.removeEventListener("mouseup", up); document.body.classList.remove("resizing"); setPref("cw:" + key, widths); };
      document.addEventListener("mousemove", mv); document.addEventListener("mouseup", up);
    });
    g.addEventListener("dblclick", e => { e.stopPropagation(); delete widths[i]; th.style.width = th.style.minWidth = th.style.maxWidth = ""; setPref("cw:" + key, widths); });
    g.addEventListener("click", e => e.stopPropagation());
    th.append(g);
  });
  // 행 높이: 아무 행의 첫 칸 아래 끝을 끌면 그 표의 모든 행 높이가 바뀜
  table.addEventListener("mousedown", e => {
    const td = e.target.closest("tbody td:first-child"); if (!td) return;
    const r = td.getBoundingClientRect(); if (e.clientY < r.bottom - 5) return;
    e.preventDefault();
    const y0 = e.clientY, h0 = r.height; document.body.classList.add("resizing-r");
    const mv = ev => { const v = Math.max(22, Math.round(h0 + ev.clientY - y0)); table.style.setProperty("--rowh", v + "px"); table.dataset.rh = v; };
    const up = () => { document.removeEventListener("mousemove", mv); document.removeEventListener("mouseup", up); document.body.classList.remove("resizing-r"); if (table.dataset.rh) setPref("rh:" + key, Number(table.dataset.rh)); };
    document.addEventListener("mousemove", mv); document.addEventListener("mouseup", up);
  });
  table.addEventListener("mousemove", e => {
    const td = e.target.closest("tbody td:first-child");
    table.classList.toggle("rh-hover", !!td && e.clientY >= td.getBoundingClientRect().bottom - 5);
  });
  table.addEventListener("dblclick", e => {
    const td = e.target.closest("tbody td:first-child"); if (!td || e.clientY < td.getBoundingClientRect().bottom - 5) return;
    table.style.removeProperty("--rowh"); setPref("rh:" + key, null);
  });
  return table;
}

// 끌어서 순서 바꾸기: 행에 마우스를 올리면 ⠿ 손잡이가 보이고, 그걸 잡고 옮김
function dragHandle() { return h("span", { class: "grip", title: "잡고 끌어서 순서 바꾸기", onclick: e => e.stopPropagation() }, "⠿"); }
function sortable(tbody, rowSel, onDrop) {
  let drag = null;
  tbody.addEventListener("mousedown", e => { const g = e.target.closest(".grip"); if (!g) return; const tr = g.closest(rowSel); if (tr) tr.draggable = true; });
  tbody.addEventListener("dragstart", e => { drag = e.target.closest(rowSel); if (!drag) return; drag.classList.add("dragging"); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", drag.dataset.id || ""); });
  tbody.addEventListener("dragover", e => {
    if (!drag) return; e.preventDefault();
    const over = e.target.closest(rowSel); if (!over || over === drag || over.parentNode !== drag.parentNode) return;
    const r = over.getBoundingClientRect(); over.parentNode.insertBefore(drag, e.clientY < r.top + r.height / 2 ? over : over.nextSibling);
  });
  const end = async () => {
    if (!drag) return; const d = drag; drag = null; d.classList.remove("dragging"); d.draggable = false;
    const ids = [...tbody.querySelectorAll(rowSel)].map(tr => Number(tr.dataset.id)).filter(Boolean);
    try { await onDrop(ids); } catch (e) { toast(e.message, true); }
  };
  tbody.addEventListener("dragend", end);
  document.addEventListener("mouseup", () => { if (!drag) for (const tr of tbody.querySelectorAll("[draggable=true]")) tr.draggable = false; });
  tbody.addEventListener("drop", e => e.preventDefault());
}
async function saveOrder(ids) { await api("PUT", "/api/tasks/order", { ids }); toast("순서를 저장했습니다"); }

// 접기 · 펴기 (사람별로 기억)
function foldable(key, title, body, defOpen = false) {
  const open = getPref("fold:" + key, defOpen);
  const head = h("button", { class: "fold-hd" + (open ? " open" : ""), type: "button" }, h("span", { class: "car" }, "▸"), title);
  const box = h("div", { class: "fold-bd" }, body); box.hidden = !open;
  head.addEventListener("click", () => { box.hidden = !box.hidden; head.classList.toggle("open", !box.hidden); setPref("fold:" + key, !box.hidden); });
  return h("div", { class: "fold" }, head, box);
}

// ── 로그인 · 시작 ──
// 처음 설정 (관리자 비밀번호가 하나도 없을 때): 프로그램 창 · 로그에 나온 설정 코드 + 마스터/팀장 아이디 + 새 비밀번호
function showSetup() {
  $("#top").hidden = true;
  const code = h("input", { placeholder: "설정 코드 (프로그램 창 · 로그에 나온 8자리)", inputmode: "numeric" }), id = h("input", { placeholder: "마스터 또는 팀장 아이디 (예: 홍길동, 팀장)" });
  const n1 = h("input", { type: "password", placeholder: "새 비밀번호 (8자 이상)" }), n2 = h("input", { type: "password", placeholder: "새 비밀번호 확인" });
  const er = h("div", { class: "err small" });
  app().replaceChildren(h("div", { class: "login" }, h("h1", {}, "처음 설정"),
    h("div", { class: "help" }, "아직 관리자 비밀번호가 없습니다. 프로그램을 실행한 창(도커는 컨테이너 로그)에 나온 설정 코드로 관리자 비밀번호를 정합니다. 다른 사람의 처음 비밀번호는 로그인 후 관리 > 계정 > '비밀번호 초기화'로 만듭니다."),
    code, id, n1, n2, h("button", { class: "btn pri", onclick: async () => {
      if (n1.value !== n2.value) { er.textContent = "새 비밀번호 두 칸이 다릅니다"; return; }
      try { await api("POST", "/api/setup", { code: code.value.trim(), login: id.value.trim(), pw: n1.value }); toast("관리자 비밀번호를 정했습니다. 로그인하세요."); showLogin(); } catch (e) { er.textContent = e.message; }
    } }, "설정하기"), er));
  code.focus();
}
async function showLogin(msg) {
  try { const r = await fetch("/api/setup").then(x => x.json()); if (r.needed) return showSetup(); } catch {}
  $("#top").hidden = true;
  const id = h("input", { placeholder: "아이디 (이름)", autocomplete: "username" });
  const pw = h("input", { type: "password", placeholder: "비밀번호", autocomplete: "current-password" });
  const er = h("div", { class: "err small" }, msg || "");
  const go = async () => {
    try { const r = await api("POST", "/api/login", { login: id.value.trim(), pw: pw.value }); await boot(r.must_change); }
    catch (e) { er.textContent = e.message; }
  };
  pw.addEventListener("keydown", e => { if (e.key === "Enter") go(); });
  app().replaceChildren(h("div", { class: "login" }, h("h1", {}, "회로팀 업무관리"), h("div", { style: "margin-bottom:14px" }),
    id, pw, h("button", { class: "btn pri", onclick: go }, "로그인"), er,
    h("div", { style: "text-align:center;margin-top:14px" }, h("button", { class: "link2", onclick: () => showForgot(id.value.trim()) }, "비밀번호를 잊었나요?")),
    location.protocol === "https:" ? certBox() : ""));
  id.focus();
}
// 내부 인증서 설치 안내 (PC마다 한 번) — 그림 따라 하기
const CERT_DONE = "wl_cert_done";
function certBox() {
  let done = false; try { done = localStorage.getItem(CERT_DONE) === "1"; } catch {}
  if (done) return h("div", { style: "text-align:center;margin-top:6px" }, h("button", { class: "link2", onclick: certHelp }, "🔒 인증서 설치 안내 다시 보기"));
  return h("button", { class: "cert-box", onclick: certHelp },
    h("div", { class: "cb-t" }, "🔒 주소창에 '주의 요함'이 보이나요?"),
    h("div", { class: "cb-s" }, "인증서 설치 (PC마다 한 번 · 1분) — 그림 보고 따라 하기 ▶"));
}
const CERT_STEPS = [
  "인증서 내려받기 → 받은 파일 열기", "'열기 - 보안 경고'가 뜨면 [열기]", "[인증서 설치] 누르기", "[현재 사용자] 그대로 → [다음]",
  "[모든 인증서를 다음 저장소에 저장] → [찾아보기]", "[신뢰할 수 있는 루트 인증 기관] → [확인]", "칸 확인 → [다음]", "[마침]",
  "보안 경고 → [예]", "'가져오기를 완료했습니다' → [확인]", "크롬 · 엣지를 모두 닫고 다시 접속"];
async function certHelp() {
  let i = 0, fp = "";
  try { fp = (await fetch("/ca-info").then(r => r.json())).sha1 || ""; } catch {}
  const img = h("img", { class: "cert-img", alt: "" });
  const cap = h("div", { class: "cert-cap" }), extra = h("div"), dots = h("div", { class: "cert-dots" });
  const prev = h("button", { class: "btn", onclick: () => go(i - 1) }, "◀ 이전"), next = h("button", { class: "btn pri", onclick: () => go(i + 1) }, "다음 ▶");
  const dl = h("a", { class: "btn pri cert-dl", href: "/ca.crt", download: "workmgmt-ca.crt", onclick: () => setTimeout(() => go(1), 600) }, "⬇ 인증서 내려받기");
  const finish = h("button", { class: "btn pri", onclick: () => { try { localStorage.setItem(CERT_DONE, "1"); } catch {} close(); toast("브라우저 창을 모두 닫고 다시 열면 '주의 요함'이 없어집니다"); if ($("#top").hidden) showLogin(); } }, "설치 끝 (이 안내 접기)");
  const go = n => {
    i = Math.max(0, Math.min(CERT_STEPS.length - 1, n));
    img.src = `/guide/c${i + 1}.png`;
    cap.replaceChildren(h("b", {}, `${i + 2} / ${CERT_STEPS.length + 1}`), "  ", CERT_STEPS[i]);
    extra.replaceChildren(
      i === 0 ? h("div", { class: "row", style: "margin:4px 0 10px" }, dl, h("span", { class: "muted small" }, "다운로드 목록이 안 보이면 Ctrl + J")) : "",
      i === 8 && fp ? h("div", { class: "cert-fp" }, "창의 지문(sha1)이 이 값과 같으면 [예]: ", h("code", {}, fp)) : "");
    dots.replaceChildren(...CERT_STEPS.map((_, k) => h("span", { class: k === i ? "on" : "", onclick: () => go(k) })));
    prev.disabled = i === 0; next.hidden = i === CERT_STEPS.length - 1; finish.hidden = i !== CERT_STEPS.length - 1;
  };
  const key = e => { if (e.key === "ArrowRight") go(i + 1); if (e.key === "ArrowLeft") go(i - 1); };
  document.addEventListener("keydown", key);
  const close = modal("주소창 '주의 요함' 없애기 · 그림대로 따라 하기", h("div", {}, cap, extra, img, dots,
    h("div", { class: "row", style: "justify-content:center;gap:10px;margin-top:8px" }, prev, next, finish),
    h("div", { class: "help", style: "margin-top:10px" }, "회사 PC 정책으로 설치가 막히면 IT팀에 '업무관리 인증서 배포'를 요청하세요 (그룹 정책으로 한 번에 설치). 인증서 이름: 회로팀 업무관리 내부 인증 기관")), []);
  const obs = new MutationObserver(() => { if (!document.body.contains(img)) { document.removeEventListener("keydown", key); obs.disconnect(); } });
  obs.observe(document.body, { childList: true });
  go(0);
}
// 비밀번호 찾기: 아이디 + 회사 메일 → 인증번호 메일 → 인증번호 + 새 비밀번호
function showForgot(login0) {
  $("#top").hidden = true;
  const id = h("input", { placeholder: "아이디 (이름)", value: login0 || "" }), em = h("input", { placeholder: "등록한 회사 메일" });
  const code = h("input", { placeholder: "메일로 받은 인증번호 6자리", inputmode: "numeric", maxlength: 6 });
  const n1 = h("input", { type: "password", placeholder: "새 비밀번호 (6자 이상)" }), n2 = h("input", { type: "password", placeholder: "새 비밀번호 확인" });
  const msg = h("div", { class: "small", style: "margin:4px 0 10px;min-height:18px" });
  const step2 = h("div", {}, h("div", { class: "muted small", style: "margin-top:6px" }, "2. 인증번호와 새 비밀번호"), code, n1, n2,
    h("button", { class: "btn pri", onclick: async () => {
      if (n1.value !== n2.value) { msg.className = "err small"; msg.textContent = "새 비밀번호 두 칸이 다릅니다"; return; }
      try { await api("POST", "/api/reset/confirm", { login: id.value.trim(), code: code.value.trim(), new: n1.value }); toast("비밀번호를 바꿨습니다. 새 비밀번호로 로그인하세요."); showLogin(); }
      catch (e) { msg.className = "err small"; msg.textContent = e.message; }
    } }, "새 비밀번호로 바꾸기"));
  step2.hidden = true;
  app().replaceChildren(h("div", { class: "login" }, h("h1", {}, "비밀번호 찾기"),
    h("div", { class: "muted small" }, "1. 아이디와 '내 정보'에 등록한 회사 메일"), id, em,
    h("button", { class: "btn pri", onclick: async () => {
      try { const r = await api("POST", "/api/reset/request", { login: id.value.trim(), email: em.value.trim() }); msg.className = "small"; msg.textContent = r.msg; step2.hidden = false; code.focus(); }
      catch (e) { msg.className = "err small"; msg.textContent = e.message; }
    } }, "인증번호 받기"), msg, step2,
    h("div", { class: "help", style: "margin-top:14px" }, "메일을 등록하지 않았거나 메일이 오지 않으면:", h("br"),
      h("button", { class: "btn sm", style: "margin-top:6px", onclick: async () => { if (!id.value.trim()) { msg.className = "err small"; msg.textContent = "아이디를 적어 주세요"; return; } const r = await api("POST", "/api/reset/askadmin", { login: id.value.trim() }); msg.className = "small"; msg.textContent = r.msg; } }, "팀장 · 마스터에게 초기화 요청")),
    h("div", { style: "text-align:center;margin-top:10px" }, h("button", { class: "link2", onclick: () => showLogin() }, "← 로그인으로"))));
  (login0 ? em : id).focus();
}

async function boot(forcePw) {
  try { M = await api("GET", "/api/meta"); } catch { return; }
  $("#top").hidden = false;
  applyTheme(getPref("theme", (() => { try { return localStorage.getItem("theme") || ""; } catch { return ""; } })()));
  applyDark(getPref("dark", (() => { try { return localStorage.getItem("dark") || "0"; } catch { return "0"; } })()));
  $("#who").textContent = `${M.user.name} · ${roleKo[M.user.role]}${M.user.part ? " · " + M.user.part : ""}`;
  if (forcePw || M.user.must_change) { location.hash = "#/pw"; }
  buildNav(); route(); setBell(M.notifUnread); knownRev = null; setTimeout(() => poll(), 400);   // 들어오자마자 팝업 확인
  if (!M.myEmail && !M.user.must_change) { try { if (!sessionStorage.getItem("emailTip")) { sessionStorage.setItem("emailTip", "1"); setTimeout(() => toast("비밀번호를 잊었을 때를 위해 오른쪽 위 '내 정보'에서 회사 메일을 등록해 주세요"), 1200); } } catch {} }
}
// ── 알림 (우상단 🔔) ──
function setBell(n) { const b = $("#bellN"); b.hidden = !n; b.textContent = n > 99 ? "99+" : n; }
const NK = { 업무: "📋", 이슈: "⚠", 요청: "✉", 버전: "⬆", 계정: "🔑", 미입력: "⏰", 공지: "📢" };
async function openBell() {
  const pn = $("#bellPanel");
  if (!pn.hidden) { pn.hidden = true; return; }
  const d = await api("GET", "/api/notifs"); setBell(d.unread);
  const item = n => h("div", { class: "bn-it" + (n.read ? "" : " new"), onclick: async () => { if (!n.read) await api("POST", "/api/notifs/read", { id: n.id }); pn.hidden = true; const r = await api("GET", "/api/notifs"); setBell(r.unread); if (n.link) { if (location.hash === n.link) route(); else location.hash = n.link; } } },
    h("span", { class: "bn-k" }, NK[n.kind] || "•"), h("div", {}, h("div", { class: "bn-t" }, n.text), h("div", { class: "bn-d" }, `${n.kind} · ${n.created.slice(5, 16)}`)));
  pn.replaceChildren(h("div", { class: "bn-hd" }, h("b", {}, "알림"), h("span", { class: "muted small" }, d.unread ? ` 새 알림 ${d.unread}` : ""), h("div", { class: "spacer" }),
    d.unread ? h("button", { class: "link2", onclick: async e => { e.stopPropagation(); await api("POST", "/api/notifs/read", { all: true }); pn.hidden = true; setBell(0); openBell(); } }, "모두 읽음") : ""),
    h("div", { class: "bn-list" }, d.list.length ? d.list.map(item) : h("div", { class: "muted small", style: "padding:18px;text-align:center" }, "알림이 없습니다")));
  pn.hidden = false;
}
$("#btnBell").addEventListener("click", e => { e.stopPropagation(); openBell().catch(er => toast(er.message, true)); });
document.addEventListener("click", e => { const pn = $("#bellPanel"); if (!pn.hidden && !e.target.closest(".bell-wrap")) pn.hidden = true; });
// 1분마다: 알림 수 + 다른 사람이 바꾼 공통 정보(계정 · 모델 · 이슈 담당 …) 반영
//  - 바뀌었으면 기준 정보(M)를 조용히 다시 읽음 → 다음에 여는 화면 · 창부터 새 값
//  - 지금 화면은 입력 중이 아니고 2분 넘게 손대지 않았을 때만 다시 그림 (스크롤 위치 유지)
let knownRev = null, needRedraw = false, lastTouch = Date.now();
for (const ev of ["keydown", "mousedown", "wheel", "touchstart"]) document.addEventListener(ev, () => { lastTouch = Date.now(); }, { passive: true, capture: true });
const busy = () => !!document.querySelector(".modal-bg") || ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName) || Date.now() - lastTouch < 120000;
async function poll() {
  if (!M || M.user.must_change) return;
  try {
    const d = await api("GET", "/api/notifs"); setBell(d.unread); setDots(d.dots); showPops(d.pops);
    if (knownRev === null) knownRev = d.rev;
    else if (d.rev !== knownRev) { knownRev = d.rev; const role = M.user.role, part = M.user.part; M = await api("GET", "/api/meta"); if (M.user.role !== role || M.user.part !== part) buildNav(); needRedraw = true; }
    if (needRedraw && !busy()) { needRedraw = false; const y = window.scrollY; await route(); requestAnimationFrame(() => window.scrollTo(0, y)); }
  } catch {}
}
setInterval(() => { if (!document.hidden) poll(); }, 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) poll(); });   // 다른 창을 보다 돌아오면 바로 확인
function buildNav() {
  const P = M.perms, items = [];
  if (P.sheet) items.push(["#/me", "내 업무"], ["#/myissues", "내 이슈"]);
  else if (P.admin) items.push(["#/me", "내 업무"]);   // 0.8.5: 팀장 · 임원 = 내 업무(탭: 내 업무 · 받은 업무 · 내가 준 업무)
  if (P.pl || P.master) items.push(["#/part", P.master ? "파트 이슈" : "우리 파트 이슈"]);   // 0.8.4: 마스터는 파트를 골라 PL 화면을 봄
  if (P.assign) items.push(["#/assign", "업무 지정"]);
  if (P.admin) items.push(["#/dash", "업무로드"], ["#/registry", "이슈 정리"], ["#/people", "사람별"]);
  if (P.std) items.push(["#/master", "기준정보"]);
  if (P.admin) items.push(["#/admin", "관리"]);
  items.push(["#/notices", "공지"], ["#/requests", "요청"]);
  const dot = { "#/me": M.dots?.me, "#/recv": M.dots?.me, "#/myissues": M.dots?.myissues };
  $("#nav").replaceChildren(...items.map(([href, t]) => h("a", { href }, t, href === "#/requests" && M.reqPending ? h("span", { class: "nbadge" }, M.reqPending) : "", dot[href] ? h("i", { class: "ndot", title: "새로 지정됐거나 바뀐 것이 있습니다" }) : "")));
  for (const a of document.querySelectorAll("nav a")) a.classList.toggle("on", (location.hash || "").startsWith(a.getAttribute("href")));
}
// 0.7.1: 비밀번호 칸에서 Caps Lock 이 켜져 있으면 칸 아래에 안내
function capsCheck(e) {
  const el = e.target; if (!(el instanceof HTMLInputElement) || el.type !== "password") return;
  let tip = el.nextElementSibling?.classList?.contains("caps-tip") ? el.nextElementSibling : null;
  const on = e.type !== "blur" && typeof e.getModifierState === "function" && e.getModifierState("CapsLock");
  if (on && !tip) { tip = h("div", { class: "caps-tip", role: "status" }, "⇪ Caps Lock 이 켜져 있습니다"); el.after(tip); }
  if (tip) tip.hidden = !on;
}
for (const ev of ["keydown", "keyup", "mousedown", "focusin"]) document.addEventListener(ev, capsCheck, true);
document.addEventListener("blur", capsCheck, true);
// 0.7.0: 빨간 점 — 탭을 열면 탭의 점이 꺼지고, 행을 누르면 행의 점이 꺼짐
function setDots(d) { if (!M || !d) return; if (M.dots?.me !== d.me || M.dots?.myissues !== d.myissues) { M.dots = d; buildNav(); } }
async function dotSeen(tab) { if (M.dots?.[tab]) { try { setDots((await api("POST", "/api/dots/seen", { tab })).dots); } catch {} } }
async function dotClear(type, id) { try { setDots((await api("POST", "/api/dots/clear", { type, id })).dots); for (const el of document.querySelectorAll(`.rdot[data-k="${type}:${id}"]`)) el.remove(); } catch {} }
const rdot = (type, id) => h("i", { class: "rdot", "data-k": `${type}:${id}`, title: "새로 지정됐거나 바뀌었습니다 · 누르면 표시가 꺼집니다" });
// 0.7.0: 화면 가운데 팝업 — 공지 · 업무 지정/변경 · 이슈 담당 · 요청 · 업데이트 안내. '확인'을 눌러야 닫힘 (입력 중에는 입력이 끝난 뒤에 띄움)
let popShown = false, popWait = null, lastKey = 0;
document.addEventListener("keydown", () => { lastKey = Date.now(); }, true);
const typingNow = () => ["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName) && Date.now() - lastKey < 4000;
const POPK = { "공지": ["📢", "notice"], "업데이트 안내": ["⬆", "ver"], "버전 공지 초안": ["⬆", "ver"], "업무 지정": ["📋", "task"], "업무 변경": ["📋", "task"], "이슈 담당 지정": ["⚠", "issue"], "이슈 담당 변경": ["⚠", "issue"], "이슈 담당 해제": ["⚠", "issue"] };
function showPops(list) {
  if (!list?.length || popShown) return;
  if (typingNow()) { clearTimeout(popWait); popWait = setTimeout(() => showPops(list), 1500); return; }
  popShown = true;
  const ids = list.map(n => n.id);
  const ack = async () => { try { const r = await api("POST", "/api/notifs/ack", { ids }); setBell(r.unread); } catch {} };
  const card = n => {
    const d = n.data || {}, what = d.what || n.kind, [ic, cls] = POPK[what] || (n.kind === "요청" ? ["✉", "req"] : ["•", ""]);
    const rows = Object.entries(d).filter(([k, v]) => !["what", "by", "제목", "본문", "notice_id", "draft_id"].includes(k) && v !== "" && v != null);
    return h("div", { class: "pop-it " + cls },
      h("div", { class: "pop-hd" }, h("span", { class: "pop-ic" }, ic), h("b", {}, what), d.by ? h("span", { class: "pop-by" }, `${d.by}`) : "", h("div", { class: "spacer" }), h("span", { class: "muted small" }, n.created.slice(5, 16).replace("-", "/"))),
      d["제목"] ? h("div", { class: "pop-ttl" }, d["제목"]) : h("div", { class: "pop-txt" }, n.text),
      d["본문"] ? h("div", { class: "pop-body pre" }, d["본문"]) : "",
      n.kind === "요청" && (d["내용"] || d["답변"]) ? h("div", { style: "display:flex;justify-content:flex-end;margin-top:4px" }, copyBtn(d["내용"] || d["답변"], "📋 내용 복사")) : "",
      rows.length ? h("div", { class: "pop-kv" }, rows.map(([k, v]) => [h("span", {}, k), h("div", { class: "pre" }, String(v))])) : "",
      n.link ? h("div", { class: "pop-go" }, h("button", { class: "link2", onclick: async () => { await ack(); close(); if (location.hash === n.link) route(); else location.hash = n.link; } }, { "#/me": "내 업무로 가기 →", "#/myissues": "내 이슈로 가기 →", "#/requests": "요청으로 가기 →", "#/notices": "공지로 가기 →" }[n.link] || "바로 가기 →")) : "");
  };
  const close = modal([h("span", {}, "알림"), h("span", { class: "nbadge", style: "position:static;margin-left:4px" }, list.length)], h("div", { class: "pop-list" }, list.map(card)),
    [{ text: "확인", cls: "pri", fn: ack }], { cls: "pop", noBgClose: true, noClose: true, onClose: () => { popShown = false; setTimeout(() => poll().catch(() => {}), 300); } });
}
$("#btnOut").addEventListener("click", async () => { try { await api("POST", "/api/logout", {}); } catch {} M = null; showLogin(); });
$("#btnPw").addEventListener("click", () => { location.hash = "#/pw"; });
// 화면 모양 A · B · C (사람별 저장 · 로그인 화면에서도 이 PC에서 마지막에 쓴 것)
function applyTheme(t) {
  t = ["a", "b", "c"].includes(t) ? t : "b";   // 기본은 화면 B
  document.documentElement.dataset.theme = t;
  $("#selTheme").value = t; try { localStorage.setItem("theme", t); } catch {}
}
try { applyTheme(localStorage.getItem("theme") || ""); } catch {}
// 다크 모드 (화면 A · B · C 모두 · 사람별 저장 · 로그인 화면에서도 이 PC에서 마지막에 쓴 것)
function applyDark(on) {
  on = on === true || on === "1";
  if (on) document.documentElement.dataset.dark = "1"; else delete document.documentElement.dataset.dark;
  $("#btnDark").textContent = on ? "☀️" : "🌙"; $("#btnDark").title = on ? "밝은 화면으로" : "다크 모드로";
  try { localStorage.setItem("dark", on ? "1" : "0"); } catch {}
}
try { applyDark(localStorage.getItem("dark") || "0"); } catch {}
$("#btnDark").addEventListener("click", () => { const on = document.documentElement.dataset.dark !== "1"; applyDark(on); setPref("dark", on ? "1" : "0"); if (location.hash.startsWith("#/dash")) route(); });
$("#selTheme").addEventListener("change", e => { applyTheme(e.target.value); setPref("theme", e.target.value); });
window.addEventListener("hashchange", route);

async function route() {
  if (!M) return;
  const hs = location.hash || (M.perms.sheet ? "#/me" : "#/dash");
  for (const a of document.querySelectorAll("nav a")) a.classList.toggle("on", hs.startsWith(a.getAttribute("href")));
  app().replaceChildren(h("div", { class: "loading" }, "불러오는 중…"));
  try {
    if (M.user.must_change && hs !== "#/pw") { location.hash = "#/pw"; return; }
    let m;
    if (hs === "#/pw") return pagePw();
    if (!M.perms.sheet && (hs === "#/me" || hs === "#/recv" || hs.startsWith("#/me/"))) return pageLeadWork(hs === "#/recv" ? "recv" : hs.split("/")[2] || "");   // 0.8.5
    if (hs === "#/me") return pageMe(M.user.id, false);
    if (hs === "#/myissues") return pageMyIssues();
    if (hs === "#/part") return pageIssues("part");
    if (hs === "#/assign") return pageAssign();
    if ((m = hs.match(/^#\/assign\/issue\/(\d+)$/))) return pageAssign(Number(m[1]));   // 0.8.4: 이슈 창의 [+ 하위 업무 지정]
    if (hs === "#/dash") return pageDash();
    if (hs === "#/summary" || (hs === "#/registry" && !M.perms.admin)) { location.hash = M.perms.admin ? "#/registry" : M.perms.pl ? "#/part" : "#/myissues"; return; }   // 0.7.2: 이슈 요약은 이슈 정리로 합침 · 권한 없으면 볼 수 있는 이슈 화면으로
    if (hs === "#/registry") return pageIssues("all");
    if ((m = hs.match(/^#\/people(?:\/(\d+)(?:\/(mine|recv|given))?)?$/))) return pagePeople(m[1] ? Number(m[1]) : 0, m[2] || "");
    if (hs === "#/master") return pageMaster();
    if (hs.startsWith("#/master/")) { sessionStorage.setItem("mtab", hs.split("/")[2] || "g"); return pageMaster(); }   // 0.8.6: 알림에서 탭 바로 열기
    if (hs === "#/admin") return pageAdmin();
    if (hs === "#/requests") return pageRequests();
    if (hs === "#/notices") return pageNotices();
    location.hash = M.perms.sheet ? "#/me" : "#/dash";
  } catch (e) { app().replaceChildren(h("div", { class: "card err" }, e.message)); }
}

// ── 비밀번호 ──
function pagePw() {
  const o = h("input", { type: "password" }), n1 = h("input", { type: "password" }), n2 = h("input", { type: "password" });
  const em = h("input", { value: M.myEmail || "", placeholder: M.mailDomain ? `이름@${M.mailDomain.replace(/^@/, "")}` : "회사 메일 주소" });
  app().replaceChildren(h("h1", {}, "내 정보"),
    M.user.must_change ? "" : h("div", { class: "card", style: "max-width:460px;margin-bottom:18px" }, h("h2", { style: "margin-top:0" }, "회사 메일 (비밀번호 찾기용)"),
      h("div", { class: "form" }, ...field("메일", em)),
      h("div", { class: "muted small", style: "margin-top:8px" }, M.mailReady ? "비밀번호를 잊으면 로그인 화면 > '비밀번호를 잊었나요?'에서 이 메일로 인증번호를 받습니다." : "메일 보내기는 서버 설정 후 쓸 수 있습니다. 그전에는 '팀장 · 마스터에게 초기화 요청'을 씁니다."),
      h("div", { class: "row", style: "margin-top:10px" }, h("button", { class: "btn pri", onclick: async () => { try { await api("PUT", "/api/me/email", { email: em.value.trim() }); M.myEmail = em.value.trim().toLowerCase(); toast("메일을 저장했습니다"); } catch (e) { toast(e.message, true); } } }, "메일 저장"))),
    // 0.8.4: 업무 지정 메일 (관리에서 켜 둔 때만 보임)
    ...(M.mailAssign && !M.user.must_change ? [h("h2", {}, "알림 설정"), h("div", { class: "card", style: "max-width:460px;margin-bottom:18px" }, (() => {
      const c = h("input", { type: "checkbox", checked: !!getPref("mailAssign", M.mailAssignDefault), disabled: !M.myEmail });
      c.addEventListener("change", () => { setPref("mailAssign", c.checked); toast(c.checked ? "업무가 지정되면 메일로도 알립니다" : "메일 알림을 껐습니다"); });
      return h("label", { class: "chk" }, c, " 업무 · 이슈 하위 업무가 지정되면 회사 메일로도 받기");
    })(), h("div", { class: "muted small", style: "margin-top:6px" }, M.myEmail ? `받는 주소: ${M.myEmail} · 사이트 알림(팝업 · 🔔)은 그대로 옵니다.` : "위에서 회사 메일을 먼저 저장하세요."))] : []),
    ...(M.perms.sheet ? [h("h2", {}, "입력 설정"), h("div", { class: "card", style: "max-width:460px" }, (() => {
      const c = h("input", { type: "checkbox", checked: getPref("noteInline", true) });
      c.addEventListener("change", () => { setPref("noteInline", c.checked); toast(c.checked ? "켰습니다" : "껐습니다"); });
      return h("label", { class: "chk" }, c, " 시간을 넣으면 바로 '한 일 한 줄' 입력 칸 띄우기");
    })(), h("div", { class: "muted small", style: "margin-top:6px" }, "끄면 ✎를 눌러서만 한 일을 씁니다. 시간은 있는데 한 일이 없는 칸은 ✎가 주황으로 보입니다."))] : []),
    ...(M.shareUnc && !M.user.must_change ? [h("h2", {}, "폴더 바로 열기"), h("div", { class: "card", style: "max-width:560px" },
      h("div", { class: "small" }, "이슈 번호 옆 📁 를 누르면 탐색기에서 그 이슈 폴더가 바로 열리게 합니다. ", h("b", {}, "PC마다 한 번"), " 설치합니다 (관리자 권한 필요 없음)."),
      h("ol", { class: "small", style: "margin:8px 0 8px 18px;padding:0;line-height:1.7" },
        h("li", {}, "[설치 파일 받기] → 받은 zip 을 오른쪽 클릭 → ", h("b", {}, "모두 압축 풀기")),
        h("li", {}, h("b", {}, "install.cmd"), " 더블클릭 ('Windows의 PC 보호' 창이 뜨면 [추가 정보] → [실행])"),
        h("li", {}, "아래 '이 PC에 설치했습니다' 체크"),
        h("li", {}, "이슈 번호 옆 📁 클릭 → 처음 한 번 '열까요?' 창에서 ", h("b", {}, "항상 허용"), " 체크 후 [열기]")),
      h("div", { class: "row", style: "gap:10px;align-items:center;flex-wrap:wrap" },
        h("button", { class: "btn", onclick: async () => {
          const r = await fetch("/api/folder-tool", { headers: { "x-req": "1" } }); if (!r.ok) return toast((await r.json().catch(() => ({}))).error || "받을 수 없습니다", true);
          const a = h("a", { href: URL.createObjectURL(await r.blob()), download: "workfolder-setup.zip" }); document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
        } }, "설치 파일 받기"),
        (() => { const c = h("input", { type: "checkbox", checked: folderDirect() }); c.addEventListener("change", () => { folderDirect(c.checked); toast(c.checked ? "📁 를 누르면 폴더를 바로 엽니다 (이 PC)" : "📁 를 누르면 경로를 복사합니다"); });
          return h("label", { class: "chk" }, c, " 이 PC에 설치했습니다"); })()),
      h("div", { class: "muted small", style: "margin-top:6px" }, "체크는 이 PC · 이 브라우저에만 적용됩니다. 설치하지 않은 PC에서는 지금처럼 경로가 복사됩니다. 지우려면 압축을 푼 폴더의 uninstall.cmd."))] : []),
    h("h2", {}, "비밀번호 바꾸기"),
    M.user.must_change ? h("div", { class: "help" }, "처음 로그인입니다. 받은 비밀번호를 새 비밀번호(6자 이상)로 바꾼 뒤 사용합니다.") : "",
    h("div", { class: "card", style: "max-width:460px" }, h("div", { class: "form" }, ...field("지금 비밀번호", o), ...field("새 비밀번호", n1), ...field("새 비밀번호 확인", n2)),
      h("div", { class: "row", style: "margin-top:14px" }, h("button", { class: "btn pri", onclick: async () => {
        if (n1.value !== n2.value) return toast("새 비밀번호 두 칸이 다릅니다", true);
        try { await api("POST", "/api/password", { old: o.value, new: n1.value }); toast("바꿨습니다"); M.user.must_change = 0; location.hash = M.perms.sheet ? "#/me" : "#/dash"; } catch (e) { toast(e.message, true); }
      } }, "바꾸기"))));
}

// ── 요약 기간 (주간 · 월간 · 연간 · 직접) + 기준일 ──
const PER = { mode: "week", base: null, from: "", to: "" };
function perQs() { return `mode=${PER.mode}&base=${PER.base || M.today}${PER.mode === "custom" ? `&from=${PER.from}&to=${PER.to}` : ""}`; }
function periodBar(onChange) {
  const seg = h("div", { class: "seg" }, [["week", "주간"], ["month", "월간"], ["year", "연간"], ["custom", "직접"]].map(([k, t]) =>
    h("button", { class: PER.mode === k ? "on" : "", onclick: () => { PER.mode = k; if (k === "custom" && !PER.from) { PER.from = monday(PER.base || M.today); PER.to = PER.base || M.today; } onChange(); } }, t)));
  const box = h("div", { class: "row per" }, seg);
  if (PER.mode === "custom") {
    const f = dateInput(PER.from), t = dateInput(PER.to);
    const go = () => { if (/^\d{4}-\d{2}-\d{2}$/.test(f.value) && /^\d{4}-\d{2}-\d{2}$/.test(t.value)) { PER.from = f.value; PER.to = t.value; onChange(); } };
    f.addEventListener("change", go); t.addEventListener("change", go);
    box.append(f, h("span", { class: "muted" }, "~"), t);
  } else {
    const b = dateInput(PER.base || M.today);
    b.addEventListener("change", () => { if (/^\d{4}-\d{2}-\d{2}$/.test(b.value)) { PER.base = b.value; onChange(); } });
    // 0.6.0: 이전 / 다음 (주 · 월 · 연)
    const unit = { week: "주", month: "달", year: "해" }[PER.mode];
    const shift = n => {
      const cur = PER.base || M.today;
      if (PER.mode === "week") PER.base = addDays(monday(cur), 7 * n);
      else { const d = new Date(cur + "T00:00:00Z"); d.setUTCDate(1); if (PER.mode === "month") d.setUTCMonth(d.getUTCMonth() + n); else { d.setUTCMonth(0); d.setUTCFullYear(d.getUTCFullYear() + n); } PER.base = d.toISOString().slice(0, 10); }
      onChange();
    };
    box.append(h("button", { class: "btn sm per-prev", onclick: () => shift(-1) }, `◀ 이전 ${unit}`), h("button", { class: "btn sm per-next", onclick: () => shift(1) }, `다음 ${unit} ▶`),
      h("span", { class: "muted small" }, "기준일"), b, (PER.base && PER.base !== M.today) ? h("button", { class: "btn sm", onclick: () => { PER.base = null; onChange(); } }, "오늘로") : "");
  }
  return box;
}
function statCards(s) {
  const rc = s.rateCls === "과부하" ? "over" : s.rateCls === "적정" ? "fit" : s.rateCls === "여유" ? "spare" : "";
  const bar = v => h("div", { class: "bar" + (v > 1.2 ? " over" : "") }, h("i", { style: `width:${Math.min(100, Math.round((v || 0) * 100 / 1.5))}%` }));
  return h("div", { class: "cards stat6" },
    h("div", { class: "card stat" }, h("div", { class: "k" }, "근무 시간율"), h("div", { class: "v" }, fmtPct(s.rate)), bar(s.rate), h("div", { class: "s" }, `투입 ${fmtH(s.input)}h ÷ 기준 ${fmtH(s.base)}h`)),
    h("div", { class: "card stat" }, h("div", { class: "k" }, "업무 로드 (등급 반영)"), h("div", { class: "v" }, fmtPct(s.load)), bar(s.load)),
    h("div", { class: "card stat" }, h("div", { class: "k" }, "판정"), h("div", { class: "v jd" }, badge(rc, s.rateCls), " ", s.judge), h("div", { class: "s" }, s.action || "")),
    h("div", { class: "card stat" }, h("div", { class: "k" }, "미입력"), h("div", { class: "v" }, s.missing + "일"), h("div", { class: "s" }, `${s.from} ~ ${s.to} · 근무일 ${s.workdays}일`)),
    h("div", { class: "card stat" }, h("div", { class: "k" }, "내 이슈"), h("div", { class: "v" }, s.issuesOpen + "건"), h("div", { class: "s" }, `지연 ${s.issuesLate} · 임박 ${s.issuesSoon} · 완료 ${s.issuesDone}`)),
    h("div", { class: "card stat" }, h("div", { class: "k" }, "통상 업무"), h("div", { class: "v" }, s.tasksOpen + "건"), h("div", { class: "s" }, `지연 ${s.tasksLate}`)));
}

// ── 내 업무 (사람별 보기에서도 씀) ──
let weekFrom = null;
async function pageMe(uid, readonly) {
  const root = h("div");
  app().replaceChildren(root);
  const u = M.users.find(x => x.id === uid);
  const statBox = h("div"), weekBox = h("div"), taskBox = h("div");
  let statT = 0; weekBox.addEventListener("hours-saved", () => { clearTimeout(statT); statT = setTimeout(() => loadStats().catch(() => {}), 600); });
  const refresh = async () => { await Promise.all([loadStats(), renderWeek(weekBox, uid, readonly, refresh), renderTasks(taskBox, uid, readonly, refresh)]); };
  if (!readonly && uid === M.user.id) dotSeen("me");
  const head = h("div", { class: "row page-hd" }, h("h1", {}, readonly ? `${u.name}` : "내 업무", h("span", { class: "sub" }, `${u.part} · ${roleKo[u.role]}` + (readonly && !M.perms.admin ? " · 읽기 전용 (일을 준 사람)" : ""))), h("div", { class: "spacer" }));
  const loadStats = async () => {
    const s = await api("GET", `/api/stats?user=${uid}&${perQs()}`);
    statBox.replaceChildren(h("div", { class: "row", style: "margin-bottom:8px" }, h("b", {}, "요약 기간"), periodBar(loadStats)), statCards(s));
  };
  root.append(head, statBox, h("h2", {}, "시간 입력", h("span", { class: "sub" }, readonly ? "보기 전용" : "칸에 시간을 넣으면 바로 저장 · 0.5시간 단위 · ✎ = 그날 한 일 · 방향키 · Enter로 칸 이동")), weekBox,
    h("h2", {}, "업무 목록", h("span", { class: "sub" }, "행을 누르면 내용 보기 · 고치기 · ⠿를 잡고 끌면 순서 바꾸기")), taskBox);
  weekFrom = weekFrom || monday(M.today);
  await refresh();
}

async function renderWeek(box, uid, readonly, refreshAll) {
  const mon = getPref("wkMode", "week") === "month";   // 0.6.0: 월간 보기 (한 달 치 · 입력도 됨)
  const w = await api("GET", `/api/week?user=${uid}&from=${weekFrom}${mon ? "&mode=month" : ""}`);
  const again = () => renderWeek(box, uid, readonly, refreshAll);
  const nDays = w.days.length;
  const moveMonth = n => { const d = new Date(w.from + "T00:00:00Z"); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n); weekFrom = d.toISOString().slice(0, 10); again(); };
  const nav = h("div", { class: "row", style: "margin-bottom:8px" },
    h("div", { class: "seg wk-mode" }, [["week", "주간"], ["month", "월간"]].map(([k, t]) => h("button", { class: (mon ? "month" : "week") === k ? "on" : "", onclick: () => { setPref("wkMode", k); weekFrom = k === "week" ? monday(w.from <= M.today && M.today <= w.to ? M.today : w.from) : w.from; again(); } }, t))),
    h("button", { class: "btn sm", onclick: () => { if (mon) moveMonth(-1); else { weekFrom = addDays(weekFrom, -7); again(); } } }, mon ? "◀ 이전 달" : "◀ 이전 주"),
    h("b", { class: "wk-range" }, mon ? `${w.from.slice(0, 4)}년 ${Number(w.from.slice(5, 7))}월` : `${dd(w.from)} ~ ${dd(w.to)}`),
    h("button", { class: "btn sm", onclick: () => { if (mon) moveMonth(1); else { weekFrom = addDays(weekFrom, 7); again(); } } }, mon ? "다음 달 ▶" : "다음 주 ▶"),
    h("button", { class: "btn sm", onclick: () => { weekFrom = mon ? M.today : monday(M.today); again(); } }, mon ? "이번 달" : "이번 주"),
    h("button", { class: "btn sm wk-log", title: `이 ${mon ? "달" : "주"}에 업무 · 이슈마다 넣은 시간과 한 일을 한 창에 모아 봅니다`, onclick: () => periodLog(uid, w.from, mon) }, mon ? "📝 월간 한 일 보기" : "📝 주간 한 일 보기"),
    h("div", { class: "spacer" }),
    readonly ? "" : h("button", { class: "btn", onclick: () => requestModal() }, "✉ 요청하기"),
    !readonly && (M.user.role === "pl" || M.user.role === "master") && uid === M.user.id ? h("button", { class: "btn", title: M.user.role === "pl" ? `${M.user.part} 이슈 등록 (PL)` : "이슈 등록", onclick: () => issueForm(null, refreshAll) }, "+ 이슈 등록") : "",
    readonly ? "" : h("button", { class: "btn pri", onclick: () => taskModal(null, false, refreshAll) }, "+ 업무 추가"));
  const thead = h("thead", {}, h("tr", {}, h("th", { class: "name" }, "업무 · 이슈"), w.days.map(d => h("th", { class: "c day-lnk " + (d.workday ? "" : "we ") + (d.holiday ? "hol " : "") + (d.today ? "today" : ""), title: (d.holiday ? d.holiday + " · " : "") + "눌러서 그날 한 일 보기", onclick: e => { if (!e.target.closest(".col-grip")) dayLog(w, d.date, uid); } }, mon ? [String(Number(d.date.slice(8))), h("div", { class: "small" }, WD[new Date(d.date + "T00:00:00").getDay()])] : dd(d.date), d.holiday && !mon ? h("div", { class: "small" }, d.holiday) : "")), h("th", { class: "c" }, "합계")));
  const tbody = h("tbody");
  const totals = {}; const leave = {}; const early = {};
  const sumRow = h("tr", { class: "sum" });
  thead.append(sumRow);   // 하루 합계는 맨 위 (머리글과 같이 고정)
  const recalc = () => {
    for (const d of w.days) { totals[d.date] = 0; leave[d.date] = 0; early[d.date] = 0; }
    for (const r of w.rows) for (const [d, v] of Object.entries(r.hours)) {
      if (!(d in totals)) continue;
      if (r.kind === "휴가") leave[d] += v; else if (r.kind === "조퇴") early[d] += v; else totals[d] += v;
    }
    sumRow.replaceChildren(h("td", { class: "name" }, "하루 합계"), ...w.days.map(d => {
      let cls = "", tip = "";
      const need = w.dayHours - (early[d.date] > 0 ? w.earlyHours : 0);
      if (d.leave) { cls = "lv"; tip = "휴직"; }
      else if (d.workday && d.past && !d.beforeStart) {
        if (totals[d.date] === 0 && leave[d.date] === 0) { cls = "miss"; tip = "미입력"; }
        else if (totals[d.date] + leave[d.date] < need && !d.today) { cls = "short"; tip = "부족"; }
        else if (leave[d.date] >= w.dayHours) { cls = "leave"; tip = "휴가"; }
        else cls = "okd";
      }
      if (totals[d.date] > w.dayHours) { cls = "overd"; tip = `${w.dayHours}h 초과`; }
      // 0.7.2: 합계는 일한 시간만 (휴가 · 조퇴 시간은 빼고), 숫자 아래에 연차(8h) · 반차(4h) · 휴가 n h · 조퇴
      const lv = leave[d.date], v = totals[d.date];
      const lvTag = [lv >= w.dayHours ? "연차" : lv === w.dayHours / 2 ? "반차" : lv > 0 ? `휴가 ${fmtH(lv)}h` : "", early[d.date] > 0 ? "조퇴" : ""].filter(Boolean).join(" · ");
      if (tip === "휴가") tip = "";
      const showV = v ? fmtH(v) : (lv > 0 || (d.past && d.workday && !d.leave) ? "0" : "");
      return h("td", { class: "c day-lnk " + cls, title: [lvTag, tip, "눌러서 그날 한 일 보기"].filter(Boolean).join(" · "), onclick: () => dayLog(w, d.date, uid) }, h("b", {}, showV), lvTag ? h("div", { class: "lvtag" }, lvTag) : "", tip ? h("div", { class: "small" }, tip) : "");
    }), h("td", { class: "c tot" }, h("b", {}, fmtH(Object.values(totals).reduce((a, b) => a + b, 0)))));
  };
  const allInputs = [];
  const moveFocus = (inp, dr, dc) => {
    const r = Number(inp.dataset.r), c = Number(inp.dataset.c);
    let nr = r + dr, nc = c + dc;
    while (nr >= 0 && nr < allInputs.length) {
      const row = allInputs[nr]; if (row && row[nc] && !row[nc].disabled) { row[nc].focus(); return; }
      if (dc) break; nr += dr;
    }
    if (dc) { const row = allInputs[r]; while ((nc += dc) >= 0 && nc < nDays) if (row[nc] && !row[nc].disabled) { row[nc].focus(); return; } }
  };
  const cell = (r, d, ri, ci) => {
    const dis = readonly || d.beforeStart || d.leave;
    const inp = h("input", { class: "h", inputmode: "decimal", value: r.hours[d.date] ? String(r.hours[d.date]) : "", disabled: dis, title: d.date, "data-r": ri, "data-c": ci, autocomplete: "off" });
    (allInputs[ri] = allInputs[ri] || [])[ci] = inp;
    let last = inp.value;
    // 0.8.1: 칸 값 · 합계 · ✎ 표시를 한 번에 맞춤 (칸에서 넣을 때 · 나누기 창에서 저장할 때 같이 씀)
    const setH = (n, txt) => {
      inp.value = n ? String(n) : ""; last = inp.value;
      if (n) r.hours[d.date] = n; else delete r.hours[d.date];
      if (txt !== undefined) { r.texts ||= {}; if (txt) r.texts[d.date] = txt; else delete r.texts[d.date]; }
      recalc(); rowTot(); box.dispatchEvent(new Event("hours-saved")); markNote();
    };
    inp.addEventListener("focus", () => inp.select());
    inp.addEventListener("keydown", e => {
      const atStart = inp.selectionStart === 0 && inp.selectionEnd === 0, atEnd = inp.selectionStart === inp.value.length, all = inp.selectionStart === 0 && inp.selectionEnd === inp.value.length;
      if (e.key === "ArrowDown" || e.key === "Enter") { e.preventDefault(); moveFocus(inp, 1, 0); }
      else if (e.key === "ArrowUp") { e.preventDefault(); moveFocus(inp, -1, 0); }
      else if (e.key === "ArrowRight" && (atEnd || all)) { e.preventDefault(); moveFocus(inp, 0, 1); }
      else if (e.key === "ArrowLeft" && (atStart || all)) { e.preventDefault(); moveFocus(inp, 0, -1); }
      else if (e.key === "Escape") { inp.value = last; inp.blur(); }
    });
    inp.addEventListener("change", async () => {
      const v = inp.value.trim();
      const n = v === "" ? 0 : Number(v);
      if (v !== "" && (!isFinite(n) || n < 0 || n > 24 || Math.abs(n / w.unit - Math.round(n / w.unit)) > 1e-9)) {
        inp.classList.add("bad"); toast(`시간은 0 ~ 24 사이, ${w.unit}시간 단위로 넣습니다 (30분 = 0.5)`, true); inp.value = last; setTimeout(() => inp.classList.remove("bad"), 1500); return;
      }
      try {
        const res = await api("PUT", "/api/hours", { type: r.type, id: r.id, date: d.date, hours: n });
        const old = r.split ? r.splits?.[d.date] : null;
        if (old && old.reduce((a, x) => a + x.hours, 0) !== n) delete r.splits[d.date];   // 0.8.1: 서버가 나누기를 풀고 한 일은 [모델] 표시로 남김
        setH(n, r.type === "task" && res && "text" in res ? res.text : undefined);
        inp.classList.remove("saved"); void inp.offsetWidth; inp.classList.add("saved");
        // 0.7.5: 시간을 넣고 칸을 나가면 바로 "한 일 한 줄" (이미 적었거나 0이면 안 띄움 · 내 정보에서 끌 수 있음)
        if (r.split) {   // 0.8.0: 다중 모델 · 외근 — 모델별 시간 · 한 일 나누기 (외근은 늘 · 다중 모델은 '한 일 한 줄' 설정을 따름)
          // 0.8.1: 화면 가운데 창으로 (시간도 그 창에서 고칠 수 있음 · 예전 나누기의 모델 · 한 일은 이어받음)
          if (n && (r.fixedKey === "5" || getPref("noteInline", true))) splitModal(r, d.date, n, w.unit, { seed: old, setH, back: inp });
        }
        else if (n && nb && !r.texts?.[d.date] && getPref("noteInline", true)) noteInline(inp, r, d.date, n, txt => { (r.texts = r.texts || {})[d.date] = txt; markNote(); });
      } catch (e) { toast(e.message, true); inp.value = last; }
    });
    let rowTot = () => {};
    const wrap = h("div", { class: "cell" }, inp);
    let nb = null;
    // 0.7.5: 시간은 넣었는데 한 일이 비어 있으면 ✎ 주황
    const markNote = () => { if (!nb) return; const has = !!r.texts?.[d.date]; nb.classList.toggle("has", has); nb.classList.toggle("miss", !has && !!r.hours[d.date]); nb.title = has ? r.texts[d.date] : r.hours[d.date] ? "한 일을 아직 안 적었습니다 · 눌러서 쓰기" : "그날 한 일 쓰기"; nb.disabled = dis && !has; };
    if (r.type === "issue" || (r.kind !== "휴가" && r.kind !== "조퇴")) {
      nb = h("button", { class: "note-btn", tabindex: -1 }, "✎");
      nb.addEventListener("click", () => (r.split && !(readonly || dis)) ? splitModal(r, d.date, r.hours[d.date] || 0, w.unit, { setH, back: inp }) : logModal(r, d.date, readonly || dis, again));   // 0.8.1: ✎ 도 시간 · 모델별 나누기 창
      wrap.append(nb); markNote();
    }
    return { td: h("td", { class: "c " + (d.workday ? "" : "we ") + (d.today ? "today" : "") }, wrap), setTot: f => (rowTot = f) };
  };
  let ri = 0;
  const addRow = (r, target, drag) => {
    const tot = h("td", { class: "c tot" });
    const upd = () => (tot.textContent = fmtH(Object.values(r.hours).reduce((a, b) => a + b, 0)));
    const my = ri++;
    const tds = w.days.map((d, ci) => { const c = cell(r, d, my, ci); c.setTot(upd); return c.td; });
    upd();
    const dotEl = r.flag && !readonly ? rdot(r.type, r.id) : "";
    const open = () => { if (dotEl) dotClear(r.type, r.id); return r.type === "issue" ? issueModal({ id: r.id }, again) : taskModal({ id: r.id }, readonly, refreshAll); };
    const name = h("td", { class: "name" },
      drag && !readonly ? dragHandle() : "",
      h("span", { class: "t lnk" + (r.issueId ? " sub" : ""), role: "button", title: (r.duty ? `할 일 (PL): ${r.duty}\n` : "") + (r.issueId ? `${r.issueNo} ${r.issueTitle} 의 하위 업무\n` : "") + "눌러서 내용 보기", onclick: open }, dotEl, r.type === "issue" ? [h("b", {}, r.no + " "), r.title] : r.issueId ? [h("span", { class: "sub-mk" }, "└ "), r.title] : r.title),
      h("span", { class: "m" }, r.type === "issue" ? [badge(r.released ? "warn" : r.plManage ? "pl" : "role", r.role), " ", r.model || "공통"] : [r.kind, r.models?.length > 1 ? h("span", { title: r.models.join(" · ") }, ` · ${r.models[0]} 외 ${r.models.length - 1}`) : r.model ? " · " + r.model : r.fixed ? (r.fixedKey === "5" ? " · 기본 행 · 모델별 나누기" : " · 기본 행") : " · 공통"],
        r.issueId ? [" ", h("span", { class: "ino-tag", title: r.issueTitle }, r.issueNo)] : "", r.assigned ? [" ", badge("pl", "PL 지정")] : "", r.hidden ? [" ", badge("warn", "삭제됨")] : "", r.done ? [" ", badge("done", "완료")] : ""));
    target.append(h("tr", { "data-id": r.id }, name, tds, tot));
  };
  // 0.8.4: 이슈 하위 업무는 이슈 묶음 안, 그 이슈 줄 바로 아래 (이슈 줄이 없으면 이슈 번호 순서 자리)
  const subsAll = w.rows.filter(r => r.type === "task" && r.issueId);
  const issOnly = w.rows.filter(r => r.type === "issue");
  const withSubs = list => { const out = [], used = new Set(); for (const r of list) { if (r.type !== "issue") continue; out.push(r); for (const x of list) if (x.type === "task" && x.issueId === r.id) { out.push(x); used.add(x); } }
    const rest2 = list.filter(x => x.type === "task" && !used.has(x)).sort((a, b) => String(a.issueNo).localeCompare(String(b.issueNo)));
    for (const x of rest2) { const at = out.findIndex(y => String(y.type === "issue" ? y.no : y.issueNo) > String(x.issueNo)); at < 0 ? out.push(x) : out.splice(at, 0, x); }
    return out; };
  const iss = [...issOnly, ...subsAll], fixed = w.rows.filter(r => r.type === "task" && r.fixed), rest = w.rows.filter(r => r.type === "task" && !r.fixed && !r.issueId);
  const grp = (label, key, list, opts = {}) => {
    if (!list.length && !opts.always) return;
    const open = getPref("wk:" + key, !opts.closed);
    const tr = h("tr", { class: "grp" + (open ? " open" : "") }, h("td", { colspan: nDays + 2 }, h("span", { class: "car" }, "▸"), ` ${label} (${list.length})`));
    const body = h("tbody", { class: "gbody" }); body.hidden = !open;
    tr.addEventListener("click", () => { body.hidden = !body.hidden; tr.classList.toggle("open", !body.hidden); setPref("wk:" + key, !body.hidden); });
    const head = h("tbody", {}, tr);
    tables.push(head, body);
    list.forEach(r => addRow(r, body, opts.drag));
    if (opts.drag && !readonly) sortable(body, "tr[data-id]", async ids => { const all = [...ids, ...w.rows.filter(x => x.type === "task" && !x.fixed && !ids.includes(x.id)).map(x => x.id)]; await saveOrder(all); });
  };
  const tables = [];
  grp("이슈", "iss", withSubs(iss.filter(r => !r.done)));
  grp("업무", "task", rest.filter(r => !r.done), { always: true, drag: true });
  grp("기본 행 (회의 · 교육 · 휴가 · 조퇴)", "fix", fixed, { always: true });
  const byDone = (a, b) => String(b.doneAt || "").localeCompare(String(a.doneAt || "")) || (b.id - a.id);   // 0.7.1: 최신 완료가 위로
  grp(`완료 · 삭제한 것 (이번 ${mon ? "달" : "주"} 기록 있음)`, "done", [...iss.filter(r => r.done), ...rest.filter(r => r.done)].sort(byDone), { closed: true });
  recalc();
  const table = h("table", { class: mon ? "mon" : "" }, thead, ...tables);
  resizable(table, mon ? "month" : "week");
  box.replaceChildren(nav, h("div", { class: "week" + (mon ? " month" : "") }, table),
    h("div", { class: "legend" }, h("span", {}, h("i", { style: "background:var(--warn)" }), "미입력 · 부족"), h("span", {}, h("i", { style: "background:var(--bad)" }), `${w.dayHours}h 초과`),
      h("span", {}, h("i", { style: "background:var(--ok)" }), "휴가"), h("span", {}, h("i", { style: "background:var(--violet)" }), "휴직"), h("span", {}, h("b", { class: "note-btn has" }, "✎"), " = 그날 한 일 있음"),
      h("span", {}, `조퇴 행에는 ${w.earlyHours}을 넣으면 그날 기준 시간이 ${w.dayHours - w.earlyHours}h가 됩니다`)));
}

// 0.7.5: 시간 칸 아래 "한 일 한 줄" — Enter 저장 · Esc 건너뛰기 (둘 다 원래 가려던 칸으로) · 칸 밖을 누르면 적은 것이 있을 때만 저장
// 0.8.0: 모델별 나누기 — 다중 모델 업무는 그 업무의 모델들, 외근은 모델을 골라 추가. 합계 = 칸 시간이어야 저장
// 0.8.1: 나누기는 화면 가운데 창 (splitModal). 창은 늘 하나 · 창에서 시간도 고침 · 저장이 안 되면 창에 그대로 남고 알림은 한 번
//   · 칸 시간이 바뀌어 나누기가 풀려도 예전 모델 · 한 일을 이어받음 · 한 일만 적어 둔 날은 그 글을 첫 줄로 가져옴 (지우는 건 사람이 직접)
function evenSplit(total, n, unit) {
  const k = Math.round(total / unit), base = Math.floor(k / n), rest = k - base * n;
  return Array.from({ length: n }, (_, i) => (base + (i < rest ? 1 : 0)) * unit);
}
// "[G10 2h] 글 / [공통] 글" → [{name, text}] (모양이 아니면 null)
function parseSplitNote(t) {
  const parts = String(t || "").split(" / ");
  const out = parts.map(p => { const m = p.match(/^\[([^\[\]]{1,40}?)(?: [0-9.]+h)?\] ?([\s\S]*)$/); return m ? { name: m[1], text: m[2].trim() } : null; });
  return out.length && out.every(Boolean) ? out : null;
}
let SPLIT_CLOSE = null, NOTE_FIN = null;
function splitModal(r, date, hours, unit, o = {}) {
  NOTE_FIN?.(); SPLIT_CLOSE?.();
  const next = document.activeElement !== o.back && document.activeElement?.matches?.(".week input.h") ? document.activeElement : null;
  const out = r.fixedKey === "5";
  const opts = [["", "모델 고르기"], ["0", "공통 (모델 없음)"], ...modelsFor("").map(m => [m.id, `${m.name} (${m.part})`])];
  const idOf = name => name === "공통" ? 0 : (M.models.find(m => m.name === name)?.id ?? "");
  const nameOf = id => id === 0 || id === "0" ? "공통" : modelName(Number(id)) || "";
  // 처음 줄: 지금 나누기 → 방금 풀린 나누기 → 한 일 글 (모양이 [모델] 글 이면 모델별로)
  const cur = r.splits?.[date]?.length ? r.splits[date] : o.seed?.length ? o.seed : null;
  const note = r.texts?.[date] || "";
  const src = cur ? cur.map(x => ({ m: x.model_id, h: x.hours, t: x.text || "" })) : (parseSplitNote(note) || []).map(p => ({ m: idOf(p.name), h: 0, t: p.text }));
  let seed;
  if (out) seed = src.length ? src : [{ m: 0, h: 0, t: note }];
  else {
    seed = r.modelIds.map(m => ({ m, h: 0, t: "" }));
    const extra = [];
    for (const x of src) { const k = seed.find(y => y.m === x.m); if (k) { k.h = x.h; k.t = x.t; } else if (x.t) extra.push(x.t); }
    if (!cur && !src.length && note) extra.push(note);
    if (extra.length && seed[0]) seed[0].t = [seed[0].t, ...extra].filter(Boolean).join(" / ");
  }
  const hrsIn = h("input", { class: "inp spl-tot", inputmode: "decimal", value: hours ? String(hours) : "" });
  const list = h("div", { class: "spl-rows" });
  const sumEl = h("span", {});
  const rows = [];
  let touched = false;   // 사람이 모델별 시간을 고쳤는지 (안 고쳤으면 총 시간이 바뀔 때 다시 똑같이 나눔)
  const total = () => { const v = hrsIn.value.trim(); return v === "" ? 0 : Number(v); };
  const reEven = () => { const t = total(); if (!(t > 0) || !rows.length) return; evenSplit(t, rows.length, unit).forEach((v, i) => (rows[i].hh.value = v ? String(v) : "")); };
  const upd = () => { const s = rows.reduce((a, x) => a + (Number(x.hh.value) || 0), 0), t = total(); sumEl.textContent = `합계 ${fmtH(s)}h / 투입 ${fmtH(t)}h`; sumEl.className = Math.abs(s - t) < 1e-9 ? "ok" : "bad"; return s; };
  const addRow = (x, focus) => {
    const mEl = out ? searchSel(opts, x.m === "" || x.m == null ? "" : String(x.m)) : h("span", { class: "spl-m" }, nameOf(x.m) || "?");
    const hh = h("input", { class: "inp spl-h", inputmode: "decimal", value: x.h ? String(x.h) : "" });
    const tt = h("input", { class: "inp spl-t", maxlength: 500, value: x.t || "", placeholder: "한 일 (선택)" });
    const ro = { mEl, hh, tt, m: x.m };
    const del = out ? h("button", { type: "button", class: "btn sm", title: "이 줄 지우기", onclick: () => { if (rows.length < 2) return toast("한 줄은 남아야 합니다", true); rows.splice(rows.indexOf(ro), 1); row.remove(); if (!touched) reEven(); upd(); } }, "✕") : h("span");
    const row = h("div", { class: "spl-row" }, mEl, hh, tt, del);
    hh.addEventListener("input", () => { touched = true; upd(); });
    rows.push(ro); list.append(row);
    if (focus) setTimeout(() => (mEl.querySelector?.("input") || hh).focus(), 0);
  };
  seed.forEach(x => addRow(x));
  if (hours > 0 && Math.abs(seed.reduce((a, x) => a + (x.h || 0), 0) - hours) < 1e-9) touched = true; else reEven();
  upd();
  hrsIn.addEventListener("input", () => { if (!touched) reEven(); upd(); });
  const addBtn = out ? h("button", { type: "button", class: "link2", onclick: () => { const s = upd(); addRow({ m: "", h: Math.max(0, total() - s), t: "" }, true); upd(); } }, "+ 모델 추가") : "";
  const body = h("div", { class: "spl-box" },
    h("div", { class: "row spl-top" }, h("label", {}, "투입 시간(h)"), hrsIn, h("span", { class: "muted small" }, out ? "모델을 고르고 모델별 시간 · 한 일을 적습니다" : `모델별 시간 · 한 일 (기본: 똑같이 나눔 · ${(r.models || []).join(" · ")})`)),
    h("div", { class: "spl-row spl-lh" }, h("span", {}, "모델"), h("span", {}, "시간"), h("span", {}, "한 일"), h("span")), list,
    h("div", { class: "spl-ft" }, addBtn, sumEl, h("span", { class: "muted small" }, "Enter = 저장 · Esc = 닫기")));
  let busy = false;
  const save = async () => {
    if (busy) return false;
    const H = total();
    if (!isFinite(H) || H < 0 || H > 24 || Math.abs(H / unit - Math.round(H / unit)) > 1e-9) { toast(`시간은 0 ~ 24 사이, ${unit}시간 단위로 넣습니다`, true); hrsIn.focus(); return false; }
    const sp = [];
    for (const ro of rows) {
      const hv = ro.hh.value.trim(), hn = hv === "" ? 0 : Number(hv), txt = ro.tt.value.trim();
      if (!isFinite(hn) || hn < 0 || Math.abs(hn / unit - Math.round(hn / unit)) > 1e-9) { toast(`모델별 시간도 ${unit}시간 단위로 넣습니다`, true); ro.hh.focus(); return false; }
      const mv = out ? ro.mEl.value : String(ro.m);
      if (hn > 0 && mv === "") { toast("모델을 골라 주세요 (모델이 없으면 '공통')", true); ro.mEl.querySelector?.("input")?.focus(); return false; }
      if (!hn && txt && H > 0) { toast("시간이 비어 있는 줄에 한 일이 있습니다. 시간을 넣거나 한 일을 다른 줄로 옮겨 주세요", true); ro.hh.focus(); return false; }
      if (hn > 0) sp.push({ model_id: Number(mv) || 0, hours: hn, text: txt });
    }
    const s = sp.reduce((a, x) => a + x.hours, 0);
    if (H > 0 && Math.abs(s - H) > 1e-9) { toast(`모델별 시간 합계(${fmtH(s)}h)를 투입 시간(${fmtH(H)}h)과 맞춰 주세요`, true); return false; }
    if (new Set(sp.map(x => x.model_id)).size !== sp.length) { toast("같은 모델이 두 줄 있습니다. 한 줄로 합쳐 주세요", true); return false; }
    const text = sp.filter(x => x.text).map(x => `[${nameOf(x.model_id)} ${fmtH(x.hours)}h] ${x.text}`).join(" / ");
    busy = true;
    try {
      const res = H > 0 ? await api("PUT", "/api/hours", { type: "task", id: r.id, date, hours: H, splits: sp, text })
        : await api("PUT", "/api/hours", { type: "task", id: r.id, date, hours: 0 });
      r.splits ||= {};
      if (H > 0) r.splits[date] = sp.map(x => ({ ...x, model: nameOf(x.model_id) })); else delete r.splits[date];
      o.setH?.(H, res?.text ?? text);
      toast(H > 0 ? "모델별로 나눠 저장했습니다" : "시간을 지웠습니다");
    } catch (e) { toast(e.message, true); return false; }
    finally { busy = false; }
  };
  const close = modal(`${r.title} · ${dd(date)}`, body, [{ text: "저장", cls: "pri", fn: save }],
    { key: "split", cls: "split-pop", bgEsc: true, grow: list, onClose: () => { if (SPLIT_CLOSE === close) SPLIT_CLOSE = null; setTimeout(() => (next || o.back)?.focus?.(), 0); } });
  SPLIT_CLOSE = close;
  body.addEventListener("keydown", async e => {
    if (e.key !== "Enter" || e.isComposing || e.target.closest?.(".ssel-list")) return;
    if (e.target.matches?.(".ssel-in")) return;   // 모델 고르기 칸의 Enter 는 고르기만 (저장 아님)
    if (e.target.tagName === "BUTTON") return;
    e.preventDefault(); if ((await save()) !== false) close();
  });
  // 처음 커서: 외근을 새로 적을 때만 모델 고르기, 나머지는 첫 줄 시간 (Esc 한 번에 닫히도록 목록을 바로 펼치지 않음)
  setTimeout(() => { const f = rows[0]; ((f && (out && !cur && !src.length ? f.mEl.querySelector?.("input") : f.hh)) || hrsIn).focus(); }, 30);
}
function noteInline(inp, r, date, hours, done) {
  NOTE_FIN?.(); document.querySelectorAll(".note-inl").forEach(e => e.remove());   // 0.8.1: 앞 칸에 적던 한 줄은 저장하고 닫음
  const next = document.activeElement !== inp && document.activeElement?.matches?.(".week input.h") ? document.activeElement : null;
  const rc = inp.getBoundingClientRect();
  const ti = h("input", { class: "inp", maxlength: 500, placeholder: `${r.type === "issue" ? r.no + " " : ""}${r.title} — 오늘 한 일 한 줄`, autocomplete: "off" });
  const box = h("div", { class: "note-inl" }, ti, h("div", { class: "muted small" }, "Enter = 저장 · Esc = 건너뛰기 · 길게 쓰려면 ✎"));
  box.style.left = Math.max(8, Math.min(innerWidth - 340, rc.left + scrollX - 20)) + "px"; box.style.top = (rc.bottom + scrollY + 4) + "px";
  document.body.append(box);
  let fin = false;
  const end = async save => {
    if (fin) return; fin = true; if (!quiet) NOTE_FIN = null;
    const t = ti.value.trim();
    if (save && t) { try { await api("PUT", "/api/hours", { type: r.type, id: r.id, date, hours, text: t }); done(t); toast("한 일을 저장했습니다"); } catch (e) { toast(e.message, true); } }
    box.remove(); if (!quiet) (next || inp).focus();
  };
  let quiet = false;
  NOTE_FIN = () => { NOTE_FIN = null; quiet = true; end(true); };
  ti.addEventListener("keydown", e => { if (e.isComposing) return; if (e.key === "Enter") { e.preventDefault(); end(true); } else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); end(false); } });
  ti.addEventListener("blur", () => setTimeout(() => { if (!fin && document.activeElement !== ti) end(true); }, 150));
  ti.focus();
}
// 0.7.5: 날짜를 누르면 그날 한 일 (이슈 → 업무 → 기본 행) · ◀ ▶ · ← → 로 앞뒤 날짜 (불러온 기간 안)
const logRows = w => [...w.rows.filter(r => r.type === "issue"), ...w.rows.filter(r => r.type === "task" && !r.fixed), ...w.rows.filter(r => r.type === "task" && r.fixed)];
const rowLabel = r => r.type === "issue" ? [h("b", {}, r.no + " "), r.title] : r.issueId ? [h("b", {}, r.issueNo + " "), "└ ", r.title] : r.title;
const kindLabel = r => r.type === "issue" ? "이슈" : r.issueId ? "하위" : r.fixed ? "기본" : "업무";
const noteCell = (r, d) => r.texts?.[d] ? h("div", { class: "pre" }, r.texts[d]) : h("div", { class: "none", title: "한 일을 적지 않아 업무 제목을 보여 줍니다" }, r.title);
const whoName = uid => (M.users.find(u => u.id === uid)?.name || "").trim();
// 0.8.0 주간 한 일 양식 (요약 · 이슈 / 업무 / 기본 행 구역 · 시간 많은 순 · 비중 막대 · 모델 칩 · 한 일)
// 0.8.2.1: 그날 한 일(날짜를 누르면 뜨는 창)도 같은 양식 — oneDay 이면 날짜 · 시간 없이 한 일만
function wlView(rows, ds, tot, showSum, oneDay) {
  const sumOf = r => ds.reduce((b, d) => b + (r.hours[d] || 0), 0);
  const secs = [["issue", "이슈", rows.filter(r => r.type === "issue" || r.issueId)], ["task", "업무", rows.filter(r => r.type === "task" && !r.fixed && !r.issueId)], ["base", "기본 행", rows.filter(r => r.type === "task" && r.fixed)]]
    .map(([k, t, l]) => [k, t, l.sort((a, b) => sumOf(b) - sumOf(a))]).filter(x => x[2].length);
  const secTot = l => l.filter(r => r.kind !== "휴가" && r.kind !== "조퇴").reduce((a, r) => a + sumOf(r), 0);
  const iss = rows.filter(r => r.type === "issue" || r.issueId), tks = rows.filter(r => r.type === "task" && !r.fixed && !r.issueId);
  const item = (r, sec) => {
    const s = sumOf(r), pct = tot > 0 && r.kind !== "휴가" && r.kind !== "조퇴" ? Math.min(100, s / tot * 100) : 0;
    const ms = r.type === "task" ? (r.models?.length > 1 ? r.models : r.model ? [r.model] : []) : (r.model ? [r.model] : []);
    const lines = oneDay
      ? [h("div", { class: "wl-ln one" }, r.texts?.[ds[0]] ? h("span", { class: "pre" }, r.texts[ds[0]]) : h("span", { class: "none" }, "한 일을 적지 않았습니다"))]
      : ds.filter(d => r.hours[d] || r.texts?.[d]).map(d => h("div", { class: "wl-ln" }, h("span", { class: "d" }, dd(d)), h("b", {}, r.hours[d] ? fmtH(r.hours[d]) + "h" : "-"),
          r.texts?.[d] ? h("span", { class: "pre" }, r.texts[d]) : h("span", { class: "none" }, "-")));
    return h("div", { class: "wl-it" },
      h("div", { class: "wl-hd" }, h("span", { class: "wl-tg " + sec }, sec === "issue" ? "이슈" : sec === "task" ? "업무" : "기본"), h("span", { class: "wl-tt" }, rowLabel(r)),
        ...ms.map(m => h("span", { class: "wl-m" }, m)), h("span", { class: "spacer" }),
        pct ? h("span", { class: "wl-bar", title: `${oneDay ? "이날" : "이 기간"}의 ${Math.round(pct)}%` }, h("i", { style: `width:${pct}%` })) : "", h("b", { class: "wl-h" }, fmtH(s) + "h")),
      ...lines);
  };
  return h("div", {},
    showSum ? h("div", { class: "wl-sum" }, h("div", {}, h("span", {}, "합계"), h("b", {}, fmtH(tot) + "h")),
      h("div", {}, h("span", {}, "이슈"), h("b", {}, `${iss.length}건 · ${fmtH(secTot(iss))}h`)), h("div", {}, h("span", {}, "업무"), h("b", {}, `${tks.length}건 · ${fmtH(secTot(tks))}h`))) : "",
    ...secs.map(([k, t, l]) => h("div", { class: "wl-sec" }, h("div", { class: "wl-st" }, h("b", {}, t), h("span", { class: "muted small" }, `${l.length}건 · ${fmtH(secTot(l))}h`)), ...l.map(r => item(r, k)))));
}
function dayLog(w, date, uid) {
  const days = w.days.map(d => d.date); let k = days.indexOf(date);
  const body = h("div", { class: "log-pop" });
  let setTitle = () => {};
  const draw = () => {
    const d = days[k];
    const rows = logRows(w).filter(r => r.hours[d] || r.texts?.[d]);
    const tot = rows.reduce((a, r) => a + (r.kind === "휴가" || r.kind === "조퇴" ? 0 : (r.hours[d] || 0)), 0);
    setTitle(`${whoName(uid)} · ${dd(d)} 한 일 · 합계 ${fmtH(tot)}h`);
    body.replaceChildren(
      h("div", { class: "muted small", style: "margin-bottom:8px" }, "시간 입력 표에서 ✎로 적은 내용을 그대로 보여 줍니다."),
      rows.length ? wlView(rows, [d], tot, true, true)
        : h("div", { class: "muted", style: "padding:14px 4px" }, "이날 넣은 시간이 없습니다."));
    prev.disabled = k <= 0; next.disabled = k >= days.length - 1;
    prev.textContent = k > 0 ? `◀ ${dd(days[k - 1])}` : "◀"; next.textContent = k < days.length - 1 ? `${dd(days[k + 1])} ▶` : "▶";
  };
  const prev = h("button", { class: "btn", onclick: () => { if (k > 0) { k--; draw(); } } }), next = h("button", { class: "btn", onclick: () => { if (k < days.length - 1) { k++; draw(); } } });
  const key = e => { if (e.target.closest?.("input,textarea") ) return; if (e.key === "ArrowLeft") prev.click(); else if (e.key === "ArrowRight") next.click(); };
  const ttl = h("span", {});
  setTitle = t => (ttl.textContent = t);
  body.append();
  const close = modal(ttl, h("div", {}, body, h("div", { class: "row", style: "margin-top:10px;gap:6px" }, prev, next, h("span", { class: "muted small" }, "← → 키로도 넘깁니다"))), [], { cls: "wide", key: "daylog", noDirty: true, onClose: () => document.removeEventListener("keydown", key) });
  document.addEventListener("keydown", key);
  draw();
}
// 0.7.5: [주간 · 월간 한 일 보기] — 업무 · 이슈마다 제목 + 합계, 그 아래 날짜 · 시간 · 한 일 · [전체] [이슈] [업무] · ◀ ▶ 로 앞뒤 주(달)
async function periodLog(uid, from, mon) {
  let cur = from, flt = "all", w = null;
  const ttl = h("span", {}), body = h("div", { class: "log-pop" });
  const seg = h("div", { class: "seg" }, [["all", "전체"], ["issue", "이슈"], ["task", "업무"]].map(([k, t]) => h("button", { "data-k": k, class: k === flt ? "on" : "", onclick: () => { flt = k; seg.querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.k === k)); draw(); } }, t)));
  const load = async () => { w = await api("GET", `/api/week?user=${uid}&from=${cur}${mon ? "&mode=month" : ""}`); draw(); };
  const shift = n => { if (mon) { const d = new Date(w.from + "T00:00:00Z"); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n); cur = d.toISOString().slice(0, 10); } else cur = addDays(w.from, 7 * n); load().catch(e => toast(e.message, true)); };
  const draw = () => {
    const ds = w.days.map(d => d.date);
    const kOf = r => r.type === "issue" || r.issueId ? "issue" : "task";   // 0.8.4: 하위 업무는 '이슈'로 거름
    const rows = logRows(w).filter(r => (flt === "all" || kOf(r) === flt) && ds.some(d => r.hours[d] || r.texts?.[d]));
    const work = logRows(w).filter(r => r.kind !== "휴가" && r.kind !== "조퇴");
    const tot = work.reduce((a, r) => a + ds.reduce((b, d) => b + (r.hours[d] || 0), 0), 0);
    ttl.textContent = `${whoName(uid)} · ${mon ? `${w.from.slice(0, 4)}년 ${Number(w.from.slice(5, 7))}월` : `${dd(w.from)} ~ ${dd(w.to)}`} 한 일 · 합계 ${fmtH(tot)}h`;
    // 0.8.0: 안 1 — 요약 줄 · 이슈 / 업무 / 기본 구역 · 시간 많은 순 · 비중 막대 · 날짜별 한 일 (0.8.2.1: 그날 한 일과 함께 wlView)
    body.replaceChildren(rows.length ? wlView(rows, ds, tot, flt === "all", false)
      : h("div", { class: "muted", style: "padding:14px 4px" }, `이 ${mon ? "달" : "주"}에 넣은 시간이 없습니다.`));
  };
  const key = e => { if (e.target.closest?.("input,textarea")) return; if (e.key === "ArrowLeft") shift(-1); else if (e.key === "ArrowRight") shift(1); };
  modal(ttl, h("div", {}, h("div", { class: "row", style: "margin-bottom:8px;gap:8px" }, seg), body,
    h("div", { class: "row", style: "margin-top:10px;gap:6px" }, h("button", { class: "btn", onclick: () => shift(-1) }, mon ? "◀ 이전 달" : "◀ 이전 주"), h("button", { class: "btn", onclick: () => shift(1) }, mon ? "다음 달 ▶" : "다음 주 ▶"), h("span", { class: "muted small" }, "← → 키로도 넘깁니다"))),
    [], { cls: "wide", key: "periodlog", noDirty: true, onClose: () => document.removeEventListener("keydown", key) });
  document.addEventListener("keydown", key);
  await load();
}
function logModal(r, date, readonly, after) {
  const hrs = h("input", { class: "inp", inputmode: "decimal", value: r.hours[date] ? String(r.hours[date]) : "", disabled: readonly, style: "width:100px" });
  const isIssue = r.type === "issue";
  const txt = h("textarea", { class: "inp", rows: 12, disabled: readonly, placeholder: isIssue ? "이 이슈에서 오늘 한 일 (예: 불량품 3EA 재현 시험, 원인 후보 2건 확인)" : "이 업무에서 그날 한 일 (예: 전원부 회로도 1차 검토, 부품 2종 변경 검토)" }, r.texts?.[date] || "");
  modal(`${isIssue ? r.no + " " : ""}${r.title} · ${dd(date)}`, h("div", { class: "form" }, r.duty ? field("할 일 (PL 지정)", h("div", { class: "pre small" }, r.duty)) : "", ...field("투입 시간(h)", hrs), ...field("한 일", txt, false),
      readonly ? "" : h("div", { class: "full muted small" }, "적은 내용은 팀장 · PL이 사람별 화면에서 봅니다 (안 적으면 업무 제목만 보입니다)")),
    readonly ? [] : [{ text: "저장", cls: "pri", fn: async () => { await api("PUT", "/api/hours", { type: isIssue ? "issue" : "task", id: r.id, date, hours: hrs.value.trim() === "" ? 0 : Number(hrs.value), text: txt.value }); toast("저장했습니다"); await after(); } }],
    { cls: "hourlog", key: "hourlog", grow: txt });   // 0.8.2: 업무 시간 입력 창 — 크게 · 화면 가운데 · 창을 늘리면 한 일 칸도 같이
  setTimeout(() => txt.focus(), 50);
}

async function renderTasks(box, uid, readonly, refreshAll) {
  let filter = box.dataset.f || "open";
  const list = await api("GET", `/api/tasks?user=${uid}${filter === "hidden" ? "&hidden=1" : ""}`);
  const fin = t => t.done || t.progress === 100;
  const doneKey = t => t.done || "";   // 완료일이 없는 것(진행률 100%만)은 맨 아래
  const byDone = (a, b) => doneKey(b).localeCompare(doneKey(a)) || (b.id - a.id);   // 0.7.1: 최신 완료가 위로
  let shown = list.filter(t => filter === "all" ? true : filter === "done" ? fin(t) : filter === "hidden" ? t.hidden : !fin(t) && !t.hidden);
  if (filter === "done") shown.sort(byDone);
  else if (filter === "all") shown = [...shown.filter(t => !fin(t)), ...shown.filter(fin).sort(byDone)];
  const nDone = list.filter(t => fin(t) && !t.hidden).length;
  const seg = h("div", { class: "seg" }, [["open", "진행 중"], ["done", `완료 (${nDone})`], ["all", "전체"], ["hidden", "삭제한 업무"]].map(([k, t]) =>
    h("button", { class: filter === k ? "on" : "", onclick: () => { box.dataset.f = k; renderTasks(box, uid, readonly, refreshAll); } }, t)));
  const canDrag = !readonly && filter === "open";
  const rows = shown.map(t => h("tr", { class: "click" + (t.hidden ? " muted" : ""), "data-id": t.fixed ? "" : t.id, onclick: e => { if (e.currentTarget.querySelector(".rdot")) dotClear("task", t.id); taskModal(t, readonly, refreshAll); } },
    h("td", { class: "nowrap c" }, canDrag && !t.fixed ? dragHandle() : "", t.kind), h("td", {}, modelName(t.model_id) || "공통"),
    h("td", {}, t.flag && !readonly ? rdot("task", t.id) : "", t.title, t.fixed ? [" ", badge("", "기본 행")] : "", t.assigned_name ? [" ", badge("pl", `PL 지정 · ${t.assigned_name.split(" ")[0]}`)] : "", t.notes ? [" ", h("span", { class: "muted small" }, `✎${t.notes}`)] : ""),
    h("td", { class: "num" }, t.kind === "통상" ? (t.progress ?? 0) + "%" : ""), h("td", {}, t.start || ""), h("td", {}, t.target || ""),
    h("td", {}, badge(t.sched.cls, t.sched.text)), h("td", {}, t.done || ""), h("td", { class: "c" }, t.importance), h("td", { class: "small" }, t.category),
    h("td", { class: "small pre" }, t.note), h("td", { class: "num" }, fmtH(t.total))));
  const tb = h("tbody", {}, rows.length ? rows : h("tr", {}, h("td", { colspan: 12, class: "muted c" }, filter === "open" ? "진행 중인 업무가 없습니다" : "업무가 없습니다")));
  if (canDrag) sortable(tb, "tr[data-id]:not([data-id=''])", async ids => { const rest = list.filter(t => !t.fixed && !ids.includes(t.id)).map(t => t.id); await saveOrder([...ids, ...rest]); await renderWeekAgain(); });
  const renderWeekAgain = async () => { await refreshAll(); };
  const table = h("table", { class: "task-list" }, h("thead", {}, h("tr", {}, ["구분", "모델", "업무명", "진행률", "시작일", "목표 마감일", "일정", "실제 마감일", "중요도", "업무 분류", "비고", "투입(h)"].map(x => h("th", {}, x)))), tb);
  resizable(table, "tasks");
  box.replaceChildren(h("div", { class: "row", style: "margin-bottom:8px" }, seg, h("div", { class: "spacer" }),
    readonly ? "" : h("button", { class: "btn", onclick: () => taskModal(null, false, refreshAll) }, "+ 업무 추가")),
    h("div", { class: "tbl" }, table),
    readonly ? "" : h("div", { class: "help" }, "이슈는 PL이 등록하면 '내 이슈'와 시간 입력 표에 자동으로 생깁니다. 끝난 업무는 지우지 말고 실제 마감일을 넣거나 진행률 100%로 완료하세요. 완료된 업무는 '완료' 탭에 모입니다."));
}

async function taskModal(t0, readonly, after) {
  const isNew = !t0;
  const t = isNew ? { kind: "통상", progress: 0, notes_list: [], hours_list: [], canEdit: true } : await api("GET", `/api/tasks/${t0.id}`);
  readonly = readonly || !t.canEdit;
  const dis = readonly;
  const kind = sel(t.fixed ? [t.kind] : ["통상", "기타", "휴가", "조퇴"], t.kind, { disabled: readonly || t.fixed });
  const mList = modelsFor("").concat(t.model_id && !modelsFor("").some(m => m.id === t.model_id) ? M.models.filter(m => m.id === t.model_id) : []);   // 꺼진 · 삭제한 모델이라도 지금 값은 보이게
  const curIds = taskModelIds(t);
  const mList2 = mList.concat(M.models.filter(m => curIds.includes(m.id) && !mList.some(x => x.id === m.id)));
  const model = t.fixed_key === "5" ? h("span", { class: "muted small" }, "외근은 시간 칸에서 모델별로 나눕니다") : modelMulti(mList2, curIds, { disabled: dis });   // 0.8.0
  const title = h("input", { value: t.title || "", disabled: readonly });
  const prog = sel([["", "-"], ...Array.from({ length: 11 }, (_, i) => [i * 10, i * 10 + "%"])], t.progress, { disabled: dis });
  const st = dateInput(t.start, { disabled: dis }), tg = dateInput(t.target, { disabled: dis }), dn = dateInput(t.done, { disabled: dis });
  const imp = sel(["", "상", "중", "하"], t.importance, { disabled: dis });
  const cat = searchSel([["", "-"], ...M.categories.map(c => [c.name, c.name])], t.category, { disabled: dis });
  const sumIn = !isNew && t.assigned_by === M.user.id && t.user_id !== M.user.id ? h("input", { value: t.summary || "", maxLength: 200, placeholder: "간략한 요약 (받는 사람 팝업에 보임)" }) : null;
  const note = h("textarea", { disabled: dis }, t.note || "");
  // 0.8.4: 이슈 하위 업무 — 이슈에 붙이면 그 이슈 아래 줄로 보이고 모델은 이슈 모델
  const pickIss = !t.fixed && !readonly ? await api("GET", "/api/issues?scope=pick").catch(() => []) : [];
  const issSel = t.fixed ? null : readonly ? h("span", {}, t.issue_id ? `${t.issue_no} ${t.issue_title}` : "-")
    : searchSel([["", "- 이슈에 붙이지 않음"], ...(t.issue_id ? [[t.issue_id, `${t.issue_no} ${t.issue_title}`]] : []), ...pickIss.filter(i => i.id !== t.issue_id).map(i => [i.id, `${i.no} ${i.title} · ${i.model || "모델 없음"}`])], t.issue_id || "");
  const issNote = h("div", { class: "small muted" });
  const syncIss = () => {
    if (!issSel || readonly || t.fixed_key === "5") return;
    const v = Number(issSel.value) || 0, it = pickIss.find(i => i.id === v);
    model.hidden = !!v; issNote.textContent = v ? `모델은 이슈 모델로 계산: ${it ? it.model || "모델 없음" : modelName(t.model_id) || "모델 없음"}` : "";
  };
  if (issSel && !readonly) issSel.addEventListener("change", e => { if (e.target === issSel) syncIss(); });
  const form = h("div", { class: "form" }, t.fixed && !readonly ? h("div", { class: "full help" }, "기본 행입니다. 이름 · 모델 · 분류 · 비고는 고칠 수 있고, 구분(기타 · 휴가 · 조퇴)은 계산에 쓰여 바꿀 수 없습니다.") : "", t.assigned_name ? h("div", { class: "full help" }, `${t.assigned_name} 이(가) 지정한 업무입니다.`, t.summary && t.assigned_by !== M.user.id ? h("div", { class: "pre", style: "margin-top:4px" }, h("b", {}, "요약  "), t.summary) : "") : "",
    ...(sumIn ? field("요약 (지정한 사람)", sumIn) : []),
    ...field("구분", kind), ...(issSel ? field("이슈 (하위 업무)", issSel) : []), ...field("모델", h("div", {}, model, issNote)), ...field("업무명", title), ...field("진행률 (통상)", prog),
    ...field("시작일", st), ...field("목표 마감일", tg), ...field("실제 마감일", dn), ...field("중요도", imp), ...field("업무 분류", cat), ...field("비고", note));
  syncIss();
  let body = form;
  // 새 업무: 날짜별 시간 · 그날 한 일을 같이 넣기 (이미 끝난 업무를 넣을 때 완료 탭을 다시 찾지 않도록)
  const hrows = [];
  if (isNew && M.perms.sheet) {   // 0.8.5: 팀장 · 임원은 시간 없이
    const list = h("div", { class: "hrs-list" });
    const addRow = (date = "") => {
      const d = dateInput(date), hh = h("input", { class: "hrs-h", inputmode: "decimal", placeholder: "시간" }), tx = h("input", { class: "hrs-t", placeholder: "그날 한 일 (선택)" });
      const row = h("div", { class: "hrs-row" }, d, hh, tx, h("button", { type: "button", class: "btn sm", title: "이 줄 지우기", onclick: () => { row.remove(); hrows.splice(hrows.indexOf(o), 1); } }, "✕"));
      const o = { d, hh, tx }; hrows.push(o); list.append(row);
    };
    addRow(M.today);
    body = h("div", {}, form, h("div", { class: "hrs-box" }, h("div", { class: "row" }, h("b", {}, "시간 입력"), h("span", { class: "muted small" }, `선택 · ${M.unit || 0.5}시간 단위 · 시간을 비운 줄은 넣지 않음`), h("div", { class: "spacer" }),
      h("button", { type: "button", class: "btn sm", onclick: () => addRow("") }, "+ 날짜 추가")), list));
  }
  if (!isNew) {
    // 0.8.5: 팀장 · 임원 본인 업무 = 시간 없이 날짜별 진척 한 줄 (같은 날은 고침)
    const owU = M.users.find(u => u.id === t.user_id);   // 0.8.5.1: 업무 주인이 팀장 · 임원이면 시간 없는 진척 기록 (보는 사람이 누구든)
    const noHrs = owU ? isLeadRole(owU.role) : (!M.perms.sheet && t.user_id === M.user.id);
    const tl = h("div", {});
    const drawTl = list => tl.replaceChildren(list.length ? h("div", { class: "timeline" }, list.map(n => h("div", { class: "it" }, h("div", { class: "d" }, n.hours ? `${n.date} · ${fmtH(n.hours)}h` : n.date), h("div", { class: "pre" }, n.text)))) : h("div", { class: "muted" }, "아직 기록이 없습니다"));
    drawTl(t.notes_list);
    const nd = dateInput(M.today), nt = h("input", { class: "inp", placeholder: "오늘 진척 한 줄 (예: 1차 자료 취합 완료)", style: "flex:1" });
    const addNote = async () => { if (!nt.value.trim()) return toast("진척 내용을 적어 주세요", true); try { const r = await api("POST", `/api/tasks/${t.id}/note`, { date: nd.value, text: nt.value }); t.notes_list = r.notes_list; drawTl(r.notes_list); nt.value = ""; toast("기록했습니다"); after?.(); } catch (e) { toast(e.message, true); } };
    nt.addEventListener("keydown", e => { if (e.key === "Enter" && !e.ctrlKey && !e.isComposing) { e.preventDefault(); addNote(); } });
    const log = noHrs ? h("div", {},
        h("div", { class: "muted small", style: "margin-bottom:8px" }, readonly ? "날짜별 진척 기록 (보기 전용)" : "시간 없이 날짜별로 진척을 한 줄씩 남깁니다 · 같은 날에 다시 쓰면 고쳐집니다"),
        !readonly ? h("div", { class: "row no-dirty", style: "margin-bottom:10px;gap:6px" }, nd, nt, h("button", { type: "button", class: "btn", onclick: addNote }, "기록")) : "", tl)
      : h("div", {},
      h("div", { class: "muted small", style: "margin-bottom:8px" }, `투입 합계 ${fmtH(t.total)}h · 기록 ${t.notes_list.length}건 · 시간 입력 표의 ✎에서 그날 한 일을 씁니다`),
      t.notes_list.length ? h("div", { class: "timeline" }, t.notes_list.map(n => h("div", { class: "it" }, h("div", { class: "d" }, `${n.date} · ${fmtH(n.hours)}h`), h("div", { class: "pre" }, n.text)))) : h("div", { class: "muted" }, "아직 기록이 없습니다."),
      t.hours_list.length ? h("details", { style: "margin-top:12px" }, h("summary", { class: "small muted" }, "날짜별 시간"), h("div", { class: "small" }, t.hours_list.map(x => `${x.date} ${fmtH(x.hours)}h`).join(" · "))) : "");
    body = tabbed([["f", "업무 내용", form], ["l", `진행 기록 (${t.notes_list.length})`, log]]);
  }
  const btns = readonly ? [] : [{ text: "저장", cls: "pri", fn: async () => {
    const b = { kind: kind.value, ...(t.fixed_key === "5" ? {} : { models: model.value }), title: title.value, progress: kind.value === "통상" ? (prog.value === "" ? null : Number(prog.value)) : null,
      start: st.value, target: tg.value, done: dn.value, importance: imp.value, category: cat.value, note: note.value };
    if (sumIn) b.summary = sumIn.value;
    const newIss = issSel && !readonly ? (Number(issSel.value) || null) : undefined;   // 0.8.4
    if (newIss !== undefined) { b.issue_id = newIss; if (newIss) delete b.models; }
    if (isNew) {
      b.hours = [];
      for (const o of hrows) {
        const hv = o.hh.value.trim(); if (hv === "" || Number(hv) === 0) { if (o.tx.value.trim()) throw new Error("그날 한 일을 쓴 줄에 시간을 넣어 주세요"); continue; }
        if (!o.d.value) throw new Error("시간을 넣은 줄에 날짜를 넣어 주세요");
        b.hours.push({ date: o.d.value, hours: Number(hv), text: o.tx.value.trim() });
      }
      if (new Set(b.hours.map(x => x.date)).size !== b.hours.length) throw new Error("같은 날짜가 두 줄 있습니다");
      await api("POST", "/api/tasks", b);
    } else {
      // 0.8.1: 모델을 바꾸면 빠진 모델로 나눠 둔 날의 나누기가 풀림 → 먼저 알림
      const issM = newIss && newIss !== t.issue_id ? (pickIss.find(i => i.id === newIss)?.model_id ?? null) : undefined;
      if ((b.models || issM !== undefined) && t.split_dates?.length) {
        const keep = issM !== undefined ? [issM].filter(Boolean) : b.models.map(Number);
        const n = t.split_dates.filter(x => keep.length < 2 || x.models.some(m => !keep.includes(m))).length;
        if (n && !(await confirmBox(`모델을 바꾸면 모델별로 나눠 둔 ${n}일의 나누기가 풀립니다.\n그날 시간은 새 모델에 똑같이 나눠 계산되고, 한 일은 [모델] 표시와 함께 그대로 남습니다.\n계속할까요?`))) return false;
      }
      await api("PUT", `/api/tasks/${t.id}`, b);
    }
    toast("저장했습니다"); await after();
  } }];
  if (!readonly && !isNew && !t.fixed) btns.unshift(t.hidden
    ? { text: "되살리기", fn: async () => { await api("POST", `/api/tasks/${t.id}/hide`, { hidden: false }); toast("되살렸습니다"); await after(); } }
    : { text: "삭제 (숨김)", cls: "danger", fn: async () => { if (!(await confirmBox("이 업무를 목록에서 숨깁니다.\n넣은 시간은 그대로 남아 집계에 들어가고, '삭제한 업무'에서 되살릴 수 있습니다."))) return false; await api("POST", `/api/tasks/${t.id}/hide`, { hidden: true }); toast("숨겼습니다"); await after(); } });
  modal(isNew ? "업무 추가" : (readonly ? "업무 보기" : "업무"), body, btns, { modeless: !readonly, key: "task" });
  if (isNew) setTimeout(() => title.focus(), 50);
}
function tabbed(list) {
  const bar = h("div", { class: "tabs" }); const panes = [];
  list.forEach(([k, t, el], i) => {
    const pane = h("div", { class: "pane" }, el); pane.hidden = i > 0; panes.push(pane);
    bar.append(h("button", { class: i === 0 ? "on" : "", type: "button", onclick: e => { for (const b of bar.children) b.classList.remove("on"); e.currentTarget.classList.add("on"); panes.forEach((p, j) => (p.hidden = j !== i)); } }, t));
  });
  return h("div", {}, bar, panes);
}

// ── 내 이슈 (접고 펴기) ──
async function pageMyIssues() {
  const list = await api("GET", "/api/issues?scope=mine");
  dotSeen("myissues");
  const full = (await Promise.all(list.map(i => api("GET", `/api/issues/${i.id}`)))).map((x, k) => ({ ...x, mflag: list[k].mflag }));
  const dk = i => i.done || "";
  const open = full.filter(i => !(i.done || i.stage === 6)), done = full.filter(i => i.done || i.stage === 6).sort((a, b) => dk(b).localeCompare(dk(a)) || (b.id - a.id));   // 0.7.1: 최신 완료가 위로
  const root = h("div", {}, h("div", { class: "row page-hd" }, h("h1", {}, "내 이슈", h("span", { class: "sub" }, `진행 ${open.length} · 완료 ${done.length}`)), h("div", { class: "spacer" }),
    h("button", { class: "btn sm", onclick: () => { for (const c of root.querySelectorAll(".issue-card")) c.classList.add("open"); } }, "모두 펴기"),
    h("button", { class: "btn sm", onclick: () => { for (const c of root.querySelectorAll(".issue-card")) c.classList.remove("open"); } }, "모두 접기")),
    h("div", { class: "help" }, "제목 줄을 누르면 펴지고 접힙니다. 시간과 '오늘 한 일'은 내 업무 > 시간 입력 표의 ✎에서도 넣을 수 있습니다."));
  if (!full.length) root.append(h("div", { class: "card muted" }, "담당 이슈가 없습니다."));
  for (const i of open) root.append(issueCard(i));
  if (done.length) root.append(foldable("myissues-done", `완료된 이슈 (${done.length})`, done.map(issueCard), false));
  app().replaceChildren(root);
}
function issueCard(i) {
  const my = i.members.find(m => m.user_id === M.user.id);
  const can = i.canManage;
  const stage = sel(M.stages.map((s, k) => [k + 1, s]), i.stage, { disabled: !can });
  const cat = sel([["", "-"], ...M.categories.map(c => [c.name, c.name])], my?.category);
  const delay = h("textarea", { class: "inp", readOnly: true, rows: 2 }, i.delay_reason || "");
  delay.addEventListener("focus", () => { if (!can) toast("입력 권한이 없습니다 (지연 사유는 PL이 입력)", true); });
  stage.addEventListener("mousedown", () => { if (!can) toast("입력 권한이 없습니다 (단계는 PL이 고칩니다)", true); });
  const mine = i.logs.filter(l => l.user_id === M.user.id);
  const logToday = e => { e.stopPropagation(); logModal({ type: "issue", id: i.id, no: i.no, title: i.title, duty: my?.duty, hours: Object.fromEntries(mine.map(l => [l.date, l.hours])), texts: Object.fromEntries(mine.map(l => [l.date, l.text])) }, M.today, false, () => route()); };
  const card = h("div", { class: "issue-card" });
  const dotEl = i.mflag ? rdot("issue", i.id) : "";
  const top = h("div", { class: "top" }, h("span", { class: "car" }, "▸"), dotEl, noLink(i, "span", "no"), h("span", { class: "ttl" }, i.title), badge("role", my?.role), badge(i.sched.cls, i.sched.text), h("span", { class: "muted small" }, M.stages[(i.stage || 1) - 1] || ""),
    i.needDelay ? badge("late", "지연 사유 미입력 (PL)") : "", h("div", { class: "spacer" }), h("span", { class: "muted small" }, `내 투입 ${fmtH(i.hours.find(x => x.user_id === M.user.id)?.h || 0)}h`),
    h("button", { class: "btn sm pri", onclick: logToday }, "오늘 한 일"));
  top.addEventListener("click", () => { card.classList.toggle("open"); if (dotEl && dotEl.isConnected) dotClear("issue", i.id); });
  const body = h("div", { class: "ic-body" },
    h("div", { class: "duty" }, h("b", {}, "할 일 (PL 지정)"), h("div", { class: "pre" }, my?.duty || h("span", { class: "muted" }, "PL이 아직 적지 않았습니다"))),
    h("div", { class: "kv" }, h("div", {}, h("b", {}, "모델"), `${i.model} (${i.part})`), h("div", {}, h("b", {}, "발생처"), i.source || "-"), h("div", {}, h("b", {}, "발생일"), i.occurred || "-"),
      h("div", {}, h("b", {}, "Target (PL)"), i.target || "-"), h("div", {}, h("b", {}, "담당 (정 · 부1 · 부2)"), ["정", "부1", "부2"].map(r => i.members.find(m => m.role === r)).filter(Boolean).map(m => m.name).join(" · ") || "-"), h("div", {}, h("b", {}, "진척"), Math.round(i.progress * 100) + "%")),
    h("div", { class: "row", style: "margin:10px 0 6px" }, h("b", {}, "진행 현황"), h("span", { class: "muted small" }, "PL · 팀장이 씁니다"), h("div", { class: "spacer" }),
      h("button", { class: "btn sm", onclick: () => issueBoard(i, () => route()) }, i.has_image ? "크게 보기 · 🖼 첨부 이미지" : "크게 보기")),
    h("div", { class: "ibox-grid mini" }, IBOX.map(([k, , , cls, ic], _n, _a, t = boxTitle(k)) => h("section", { class: "ibox " + cls }, h("div", { class: "ibox-hd" }, h("span", { class: "ibox-ic", html: ic }), h("b", {}, t)), h("div", { class: "ibox-ro" }, boxLines(i, k))))),
    h("div", { class: "form", style: "margin-top:12px" }, ...field("단계 (PL)", stage),
      ...field("지연 사유 (PL)", h("div", {}, delay, h("div", { class: "lock" }, "🔒 PL만 입력합니다"))), ...field("내 업무 분류", cat)),
    h("div", { class: "row", style: "margin-top:10px" }, h("button", { class: "btn pri", onclick: async () => {
      try {
        if (can) await api("PUT", `/api/issues/${i.id}`, { stage: Number(stage.value) });
        await api("PUT", `/api/issues/${i.id}/me`, { category: cat.value });
        toast("저장했습니다");
      } catch (e) { toast(e.message, true); }
    } }, "저장")),
    mine.length ? h("div", { style: "margin-top:10px" }, h("div", { class: "muted small" }, "내 최근 기록"), h("div", { class: "timeline" }, mine.slice(0, 5).map(l => h("div", { class: "it" }, h("div", { class: "d" }, `${l.date} · ${fmtH(l.hours)}h`), h("div", { class: "pre" }, l.text || h("span", { class: "muted" }, "(내용 없음)")))))) : "");
  card.append(top, body);
  return card;
}

// ── 이슈 목록 (PL: 우리 파트 / 팀장: 전체) ──
async function pageIssues(scope) {
  const root = h("div"); app().replaceChildren(root);
  const st = { done: false, hidden: false, part: "", model: "", card: "" };
  const isDone = i => !!(i.done || i.stage === 6);
  // 0.7.2: 맨 위 카드 (예전 '이슈 요약') — 누르면 그 조건으로 표를 거름, 한 번 더 누르면 풀림
  const CARDS = [["open", "진행", i => !isDone(i)], ["late", "지연", i => !isDone(i) && i.sched.cls === "late", "late"], ["soon", "임박", i => !isDone(i) && i.sched.cls === "soon", "soon"],
    ["done", "완료", isDone], ["delay", "지연 사유 미입력", i => !isDone(i) && i.needDelay, "late"]];
  const load = async () => {
    const mPart = scope === "part" && M.perms.master ? (getPref("mPart", "") || M.parts[0] || "") : "";   // 0.8.4: 마스터 = 파트 고르기
    const qs = scope === "all" ? `scope=all${st.hidden ? "&hidden=1" : ""}` : `scope=part${mPart ? "&part=" + encodeURIComponent(mPart) : ""}`;
    const all = await api("GET", `/api/issues?${qs}`);
    const nDone = all.filter(isDone).length;
    const inPart = all.filter(i => !st.part || i.part === st.part);
    const live = inPart.filter(i => !i.hidden);
    const cf = CARDS.find(c => c[0] === st.card);
    const byPart = inPart.filter(i => cf ? cf[2](i) : (st.done || !isDone(i)));
    const mNames = [...new Set(byPart.map(i => i.model || ""))].sort((a, b) => !a ? 1 : !b ? -1 : a.localeCompare(b, "ko"));
    if (st.model && !mNames.includes(st.model === "-" ? "" : st.model)) st.model = "";
    const list = byPart.filter(i => !st.model || (i.model || "") === (st.model === "-" ? "" : st.model));
    const head = h("div", { class: "row page-hd" }, h("h1", {}, scope === "all" ? "이슈 정리" : mPart ? "파트 이슈" : `우리 파트 이슈 (${M.perms.plPart})`, h("span", { class: "sub" }, `${list.length}건${mPart ? " · PL 화면과 같음" : ""}`)), h("div", { class: "spacer" }),
      mPart ? sel(M.parts.map(p => [p, p]), mPart, { title: "볼 파트 (PL 화면)", onchange: e => { setPref("mPart", e.target.value); load(); } }) : "",
      scope === "all" ? sel([["", "모든 파트"], ...M.parts.map(p => [p, p])], st.part, { onchange: e => { st.part = e.target.value; load(); } }) : "",
      sel([["", `모든 모델 (${byPart.length})`], ...mNames.map(n => [n || "-", `${n || "모델 없음"} (${byPart.filter(i => (i.model || "") === n).length})`])], st.model, { onchange: e => { st.model = e.target.value; load(); } }),
      h("label", { class: "small chk" + (cf ? " dim" : "") }, h("input", { type: "checkbox", checked: st.done, disabled: !!cf, onchange: e => { st.done = e.target.checked; load(); } }), ` 완료 포함 (${nDone})`),
      scope === "all" ? h("label", { class: "small chk" }, h("input", { type: "checkbox", checked: st.hidden, onchange: e => { st.hidden = e.target.checked; load(); } }), " 삭제한 이슈 포함") : "",
      h("button", { class: "btn pri", onclick: () => issueModal(null, load) }, "+ 새 이슈"));
    const rows = list.map(i => {
      const mem = r => nameTag(i.members.find(m => m.role === r)?.name || "");
      return h("tr", { class: "click" + (i.hidden ? " muted" : "") + (isDone(i) ? " is-done" : ""), onclick: () => issueModal(i, load) },
        noLink(i, "td", "nowrap no"), h("td", {}, i.model, h("div", { class: "sub2" }, i.part)), h("td", {}, i.source), h("td", { class: "ttl" }, i.title, i.hidden ? [" ", badge("warn", "삭제됨")] : "", i.plAssigned.length ? [" ", badge("warn", "PL 담당 → 재지정")] : ""),
        h("td", {}, mem("정")), h("td", {}, mem("부1")), h("td", {}, mem("부2")), h("td", { class: "nowrap" }, i.occurred || ""), h("td", { class: "nowrap" }, i.target || ""),
        h("td", { class: "c" }, isDone(i) ? badge("done", "완료") : badge(i.sched.cls, i.sched.text)), h("td", { class: "nowrap" }, M.stages[(i.stage || 1) - 1] || ""), h("td", { class: "pre status" }, nowCell(i)),
        h("td", { class: "pre" }, i.needDelay ? badge("late", "지연 사유 필요") : (i.delay_reason || "")),
        h("td", { class: "c" }, i.has_image ? h("button", { class: "btn sm img-btn", title: "첨부 이미지 보기", onclick: e => { e.stopPropagation(); imageView(i); } }, "🖼") : ""));
    });
    const table = h("table", { class: "issues" }, h("thead", {}, h("tr", {}, ["번호", "모델", "발생처", "이슈명", "정", "부1", "부2", "발생일", "Target", "일정", "단계", "현재 진행", "지연 사유", "첨부"].map(x => h("th", {}, x)))),
      h("tbody", {}, rows.length ? rows : h("tr", {}, h("td", { colspan: 14, class: "c muted" }, "이슈가 없습니다"))));
    resizable(table, "issues-" + scope);
    const cards = h("div", { class: "cards icards" }, CARDS.map(([k, t, f, cl]) => { const n = live.filter(f).length;
      return h("button", { class: "card stat" + (cl && n ? " k-" + cl : "") + (st.card === k ? " on" : ""), title: st.card === k ? "다시 누르면 전체" : `${t}만 보기`, onclick: () => { st.card = st.card === k ? "" : k; load(); } }, h("div", { class: "k" }, t), h("div", { class: "v" }, n + "건")); }));
    root.replaceChildren(head, cards,
      cf ? h("div", { class: "row filt" }, badge(cf[3] || "role", `${cf[1]}만 보는 중`), h("button", { class: "btn sm", onclick: () => { st.card = ""; load(); } }, "전체 보기")) : "",
      h("div", { class: "help" }, "이슈를 누르면 왼쪽에 이슈 정보, 오른쪽에 진행 현황 4칸(현상 진단 · 원인 규명 · 대책 수립 · 검증 적용)이 열립니다. 맨 위 칸을 누르면 그 조건만 봅니다. '현재 진행'은 내용이 있는 가장 뒤 칸입니다. 🖼 = 첨부 이미지 보기. 이슈는 PL이 등록하고 정 · 부1 · 부2와 각자의 할 일을 지정합니다. 목표일이 지났는데 끝나지 않았으면 지연 사유를 적어 주세요."),
      h("div", { class: "tbl" }, table));
  };
  await load();
}

// 진행 현황 4칸: [칸(DB 열), 이름, 안내 질문, 색, 아이콘]
const IBOX = [
  ["status_text", "현상 진단", "어떤 문제가 발생했는지?", "b1", '<svg viewBox="0 0 24 24"><path d="M12 5v9" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><circle cx="12" cy="18.5" r="1.8" fill="currentColor"/></svg>'],
  ["cause", "원인 규명", "왜 이런 문제가 발생했는지?", "b2", '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="5.5"/><path d="M15 15l4.5 4.5"/></svg>'],
  ["plan", "대책 수립", "어떻게 개선할 수 있을지?", "b3", '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 17h6M10 20h4M12 4a6 6 0 0 0-3.5 10.9c.5.4.8 1 .8 1.6V17h5.4v-.5c0-.6.3-1.2.8-1.6A6 6 0 0 0 12 4z"/></svg>'],
  ["verify", "검증 적용", "개선안이 잘 적용되었는지?", "b4", '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M6 12.5l4 4 8-9"/></svg>'],
];
const nowCell = i => (i.now ? [badge("now " + (IBOX.find(b => b[0] === i.now.key)?.[3] || ""), i.now.label), " ", i.now.text] : "");
// 0.7.2: 칸별 템플릿 항목 (서버 M.issueTpl) · 글이 늘면 칸이 따라 늘어남
// 0.7.3: 칸 제목 · 항목은 기준정보 '이슈 템플릿'에서 고침 (항목 id = 저장 키, code = 화면 번호)
const tplBox = k => (M.issueTpl || []).find(b => b.key === k);
const tplItems = k => tplBox(k)?.items || [];
const tplDeleted = k => tplBox(k)?.deleted || [];
const boxTitle = k => tplBox(k)?.title || IBOX.find(b => b[0] === k)?.[1] || k;
const grow = ta => { ta.style.height = "auto"; ta.style.height = Math.max(ta.scrollHeight + 2, 34) + "px"; };
// 읽기용: 칸의 채운 항목 (+ 이전 기록)
function boxLines(i, k) {
  const out = tplItems(k).filter(it => (i.items || {})[it.id]).map(it => h("div", { class: "iline" }, h("b", {}, `${it.code} ${it.label}`), h("div", { class: "pre" }, i.items[it.id])));
  for (const d of tplDeleted(k)) if ((i.items || {})[d.id]) out.push(h("div", { class: "iline old" }, h("b", {}, `삭제된 항목 · ${d.label}`), h("div", { class: "pre" }, i.items[d.id])));
  if (i[k]) out.push(h("div", { class: "iline old" }, h("b", {}, "이전 기록"), h("div", { class: "pre" }, i[k])));
  return out.length ? out : [h("span", { class: "muted" }, "-")];
}
const imgUrl = (i, at) => `/api/issues/${i.id}/image?v=${encodeURIComponent(at ?? i.image_at ?? "")}`;
// 첨부 이미지 크게 보기 (바깥 · Esc로 닫기)
function imageView(i, at) {
  const bg = h("div", { class: "imgview", title: "눌러서 닫기" }, h("div", { class: "imgview-cap" }, h("b", {}, i.no), " ", i.title || "", h("span", { class: "muted" }, "  · 눌러서 닫기 (Esc)")), h("img", { src: imgUrl(i, at), alt: "첨부 이미지" }));
  const key = e => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
  const close = () => { bg.remove(); document.removeEventListener("keydown", key, true); };
  bg.addEventListener("click", close); document.addEventListener("keydown", key, true);
  document.body.append(bg);
}
// 큰 이미지는 긴 변 1920px로 줄임 (글자가 선명하게 PNG 우선 · 너무 크면 JPG)
async function shrinkImage(file) {
  if (file.type === "image/gif") return file;
  let bmp; try { bmp = await createImageBitmap(file); } catch { return file; }
  const mx = Math.max(bmp.width, bmp.height);
  const okType = /^image\/(png|jpeg|webp)$/.test(file.type);   // BMP 등은 PNG로 바꿔서 올림
  if (okType && mx <= 1920 && file.size <= 4 * 1024 * 1024) return file;
  const s = Math.min(1, 1920 / mx), c = document.createElement("canvas");
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = (t, q) => new Promise(r => c.toBlob(r, t, q));
  let b = await blob("image/png"); if (!b || b.size > 3 * 1024 * 1024) b = await blob("image/jpeg", 0.9);
  return b || file;
}
// 0.7.2: 붙여넣기 · 끌어놓기에서 이미지 꺼내기 (클립보드 항목 → 파일 → HTML 안의 그림 순서)
function clipImage(dt) {
  if (!dt) return null;
  for (const it of [...(dt.items || [])]) if (it.kind === "file" && /^image\//.test(it.type)) { const f = it.getAsFile(); if (f) return f; }
  const f = [...(dt.files || [])].find(x => /^image\//.test(x.type) || /\.(png|jpe?g|gif|webp|bmp)$/i.test(x.name)); if (f) return f;
  const html = (dt.getData && dt.getData("text/html")) || "";
  const m = html.match(/<img[^>]+src="data:(image\/[a-z+.-]+);base64,([^"]+)"/i);
  if (m) { try { const bin = atob(m[2].replace(/\s+/g, "")); const u = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k); return new File([u], "paste." + (m[1].split("/")[1] || "png"), { type: m[1] }); } catch {} }
  return null;
}
const editableTarget = e => { const t = e.target; return !!t && (t.isContentEditable || t.tagName === "TEXTAREA" || (t.tagName === "INPUT" && !["checkbox", "radio", "button", "file"].includes(t.type))); };
const NO_IMG = "붙여넣은 내용에 이미지가 없습니다. 그림을 복사(캡처 · 이미지 복사)한 뒤 Ctrl + V 해 주세요";
async function putImage(id, f) {
  const b = await shrinkImage(f);
  const r = await fetch(`/api/issues/${id}/image`, { method: "POST", headers: { "content-type": b.type || "application/octet-stream", "x-req": "1" }, body: b });
  const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || `오류 ${r.status}`);
  return d;
}
function issueActivity(i) {
  const byUser = {};
  for (const l of i.logs) (byUser[l.user_id] = byUser[l.user_id] || []).push(l);
  const ids = Array.from(new Set([...i.members.map(m => m.user_id), ...Object.keys(byUser).map(Number)]));
  return h("div", {}, ids.length ? ids.map(uid => {
    const m = i.members.find(x => x.user_id === uid);
    const logs = byUser[uid] || [];
    return h("div", { class: "card", style: "margin-bottom:10px" },
      h("div", { class: "row" }, h("b", {}, userName(uid)), (() => { const pu = M.users.find(x => x.id === uid); const plm = !m && pu?.role === "pl" && pu.part === i.part; return badge(m ? "role" : plm ? "pl" : "warn", m?.role || (plm ? "PL 관리" : (i.subs || []).some(sb => sb.user_id === uid) || logs.some(l => l.sub) ? "하위 업무" : "담당 해제")); })(), h("span", { class: "muted small" }, `투입 ${fmtH(logs.reduce((a, l) => a + l.hours, 0))}h · 기록 ${logs.filter(l => l.text).length}건`)),
      h("div", { class: "small", style: "margin:6px 0" }, `할 일: ${m?.duty || "-"}  ·  분류: ${m?.category || "-"}`),
      logs.length ? h("div", { class: "timeline" }, logs.slice(0, 30).map(l => h("div", { class: "it" }, h("div", { class: "d" }, `${l.date} · ${fmtH(l.hours)}h${l.sub ? ` · └ ${l.sub}` : ""}`), h("div", { class: "pre" }, l.text || h("span", { class: "muted" }, "(시간만)"))))) : h("div", { class: "muted small" }, "기록 없음"));
  }) : h("div", { class: "muted" }, "담당자가 없습니다."));
}
// 0.7.3: PPT 내보내기 — 연구소 표준용지 한 장 (넘치면 유첨 장). 고른 항목은 사람마다 기억 (기본 = 전부)
function pptDialog(i) {
  const off = new Set(getPref("pptOff", []));
  const ck = (key, label, sub, on = true) => { const c = h("input", { type: "checkbox", checked: !off.has(key) }); c.dataset.k = key; return h("label", { class: "chk" + (on ? "" : " dim") }, c, " ", label, sub ? h("span", { class: "muted small" }, " " + sub) : ""); };
  const its = i.items || {};
  const boxes = IBOX.map(([k]) => {
    const head = ck(k, h("b", {}, boxTitle(k)));
    const has = id => !!String(its[id] || "").replace(/[-–—_·•.,~\s]/g, "");   // "-"만 적은 것도 비어 있음 (PPT에서 빠짐)
    const rows = tplItems(k).map(it => ck(it.id, `${it.code} ${it.label}`, has(it.id) ? "" : "(비어 있음)", has(it.id)));
    for (const d of tplDeleted(k)) if (its[d.id]) rows.push(ck(d.id, `삭제된 항목 · ${d.label}`, ""));
    const sub = h("div", { class: "ppt-items" }, rows);
    const hc = head.querySelector("input"); const sync = () => sub.classList.toggle("off", !hc.checked); hc.addEventListener("change", sync); sync();
    return h("div", { class: "ppt-box" }, head, sub);
  });
  const hasOld = IBOX.some(([k]) => i[k]);
  const body = h("div", { class: "ppt-dlg" },
    h("div", { class: "help" }, "체크한 내용만 슬라이드에 들어갑니다. 비어 있거나 "-"만 적힌 항목은 줄째 빠지고, 칸 전체가 비면 '-'로 나옵니다. 글이 많으면 글자를 줄이고(항목 제목 9.5pt · 내용 8.5pt까지), 그래도 넘치면 유첨 장이 붙습니다."),
    h("div", { class: "row", style: "gap:18px;flex-wrap:wrap" }, ck("info", "기본 정보", "(발생처 · 발생일 · 담당 · Target · 단계 · 지연 사유)"), ck("image", "첨부 이미지", i.has_image ? "" : "(없음)", !!i.has_image), ck("old", "이전 기록", hasOld ? "(예전 4칸 글)" : "(없음)", hasOld)),
    h("div", { class: "ppt-grid" }, boxes),
    h("div", { class: "row", style: "margin-top:6px" }, h("button", { class: "btn sm", onclick: () => body.querySelectorAll("input[type=checkbox]").forEach(c => { c.checked = true; c.dispatchEvent(new Event("change")); }) }, "모두 선택")));
  modal(`${i.no} PPT 내보내기`, body, [{ text: "내려받기", cls: "pri", fn: async () => {
    const offNow = [...body.querySelectorAll("input[type=checkbox]")].filter(c => !c.checked).map(c => c.dataset.k);
    setPref("pptOff", offNow);
    const r = await fetch(`/api/issues/${i.id}/pptx`, { method: "POST", headers: { "content-type": "application/json", "x-req": "1" }, body: JSON.stringify({ info: !offNow.includes("info"), image: !offNow.includes("image"), old: !offNow.includes("old"), off: offNow.filter(k => !["info", "image", "old"].includes(k)) }) });
    if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d.error || `오류 ${r.status}`); }
    const blob = await r.blob();
    const cd = r.headers.get("content-disposition") || ""; const m = cd.match(/filename\*=UTF-8''([^;]+)/);
    const a = h("a", { href: URL.createObjectURL(blob), download: m ? decodeURIComponent(m[1]) : `${i.no}.pptx` }); document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    toast("PPT를 내려받았습니다");
  } }], { cls: "ppt", noDirty: true });
}
// 0.6.0: 이슈 창 — 왼쪽 이슈 정보(번호 ~ 부2 · 첨부 이미지), 오른쪽 진행 현황 4칸
async function issueBoard(i0, after) {
  const i = await api("GET", `/api/issues/${i0.id}`);
  const can = i.canManage;
  let changed = false, has = i.has_image, at = i.image_at;
  const areas = {}, items = {};   // areas = 칸의 이전 기록(예전 4칸 글) · items = 템플릿 항목
  i.items = i.items || {};
  const dirty = () => IBOX.some(([k]) => areas[k] && areas[k].value !== (i[k] || "")) || Object.entries(items).some(([c, ta]) => ta.value !== (i.items[c] || ""));
  const tas = [];
  const mkTa = (v, ph) => { const ta = h("textarea", { readOnly: !can, placeholder: can ? ph : "", spellcheck: "false", rows: 1 }, v || ""); ta.addEventListener("input", () => grow(ta)); tas.push(ta); return ta; };
  const boxes = IBOX.map(([k, , ask, cls, ic], n) => {
    const t = boxTitle(k);
    const mt = i.box_meta?.[k];
    const rows = tplItems(k).map(it => { const ta = mkTa(i.items[it.id], it.hint || (can ? "내용을 입력하세요" : "")); items[it.id] = ta;
      return h("div", { class: "iitem" + (i.items[it.id] ? " has" : "") }, h("label", { class: "iitem-lb" }, h("span", { class: "iitem-no" }, it.code + "."), " ", it.label), ta); });
    // 기준정보에서 지운 항목이라도 글이 있으면 보여 줌 (비우고 저장하면 사라짐)
    for (const d of tplDeleted(k)) if (i.items[d.id]) { const ta = mkTa(i.items[d.id], ""); items[d.id] = ta;
      rows.push(h("div", { class: "iitem old" }, h("label", { class: "iitem-lb" }, `삭제된 항목 · ${d.label}`, h("span", { class: "muted small", style: "font-weight:400" }, can ? " · 다른 항목으로 옮겨 적은 뒤 비우고 저장하면 사라집니다" : "")), ta)); }
    let old = "";
    if (i[k]) { const ta = mkTa(i[k], ""); areas[k] = ta;   // 예전 4칸 글: 항목으로 옮겨 적고 비우면 사라짐
      old = h("div", { class: "iitem old" }, h("label", { class: "iitem-lb" }, "이전 기록", h("span", { class: "muted small", style: "font-weight:400" }, can ? " · 위 항목으로 옮겨 적은 뒤 비우고 저장하면 사라집니다" : "")), ta); }
    return h("section", { class: "ibox " + cls }, h("div", { class: "ibox-hd" }, h("span", { class: "ibox-no" }, n + 1), h("span", { class: "ibox-ic", html: ic }), h("b", {}, t), h("span", { class: "ibox-q" }, ask), h("div", { class: "spacer" }),
      mt?.at ? h("span", { class: "ibox-at", title: `마지막 수정 ${mt.at} · ${mt.by}` }, `${Number(mt.at.slice(5, 7))}/${Number(mt.at.slice(8, 10))} ${String(mt.by).split(" ")[0]}`) : ""), h("div", { class: "ibox-body" }, ...rows, old));
  });
  const kv = (k, v) => h("div", { class: "ikv" }, h("span", {}, k), h("div", {}, v));
  const file = h("input", { type: "file", accept: "image/png,image/jpeg,image/webp,image/gif", hidden: true });
  const imgBox = h("div", { class: "iimg" });
  const upload = async f => {
    if (!can) return toast("이미지는 PL · 팀장만 올릴 수 있습니다", true);
    if (!f || !String(f.type).startsWith("image/")) return toast("이미지 파일(PNG · JPG · WEBP · GIF)만 올릴 수 있습니다", true);
    if (has && !(await confirmBox("이미 있는 이미지를 새 이미지로 바꿉니다.\n이전 이미지는 지워지고 되돌릴 수 없습니다."))) return;
    try {
      const d = await putImage(i.id, f);
      has = true; at = d.image_at; changed = true; drawImg(); toast("이미지를 올렸습니다");
    } catch (e) { toast(e.message, true); }
  };
  file.addEventListener("change", () => { const f = file.files[0]; file.value = ""; if (f) upload(f); });
  const drawImg = () => imgBox.replaceChildren(
    h("div", { class: "iimg-hd" }, h("b", {}, "첨부 이미지"), h("div", { class: "spacer" }),
      can && has ? h("button", { class: "btn sm", onclick: () => file.click() }, "바꾸기") : "",
      can && has ? h("button", { class: "btn sm danger", onclick: async () => { if (!(await confirmBox("첨부 이미지를 지웁니다. 되돌릴 수 없습니다."))) return; try { await api("DELETE", `/api/issues/${i.id}/image`); has = false; at = ""; changed = true; drawImg(); toast("이미지를 지웠습니다"); } catch (e) { toast(e.message, true); } } }, "지우기") : ""),
    has ? h("img", { class: "iimg-th", src: imgUrl(i, at), alt: "첨부 이미지", title: "눌러서 크게 보기", onclick: () => imageView(i, at) })
      : h("div", { class: "iimg-drop" + (can ? "" : " ro"), onclick: can ? () => file.click() : null }, can ? [h("div", {}, "이미지를 여기에 끌어다 놓거나"), h("div", {}, h("b", {}, "Ctrl + V"), " 로 붙여넣기"), h("div", { class: "muted small" }, "눌러서 파일 고르기 · 이슈당 한 장")] : "첨부 이미지가 없습니다"),
    can && has ? h("div", { class: "muted small", style: "margin-top:4px" }, "새 이미지를 끌어다 놓거나 Ctrl + V 로 바꿀 수 있습니다") : "", file);
  drawImg();
  const side = h("aside", { class: "iside" },
    kv("번호", h("b", { class: "ino" }, noLink(i))), kv("모델", `${i.model || "-"}${i.part ? ` (${i.part})` : ""}`), kv("발생처", i.source || "-"), kv("이슈명", h("b", {}, i.title)),
    ...["정", "부1", "부2"].map(r => { const m = i.members.find(x => x.role === r); return kv(r, m ? [nameTag(m.name), m.duty ? h("div", { class: "small muted pre" }, m.duty) : ""] : h("span", { class: "muted" }, "-")); }),
    kv("발생일", i.occurred || "-"), kv("Target", [i.target || "-", " ", badge(i.sched.cls, i.sched.text)]), kv("단계", `${M.stages[(i.stage || 1) - 1] || ""} · ${Math.round(i.progress * 100)}%`),
    i.delay_reason || i.needDelay ? kv("지연 사유", i.needDelay ? badge("late", "입력 필요") : h("div", { class: "pre small" }, i.delay_reason)) : "",
    imgBox,
    // 0.8.4: 하위 업무 (누르면 그 업무 · 관리하는 사람은 [+ 하위 업무 지정])
    h("div", { class: "isubs" }, h("div", { class: "row" }, h("b", {}, `하위 업무 (${(i.subs || []).length})`), h("div", { class: "spacer" }),
        i.canManage && !i.hidden && !(i.done || i.stage === 6) ? h("button", { class: "btn sm", onclick: () => { if (dirty()) return toast("칸에 쓴 내용을 먼저 저장해 주세요", true); close(); location.hash = `#/assign/issue/${i.id}`; } }, "+ 하위 업무 지정") : ""),
      (i.subs || []).length ? h("table", { class: "isub-t small" }, h("tbody", {}, i.subs.map(sb => h("tr", { class: "click", title: "눌러서 업무 보기", onclick: () => taskModal({ id: sb.id }, false, after) },
        h("td", {}, sb.title), h("td", { class: "nowrap" }, sb.uname), h("td", { class: "nowrap" }, sb.target || "-"),
        h("td", { class: "nowrap c" }, sb.done || sb.progress === 100 ? badge("done", "완료") : `${sb.progress ?? 0}%`), h("td", { class: "num nowrap" }, fmtH(sb.h) + "h")))))
        : h("div", { class: "muted small" }, i.canManage ? "업무 지정에서 '이슈 하위 업무'로 내려 줄 수 있습니다" : "없음")),
    h("div", { class: "row iside-btns" },
      can ? h("button", { class: "btn sm", onclick: async () => { if (dirty()) return toast("칸에 쓴 내용을 먼저 저장해 주세요", true); close(); await issueForm(i, after); } }, "정보 · 담당 고치기") : "",
      h("button", { class: "btn sm", onclick: () => { if (dirty()) return toast("칸에 쓴 내용을 먼저 저장해 주세요", true); pptDialog(i); } }, "PPT 내보내기"),
      h("button", { class: "btn sm", onclick: () => modal(`${i.no} 담당별 투입 · 한 일 (${fmtH(i.hours.reduce((a, x) => a + x.h, 0))}h)`, issueActivity(i), []) }, "담당별 투입 · 한 일")));
  const body = h("div", { class: "iboard" }, side, h("div", { class: "ibox-grid" }, boxes));
  const top = () => !!topBg()?.contains(body);
  const onPaste = e => { if (!top() || !can) return; const f = clipImage(e.clipboardData); if (f) { e.preventDefault(); upload(f); } else if (!editableTarget(e)) toast(NO_IMG, true); };
  document.addEventListener("paste", onPaste);
  const btns = can ? [{ text: "저장", cls: "pri", fn: async () => {
    const b = {}, its = {};
    for (const [k] of IBOX) if (areas[k] && areas[k].value !== (i[k] || "")) b[k] = areas[k].value;
    for (const [c, ta] of Object.entries(items)) if (ta.value !== (i.items[c] || "")) its[c] = ta.value;
    if (Object.keys(its).length) b.items = its;
    if (Object.keys(b).length) { const r = await api("PUT", `/api/issues/${i.id}`, b); for (const k in b) if (k !== "items") i[k] = b[k]; i.items = r.items || i.items; changed = true; toast("저장했습니다"); }
  } }] : [];
  const close = modal([h("b", { class: "ino" }, noLink(i)), h("span", {}, i.title), badge(i.sched.cls, i.sched.text), i.hidden ? badge("warn", "삭제됨") : "", h("span", { class: "muted small", style: "font-weight:400" }, can ? "진행 현황은 PL · 팀장 · 마스터가 씁니다" : "보기 전용")], body, btns,
    { cls: "wide board", noBgClose: can, beforeClose: async () => !dirty() || confirmBox("저장하지 않은 내용이 있습니다.\n저장하지 않고 닫을까요?"), onClose: () => { document.removeEventListener("paste", onPaste); if (changed) Promise.resolve(after?.()).catch(() => {}); } });
  // 0.7.2: 창 크기 — 처음엔 화면에 맞게 크게, 오른쪽 아래 모서리로 조절, 조절한 크기는 사람별로 기억
  const box = body.closest(".modal");
  const sz = getPref("boardSize", null);
  if (sz?.w && sz?.h) { box.style.width = Math.min(sz.w, innerWidth - 16) + "px"; box.style.height = Math.min(sz.h, innerHeight - 16) + "px"; }
  requestAnimationFrame(() => tas.forEach(grow));
  let szT = 0, first = true;
  new ResizeObserver(() => { if (first) { first = false; return; } clearTimeout(szT); szT = setTimeout(() => { if (box.isConnected && box.style.width) setPref("boardSize", { w: Math.round(box.offsetWidth), h: Math.round(box.offsetHeight) }); }, 400); }).observe(box);
  box.addEventListener("mouseup", () => { if (!box.style.width && (box.offsetWidth !== box.__w0 || box.offsetHeight !== box.__h0)) setPref("boardSize", { w: box.offsetWidth, h: box.offsetHeight }); });
  requestAnimationFrame(() => { box.__w0 = box.offsetWidth; box.__h0 = box.offsetHeight; });
  // 끌어다 놓기 (창 어디든)
  let dragN = 0;
  box.addEventListener("dragenter", e => { if (!can || !e.dataTransfer?.types?.includes("Files")) return; e.preventDefault(); dragN++; imgBox.classList.add("drag"); });
  box.addEventListener("dragover", e => { if (can && e.dataTransfer?.types?.includes("Files")) e.preventDefault(); });
  box.addEventListener("dragleave", () => { dragN = Math.max(0, dragN - 1); if (!dragN) imgBox.classList.remove("drag"); });
  box.addEventListener("drop", e => { if (!can) return; e.preventDefault(); dragN = 0; imgBox.classList.remove("drag"); const f = clipImage(e.dataTransfer); if (f) upload(f); else toast("이미지 파일만 올릴 수 있습니다", true); });
}
function issueModal(i0, after) { return i0 ? issueBoard(i0, after) : issueForm(null, after); }
// 새 이슈 등록 · 이슈 정보(모델 · 이슈명 · 일정 · 단계 · 담당 · 지연 사유) 고치기
async function issueForm(i0, after) {
  const isNew = !i0;
  const i = isNew ? { stage: 1, members: [], logs: [], hours: [], canManage: true, source: "내부", occurred: M.today } : (i0.logs ? i0 : await api("GET", `/api/issues/${i0.id}`));
  const can = i.canManage;
  const part = M.perms.admin ? "" : M.perms.plPart;
  const model = sel([["", "모델 선택"], ...modelsFor(part).concat(i.model_id && !modelsFor(part).some(m => m.id === i.model_id) ? M.models.filter(m => m.id === i.model_id) : []).map(m => [m.id, `${m.name} (${m.part})`])], i.model_id, { disabled: !can });
  const title = h("input", { value: i.title || "", disabled: !can });
  const source = sel(["", "내부", "고객", "기타"], i.source, { disabled: !can });
  const occ = dateInput(i.occurred, { disabled: !can }), tgt = dateInput(i.target, { disabled: !can });
  const stage = sel(M.stages.map((s, k) => [k + 1, s]), i.stage, { disabled: !can });
  const delay = h("textarea", { disabled: !can, placeholder: "목표일이 지났는데 끝나지 않은 이유" }, i.delay_reason || "");
  const note = h("textarea", { disabled: !can }, i.note || "");
  const imp = sel(["", "상", "중", "하"], i.importance, { disabled: !can });
  const people = assignable();
  const memRows = ["정", "부1", "부2"].map(role => {
    const m = i.members.find(x => x.role === role) || {};
    const s = sel([["", "-"], ...people.map(u => [u.id, `${u.name} (${u.part}${u.role === "pl" ? " · PL" : ""})`])], m.user_id, { disabled: !can });
    const duty = h("textarea", { class: "inp", rows: 2, placeholder: `${role} 담당이 할 일 (담당자 '내 이슈'에 그대로 보임)`, disabled: !can }, m.duty || "");
    const cat = sel([["", "업무 분류"], ...M.categories.map(c => [c.name, c.name])], m.category, { disabled: !can, class: "inp" });
    return { role, s, duty, cat, el: h("div", { class: "mem" }, h("b", {}, role), s, duty, cat) };
  });
  // 0.7.2: 등록 · 수정 창에서도 이미지 (붙여넣기 Ctrl+V · 끌어다 놓기 · 파일 고르기) — 저장할 때 같이 올라감
  let pend = null, pendUrl = "";
  const imgArea = h("div", { class: "iimg form-img" });
  const pick = h("input", { type: "file", accept: "image/*", hidden: true });
  pick.addEventListener("change", () => { const f = pick.files[0]; pick.value = ""; if (f) setPend(f); });
  const drawImg = () => imgArea.replaceChildren(pick, ...[].concat(
    pend ? [h("img", { class: "iimg-th", src: pendUrl, alt: "새 첨부 이미지" }), h("div", { class: "row", style: "margin-top:4px" }, h("span", { class: "small" }, i.has_image ? "저장하면 이 이미지로 바뀝니다" : "저장하면 같이 올라갑니다"), h("div", { class: "spacer" }), h("button", { class: "btn sm", onclick: () => setPend(null) }, "빼기"))]
      : !isNew && i.has_image ? [h("img", { class: "iimg-th", src: imgUrl(i), alt: "첨부 이미지", onclick: () => imageView(i) }), h("div", { class: "muted small", style: "margin-top:4px" }, "새 이미지를 Ctrl + V · 끌어다 놓기 · ", h("button", { class: "link2", onclick: () => pick.click() }, "파일 고르기"), " 하면 바뀝니다")]
      : h("div", { class: "iimg-drop", onclick: () => pick.click() }, h("div", {}, "이미지를 여기에 끌어다 놓거나 ", h("b", {}, "Ctrl + V"), " 로 붙여넣기"), h("div", { class: "muted small" }, "눌러서 파일 고르기 · 이슈당 한 장"))));
  function setPend(f) { if (pendUrl) URL.revokeObjectURL(pendUrl); pend = f; pendUrl = f ? URL.createObjectURL(f) : ""; drawImg(); if (f) toast("이미지를 넣었습니다 · 저장하면 올라갑니다"); }
  drawImg();
  const form = h("div", { class: "form" }, ...field("번호", h("b", {}, i.no || "(저장하면 자동)")), ...field("모델", model), ...field("이슈명", title), ...field("발생처", source), ...field("발생일", occ), ...field("Target", tgt),
    ...field("단계 (PL)", stage), ...field("중요도", imp),
    h("label", { class: "full" }, "담당 · 할 일 (PL이 지정 → 각 담당자의 '내 이슈'에 할 일이 보임)"), h("div", { class: "full" }, memRows.map(r => r.el)),
    ...field("지연 사유" + (i.sched?.cls === "late" ? " ⚠" : ""), delay), ...field("비고", note),
    i.plAssigned?.length ? h("div", { class: "full help warn" }, `PL(${i.plAssigned.join(", ")})이 담당으로 되어 있습니다. 재지정이 필요한지 확인해 주세요.`) : "",
    can ? h("label", { class: "full" }, "첨부 이미지") : "", can ? h("div", { class: "full" }, imgArea) : "",
    h("div", { class: "full small muted" }, isNew ? "진행 현황 4칸(현상 진단 · 원인 규명 · 대책 수립 · 검증 적용)은 등록한 뒤 이슈를 눌러 씁니다." : "진행 현황 4칸은 이슈를 누르면 열리는 창에서 고칩니다."));
  const body = form;
  const btns = [];
  const top = () => !!topBg()?.contains(form);
  const onPaste = e => { if (!top() || !can) return; const f = clipImage(e.clipboardData); if (f) { e.preventDefault(); setPend(f); } else if (!editableTarget(e)) toast(NO_IMG, true); };
  if (can) document.addEventListener("paste", onPaste);
  if (can) btns.push({ text: "저장", cls: "pri", fn: async () => {
    const members = memRows.map(r => ({ role: r.role, user_id: r.s.value ? Number(r.s.value) : null, duty: r.duty.value, category: r.cat.value })).filter(x => x.user_id);
    const pls = members.filter(x => isPLUser(x.user_id));
    let confirm_pl = false;
    if (pls.length) {
      const wasSame = pls.every(x => i.members.some(o => o.user_id === x.user_id && o.role === x.role));
      if (!wasSame) { if (!(await confirmBox(pls.map(x => `${x.role}이(가) PL입니다 (${userName(x.user_id)}).`).join("\n") + "\n정말 입력하시겠습니까?"))) return false; }
      confirm_pl = true;
    }
    const b = { model_id: Number(model.value) || null, title: title.value, source: source.value, occurred: occ.value, target: tgt.value, stage: Number(stage.value), delay_reason: delay.value, note: note.value, importance: imp.value, members, confirm_pl };
    let id = i.id, msg;
    if (isNew) { const r = await api("POST", "/api/issues", b); id = r.id; msg = `${r.no} 등록했습니다`; }
    else { await api("PUT", `/api/issues/${i.id}`, b); msg = "저장했습니다"; }
    if (pend) { try { await putImage(id, pend); msg += " (이미지 포함)"; } catch (e) { toast(`${msg} · 이미지는 못 올렸습니다: ${e.message}`, true); await after(); return; } }
    toast(msg);
    await after();
  } });
  if (can && !isNew) btns.unshift(i.hidden
    ? { text: "되살리기", fn: async () => { await api("POST", `/api/issues/${i.id}/hide`, { hidden: false }); toast("되살렸습니다"); await after(); } }
    : { text: "삭제 (숨김)", cls: "danger", fn: async () => {
      const reason = await promptBox("삭제 사유", "예: 중복 등록, 잘못 만든 이슈"); if (!reason) return false;
      await api("POST", `/api/issues/${i.id}/hide`, { hidden: true, reason }); toast("숨겼습니다 (기록과 시간은 남음)"); await after(); } });
  modal(isNew ? "새 이슈 등록" : `${i.no} 정보 · 담당 고치기`, body, btns, { modeless: true, onClose: () => { document.removeEventListener("paste", onPaste); if (pendUrl) URL.revokeObjectURL(pendUrl); } });
  // 끌어다 놓기
  if (can) { imgArea.addEventListener("dragover", e => { if (e.dataTransfer?.types?.includes("Files")) { e.preventDefault(); imgArea.classList.add("drag"); } });
    imgArea.addEventListener("dragleave", () => imgArea.classList.remove("drag"));
    imgArea.addEventListener("drop", e => { e.preventDefault(); imgArea.classList.remove("drag"); const f = clipImage(e.dataTransfer); if (f) setPend(f); else toast("이미지 파일만 올릴 수 있습니다", true); }); }
}
function promptBox(title, ph) {
  return new Promise(res => { const inp = h("input", { class: "inp", placeholder: ph }); let ok = false;
    const close = modal(title, inp, [{ text: "확인", cls: "pri", fn: () => { if (!inp.value.trim()) { toast("내용을 적어 주세요", true); return false; } ok = true; res(inp.value.trim()); } }]);
    const obs = new MutationObserver(() => { if (!inp.isConnected) { obs.disconnect(); if (!ok) res(""); } }); obs.observe(document.body, { childList: true });
    setTimeout(() => inp.focus(), 50); });
}

// ── 요청하기 · 받은 요청 ──
function requestModal(toId) {
  const T = M.reqTargets || [];
  if (!T.length) return toast("요청을 보낼 사람이 없습니다", true);
  const rk = { pl: "PL", master: "마스터", lead: "팀장", exec: "임원" };
  let pick = toId || T[0].id;
  const btns = h("div", { class: "seg req-to" });
  const draw = () => btns.replaceChildren(...T.map(u => h("button", { type: "button", class: u.id === pick ? "on" : "", onclick: () => { pick = u.id; draw(); } }, `${rk[u.role]} · ${u.name.split(" ")[0]}`)));
  draw();
  const txt = h("textarea", { class: "inp", rows: 6, placeholder: "요청 내용 (예: 11/12 이슈 26-017 회의 일정 조율 부탁드립니다 / 모델 목록에 ○○ 추가 요청)" });
  modal("요청하기", h("div", { class: "form" }, ...field("받는 사람", btns), ...field("요청 내용", txt)),
    [{ text: "보내기", cls: "pri", fn: async () => { await api("POST", "/api/requests", { to_id: pick, text: txt.value }); toast("요청을 보냈습니다 · '요청' 메뉴에서 처리 상태를 볼 수 있습니다"); } }]);
  setTimeout(() => txt.focus(), 50);
}
// ── 0.7.0: 공지 ── 마스터 · 팀장이 전체 · 파트 · 개인에게 보냄 (받은 사람 화면 가운데 팝업) · 지난 공지 보기
function noticeForm(draft, after) {
  const title = h("input", { value: draft?.title || "", maxLength: 100, placeholder: "제목 (예: 11/20(금) 업무관리 입력 마감 안내)" });
  const body = h("textarea", { rows: draft ? 9 : 6, maxLength: 2000, placeholder: "핵심만 간단히 적어 주세요" }, draft?.body || "");
  const people = M.users.filter(u => u.active && !u.gone);
  const parts = M.parts.filter(p => people.some(u => u.part === p));
  let mode = "all";
  const pchk = parts.map(p => ({ p, el: h("input", { type: "checkbox" }) }));
  const uchk = people.map(u => ({ u, el: h("input", { type: "checkbox" }) }));
  const boxP = h("div", { class: "picks" }, pchk.map(c => h("label", { class: "pick" }, c.el, " ", c.p, h("small", { class: "muted" }, ` ${people.filter(u => u.part === c.p).length}명`))));
  const boxU = h("div", {}, [...parts, ""].map(p => { const us = uchk.filter(c => (c.u.part || "") === p || (p === "" && !parts.includes(c.u.part))); return us.length ? h("div", { class: "picks", style: "margin-bottom:4px" }, h("small", { class: "muted", style: "min-width:76px" }, p || "기타"), us.map(c => h("label", { class: "pick" }, c.el, " ", c.u.name))) : ""; }));
  const cnt = h("span", { class: "muted small" });
  const tgBox = h("div");
  const count = () => { const n = mode === "all" ? people.length : mode === "parts" ? people.filter(u => pchk.some(c => c.el.checked && c.p === u.part)).length : uchk.filter(c => c.el.checked).length; cnt.textContent = `받는 사람 ${n}명`; };
  const seg = h("div", { class: "seg" });
  const draw = () => { seg.replaceChildren(...[["all", "전체"], ["parts", "파트별"], ["users", "개인별"]].map(([k, t]) => h("button", { class: mode === k ? "on" : "", onclick: () => { mode = k; draw(); } }, t)));
    tgBox.replaceChildren(mode === "parts" ? boxP : mode === "users" ? boxU : h("div", { class: "muted small" }, "지금 근무 중인 모든 사람에게 보냅니다.")); count(); };
  boxP.addEventListener("change", count); boxU.addEventListener("change", count); draw();
  const form = h("div", { class: "form" }, draft ? h("div", { class: "full help" }, "버전 공지 초안입니다. 문구를 고친 뒤 [배포]하면 받는 사람 화면 가운데 팝업으로 뜹니다. 배포 전에는 마스터에게만 보입니다.") : "",
    ...field("제목", title), ...field("내용", body), ...field("받는 사람", h("div", {}, h("div", { class: "row", style: "margin-bottom:8px" }, seg, cnt), tgBox)));
  modal(draft ? "버전 공지 배포" : "공지 쓰기", form, [{ text: draft ? "배포" : "보내기", cls: "pri", fn: async () => {
    const target = mode === "all" ? { all: true } : mode === "parts" ? { parts: pchk.filter(c => c.el.checked).map(c => c.p) } : { users: uchk.filter(c => c.el.checked).map(c => c.u.id) };
    const r = await api("POST", "/api/notices", { title: title.value, body: body.value, target, draft_id: draft?.id });
    toast(`${r.sent}명에게 ${draft ? "배포" : "보냈"}${draft ? "했습니다" : "습니다"} (${r.label.split(":")[0]})`); await after();
  } }], { noBgClose: true });
}
async function pageNotices() {
  const d = await api("GET", "/api/notices");
  const item = n => h("div", { class: "card notice" + (n.kind === "버전" ? " ver" : "") },
    h("div", { class: "row" }, h("span", { class: "pop-ic" }, n.kind === "버전" ? "⬆" : "📢"), h("b", { class: "nt-ttl" }, n.title), n.kind === "버전" ? badge("", "업데이트 안내") : "", h("div", { class: "spacer" }),
      h("span", { class: "muted small" }, `${n.from_name || ""} · ${(n.sent_at || n.created || "").slice(0, 16)}`),
      n.canDel ? h("button", { class: "btn sm danger", style: "margin-left:8px", onclick: async () => { if (!(await confirmBox(`'${n.title}' 공지를 지웁니다.\n받은 사람 목록에서도 사라집니다. (마스터가 '지운 공지'에서 되살릴 수 있습니다)`))) return; try { await api("DELETE", `/api/notices/${n.id}`); toast("공지를 지웠습니다"); pageNotices(); } catch (e) { toast(e.message, true); } } }, "삭제") : ""),
    n.body ? h("div", { class: "pre nt-body" }, n.body) : "",
    d.canSend && n.target_label ? h("div", { class: "muted small", style: "margin-top:6px" }, `받는 사람: ${n.target_label.length > 90 ? n.target_label.slice(0, 90) + "…" : n.target_label} (${n.recv_n}명)`) : "");
  const draft = n => h("div", { class: "card notice draft" },
    h("div", { class: "row" }, badge("warn", "초안 · 아직 배포 전"), h("b", { class: "nt-ttl" }, n.title), h("div", { class: "spacer" }),
      h("button", { class: "btn pri sm", onclick: () => noticeForm(n, pageNotices) }, "고쳐서 배포"),
      h("button", { class: "btn sm danger", onclick: async () => { if (!(await confirmBox("이 초안을 버립니다. 팀원에게는 이번 버전 안내가 가지 않습니다."))) return; try { await api("DELETE", `/api/notices/${n.id}`); toast("초안을 버렸습니다"); pageNotices(); } catch (e) { toast(e.message, true); } } }, "버리기")),
    h("div", { class: "pre nt-body" }, n.body));
  // 0.8.6: 30일 지난 업데이트 안내는 접어 둠
  const cut = addDays(M.today, -30), isOld = n => n.kind === "버전" && (n.sent_at || n.created || "").slice(0, 10) < cut;
  const main = d.list.filter(n => !isOld(n)), oldVer = d.list.filter(isOld);
  app().replaceChildren(h("div", { class: "row page-hd" }, h("h1", {}, "공지", h("span", { class: "sub" }, d.canSend ? `보낸 공지 전체 ${d.list.length}건` : `받은 공지 ${d.list.length}건`)), h("div", { class: "spacer" }),
      d.canSend ? h("button", { class: "btn pri", onclick: () => noticeForm(null, pageNotices) }, "+ 공지 쓰기") : ""),
    h("div", { class: "help" }, d.canSend ? "공지는 마스터 · 팀장이 전체 · 파트별 · 개인별로 보냅니다. 받는 사람 화면 가운데에 팝업으로 뜨고 '확인'을 눌러야 닫힙니다. 보낸 공지는 여기에 남고, 보낸 사람 · 마스터가 [삭제]로 지울 수 있습니다." : "받은 공지가 여기에 계속 남습니다."),
    ...d.drafts.map(draft),
    ...(main.length ? main.map(item) : [h("div", { class: "card muted" }, "공지가 없습니다.")]),
    oldVer.length ? foldable("nt-oldver", `지난 업데이트 안내 (${oldVer.length}) · 30일 지남`, oldVer.map(item), false) : "",
    (d.deleted || []).length ? foldable("nt-del", `지운 공지 (${d.deleted.length}) · 마스터만 보임`, d.deleted.map(n => h("div", { class: "card notice", style: "opacity:.75" }, h("div", { class: "row" }, h("b", {}, n.title), h("span", { class: "muted small", style: "margin-left:8px" }, `${n.from_name || ""} · ${(n.sent_at || "").slice(0, 10)} 보냄 · ${(n.deleted_at || "").slice(0, 10)} ${n.del_name || ""} 지움`), h("div", { class: "spacer" }),
      h("button", { class: "btn sm", onclick: async () => { try { await api("POST", `/api/notices/${n.id}/restore`); toast("되살렸습니다"); pageNotices(); } catch (e) { toast(e.message, true); } } }, "되살리기")))), false) : "");
}
async function pageRequests() {
  const box = sessionStorage.getItem("rbox") || "in";
  const list = await api("GET", `/api/requests?box=${box}`);
  M.reqPending = box === "in" ? list.filter(r => r.status === "대기").length : M.reqPending; buildNav();
  const tab = (k, t) => h("button", { class: box === k ? "on" : "", onclick: () => { sessionStorage.setItem("rbox", k); pageRequests(); } }, t);
  const stCls = { 대기: "soon", 확인: "role", 완료: "done" };
  const card = r => {
    const mineIn = box === "in";
    const reply = h("textarea", { class: "inp", rows: 2, placeholder: "답변 (선택)" }, r.reply || "");
    const act = st => async () => { try { await api("PUT", `/api/requests/${r.id}`, { status: st, reply: reply.value }); toast(`'${st}'(으)로 바꿨습니다`); pageRequests(); } catch (e) { toast(e.message, true); } };
    return h("div", { class: "card req" + (r.status === "완료" ? " done" : "") },
      h("div", { class: "row" }, badge(stCls[r.status], r.status), h("b", {}, mineIn ? `${r.from_name} → 나` : `나 → ${r.to_name}`), h("span", { class: "muted small" }, r.created.slice(0, 16)), h("div", { class: "spacer" }),
        h("button", { class: "btn sm", onclick: async () => { await api("PUT", `/api/requests/${r.id}`, { hide: true }); pageRequests(); } }, "목록에서 숨기기")),
      h("div", { class: "req-txt" }, h("div", { class: "pre", style: "margin:8px 0;flex:1" }, r.text), copyBtn(r.text)),
      mineIn ? h("div", {}, reply, h("div", { class: "row", style: "margin-top:6px" }, h("button", { class: "btn sm", onclick: act("확인") }, "확인함"), h("button", { class: "btn sm pri", onclick: act("완료") }, "완료"), r.status !== "대기" ? h("button", { class: "btn sm", onclick: act("대기") }, "대기로 되돌리기") : ""))
        : (r.reply ? h("div", { class: "duty" }, h("b", {}, `답변 · ${r.updated.slice(0, 16)}`), h("div", { class: "pre" }, r.reply)) : ""));
  };
  const open = list.filter(r => r.status !== "완료"), done = list.filter(r => r.status === "완료");
  app().replaceChildren(h("div", { class: "row page-hd" }, h("h1", {}, "요청"), h("div", { class: "spacer" }), (M.reqTargets || []).length ? h("button", { class: "btn pri", onclick: () => requestModal() }, "✉ 요청하기") : ""),
    h("div", { class: "tabs" }, tab("in", `받은 요청${M.reqPending ? ` (${M.reqPending})` : ""}`), tab("out", "보낸 요청")),
    ...(open.length ? open.map(card) : [h("div", { class: "card muted" }, box === "in" ? "처리할 요청이 없습니다." : "보낸 요청이 없습니다.")]),
    done.length ? foldable("req-done-" + box, `완료 (${done.length})`, done.map(card), false) : "");
}

// ── 0.8.5: 팀장 · 임원 내 업무 — 탭 [내 업무] [받은 업무] [내가 준 업무] · 시간 없이 진행률 · 진척 기록 ──
async function pageLeadWork(tab0, vuid = 0) {
  // 0.8.5.1: vuid = 다른 팀장 · 임원 업무 보기 (사람별에서 · 보기 전용)
  const view = !!vuid && vuid !== M.user.id, vu = view ? M.users.find(u => u.id === vuid) : null;
  const d = await api("GET", "/api/mywork" + (view ? "?uid=" + vuid : ""));
  if (!view) dotSeen("me");
  const tab = ["mine", "recv", "given"].includes(tab0) ? tab0 : view ? "mine" : getPref("lwTab", "mine");
  const fin = t => !!t.done || t.progress === 100;
  const wkEnd = (() => { const x = new Date(M.today + "T00:00:00"); x.setDate(x.getDate() + (7 - (x.getDay() || 7))); return x.toISOString().slice(0, 10); })();
  const own = [...d.mine, ...d.recv].filter(t => !fin(t));
  const late = own.filter(t => t.target && t.target < M.today).length, week = own.filter(t => t.target && t.target >= M.today && t.target <= wkEnd).length;
  const gDone = d.given.filter(fin).length;
  const card = (lb, v, cls = "") => h("div", { class: "card stat" }, h("div", { class: "k" }, lb), h("div", { class: "v" + (cls ? " " + cls : "") }, v));
  const prog = t => h("div", { class: "row", style: "gap:6px" }, `${t.progress ?? 0}%`, h("div", { class: "bar" }, h("i", { style: `width:${t.progress || 0}%` })));
  const state = t => fin(t) ? badge("done", `완료 ${t.done || ""}`.trim()) : badge(t.sched.cls, t.sched.text);
  const imp = t => t.importance === "상" ? badge("late", "상") : t.importance ? h("span", { class: "muted small" }, t.importance) : "";
  const reload = () => pageLeadWork(tab, vuid);
  const ttl = t => h("td", {}, t.flag ? h("i", { class: "ndot" }) : "", t.issue_no ? h("span", { class: "ino-tag", title: t.issue_title }, t.issue_no) : "", h("b", {}, t.title), t.summary ? h("div", { class: "small muted" }, t.summary) : "");
  const open = async t => { if (view) return taskModal(t, true, reload); if (t.flag) { try { await api("POST", "/api/dots/clear", { type: "task", id: t.id }); } catch {} } taskModal(t, false, reload); };
  const per = t => `${t.start ? t.start.slice(5).replace("-", "/") : ""} ~ ${t.target ? t.target.slice(5).replace("-", "/") : ""}`;
  const tblOf = (rows, mk, heads) => rows.length ? h("div", { class: "tbl" }, h("table", {}, h("thead", {}, h("tr", {}, heads.map(x => h("th", {}, x)))), h("tbody", {}, rows.map(mk)))) : h("div", { class: "card muted" }, "없습니다.");
  const myRow = t => h("tr", { class: "click", onclick: () => open(t) }, h("td", { class: "c" }, imp(t)), ttl(t), ...(tab === "recv" ? [h("td", {}, nameTag(t.assigned_name))] : []), h("td", { class: "nowrap" }, per(t)), h("td", { style: "width:130px" }, prog(t)), h("td", {}, state(t)), h("td", { class: "small muted ell", title: t.last_note }, t.last_note || (t.note || "").slice(0, 40)));
  const myHeads = ["중요", "업무", ...(tab === "recv" ? ["준 사람"] : []), "기간", "진행률", "상태", "최근 진척"];
  // 내가 준 업무: 한 번에 여러 명에게 준 것은 묶음 (누르면 사람별로 펼침)
  const groups = []; const gmap = new Map();
  for (const t of d.given) { const k = t.assign_group || "t" + t.id; if (!gmap.has(k)) { gmap.set(k, []); groups.push(gmap.get(k)); } gmap.get(k).push(t); }
  const gRows = g => {
    const done = g.filter(fin).length, avg = Math.round(g.reduce((a, t) => a + (fin(t) ? 100 : t.progress || 0), 0) / g.length), t0 = g[0];
    const lateN = g.filter(t => !fin(t) && t.target && t.target < M.today).length;
    const sub = g.length > 1 ? g.map(t => h("tr", { class: "click sub-row", hidden: true, onclick: () => open(t) }, h("td", { style: "padding-left:26px" }, "└ ", t.uname), h("td", {}, ""), h("td", { style: "width:130px" }, prog(t)), h("td", {}, state(t)), h("td", { class: "small muted ell", title: t.last_note }, t.last_note || "-"))) : [];
    const main = h("tr", { class: "click", onclick: () => { if (g.length > 1) sub.forEach(r => r.hidden = !r.hidden); else open(t0); } }, ttl(t0),
      h("td", {}, g.length > 1 ? `${t0.uname} 외 ${g.length - 1}명 ▾` : t0.uname),
      h("td", { style: "width:170px" }, g.length > 1 ? h("div", { class: "row", style: "gap:6px;flex-wrap:nowrap;white-space:nowrap" }, `${done} / ${g.length} 완료`, h("div", { class: "bar" }, h("i", { style: `width:${avg}%` }))) : prog(t0)),
      h("td", {}, g.length > 1 ? (done === g.length ? badge("done", "모두 완료") : lateN ? badge("late", `지연 ${lateN}명`) : badge(t0.sched.cls, t0.sched.text)) : state(t0)),
      h("td", { class: "small muted ell", title: g.length > 1 ? "" : t0.last_note }, g.length > 1 ? "눌러서 사람별로 보기" : t0.last_note || "-"));
    return [main, ...sub];
  };
  const gOpen = groups.filter(g => !g.every(fin)), gFin = groups.filter(g => g.every(fin));
  const gTbl = gs => gs.length ? h("div", { class: "tbl" }, h("table", {}, h("thead", {}, h("tr", {}, ["업무", "받은 사람", "진행률", "상태", "받은 사람 최근 진척"].map(x => h("th", {}, x)))), h("tbody", {}, gs.flatMap(gRows)))) : h("div", { class: "card muted" }, "진행 중인 지정 업무가 없습니다.");
  const list = tab === "given" ? d.given : tab === "recv" ? d.recv : d.mine;
  const body = tab === "given" ? [gTbl(gOpen), gFin.length ? foldable("lw-given-done", `완료한 지정 업무 (${gFin.length})`, gTbl(gFin), false) : ""]
    : [tblOf(list.filter(t => !fin(t)), myRow, myHeads), list.some(fin) ? foldable("lw-" + tab + "-done", `완료 (${list.filter(fin).length})`, tblOf(list.filter(fin), myRow, myHeads), false) : ""];
  const tabBtn = (k, lb, n) => h("button", { class: tab === k ? "on" : "", onclick: () => { if (view) { location.hash = `#/people/${vuid}/${k}`; return; } setPref("lwTab", k); location.hash = "#/me/" + k; } }, `${lb} ${n}`);
  const who = view ? (vu ? vu.name : "") : "";
  app().replaceChildren(view ? h("div", { class: "muted small", style: "margin-bottom:6px" }, h("a", { href: "#/people" }, "← 사람별")) : "",
    h("h1", {}, view ? `${who} 업무` : "내 업무", h("span", { class: "sub" }, view ? "보기 전용 · 고치기와 진척 기록은 본인만 합니다" : "시간 입력 없음 · 업무로드 계산에 들어가지 않음 · 줄을 누르면 진행률 · 완료일 · 진척 기록")),
    h("div", { class: "cards" }, card("진행 중", own.length), card("이번 주 마감", week), card("지연", late, late ? "bad" : ""), card(view ? "준 업무 완료" : "내가 준 업무 완료", d.given.length ? `${gDone} / ${d.given.length} · ${Math.round(gDone / d.given.length * 100)}%` : "-")),
    h("div", { class: "row tabs-row" }, h("div", { class: "tabs" }, tabBtn("mine", view ? "본인 업무" : "내 업무", d.mine.filter(t => !fin(t)).length), tabBtn("recv", "받은 업무", d.recv.filter(t => !fin(t)).length), tabBtn("given", view ? "준 업무" : "내가 준 업무", d.given.filter(t => !fin(t)).length)),
      h("div", { class: "spacer" }), view ? "" : tab === "mine" ? h("button", { class: "btn pri", onclick: () => taskModal(null, false, reload) }, "+ 업무 추가") : tab === "given" ? h("a", { class: "btn", href: "#/assign" }, "업무 지정하기") : ""),
    ...body);
}

// ── 0.8.3: 받은 업무 (팀장 · 임원) — 임원 · 팀장 · 마스터가 지정한 업무 · 시간 입력 없음 ──
async function pageRecv() {
  const list = await api("GET", "/api/recv");
  dotSeen("me");
  const fin = t => t.done || t.progress === 100;
  const open = list.filter(t => !fin(t)), done = list.filter(fin).sort((a, b) => String(b.done || "").localeCompare(String(a.done || "")));
  const row = t => h("tr", { class: "click", onclick: async () => { if (t.flag) { try { await api("POST", "/api/dots/clear", { type: "task", id: t.id }); } catch {} } taskModal(t, false, pageRecv); } },
    h("td", {}, t.flag ? h("i", { class: "ndot", title: "새로 지정됐거나 바뀐 업무" }) : "", t.issue_no ? h("span", { class: "ino-tag", title: t.issue_title }, t.issue_no) : "", h("b", {}, t.title), t.summary ? h("div", { class: "small muted" }, t.summary) : ""),
    h("td", {}, nameTag(t.assigned_name)), h("td", { class: "small" }, (t.models ? JSON.parse(t.models || "[]").map(modelName).join(" · ") : modelName(t.model_id)) || "공통"),
    h("td", { class: "c" }, t.target || "-"), h("td", { style: "width:120px" }, h("div", { class: "row" }, (t.progress ?? 0) + "%", h("div", { class: "bar" }, h("i", { style: `width:${t.progress || 0}%` })))),
    h("td", {}, fin(t) ? badge("done", `완료 ${t.done || ""}`.trim()) : badge(t.sched.cls, t.sched.text)), h("td", { class: "small muted pre" }, (t.note || "").slice(0, 80)));
  const tbl = ts => h("div", { class: "tbl" }, h("table", {}, h("thead", {}, h("tr", {}, ["업무", "준 사람", "모델", "목표일", "진행률", "상태", "비고"].map(x => h("th", {}, x)))), h("tbody", {}, ts.map(row))));
  app().replaceChildren(h("h1", {}, "받은 업무", h("span", { class: "sub" }, "임원 · 팀장 · 마스터가 지정한 업무 · 누르면 진행률 · 완료일 · 비고를 고칩니다 (시간 입력 없음 · 업무로드 계산에 들어가지 않음)")),
    open.length ? tbl(open) : h("div", { class: "card muted" }, "진행 중인 받은 업무가 없습니다."),
    done.length ? foldable("recv-done", `완료한 받은 업무 (${done.length})`, tbl(done), false) : "");
}

// ── 업무 지정 (PL → 팀원 통상 업무) ──
async function pageAssign(preIssue = 0) {
  const showGiven = M.perms.pl || M.perms.master;   // 0.8.4: 마스터도 '내가 일을 준 사람'
  const [list, given, pick] = await Promise.all([api("GET", "/api/assign"), showGiven ? api("GET", "/api/assign/given").catch(() => []) : [], api("GET", "/api/issues?scope=pick&manage=1").catch(() => [])]);
  // 0.7.2: PL도 다른 파트 사람에게 지정 가능 (받는 사람 파트의 PL에게 🔔 알림) — 내 파트를 먼저 보여 줌
  const part = M.perms.admin ? "" : M.perms.plPart;
  const pOrd = p => (part && p === part ? -1 : M.parts.indexOf(p) < 0 ? 99 : M.parts.indexOf(p));
  const people = M.users.filter(u => u.active && !u.gone && !isLeadRole(u.role)).sort((a, b) => pOrd(a.part) - pOrd(b.part));
  // 0.8.3: 임원 · 팀장에게는 임원 · 팀장 · 마스터만 바로 지정 (받는 사람의 '받은 업무'에 생김)
  const lead2 = M.perms.admin ? M.users.filter(u => u.active && !u.gone && isLeadRole(u.role) && u.id !== M.user.id).sort((a, b) => (a.role === "exec" ? 0 : 1) - (b.role === "exec" ? 0 : 1) || a.ord - b.ord) : [];
  const title = h("input", { class: "inp", placeholder: "업무명 (예: B모델 EMC 대책 회로 검토)" });
  const model = modelMulti(modelsFor(""), []);   // 0.8.0: 모델 여러 개
  const st = dateInput(M.today), tg = dateInput("");
  const imp = sel(["", "상", "중", "하"], "", { class: "inp" }), cat = searchSel([["", "-"], ...M.categories.map(c => [c.name, c.name])], "");
  const summary = h("input", { class: "inp", maxLength: 200, placeholder: "간략한 요약 (받는 사람 팝업에 업무명 · 목표일과 함께 보임)" });
  const note = h("textarea", { class: "inp", rows: 3, placeholder: "할 일 · 참고 내용 (받는 사람 업무의 비고에 들어감)" });
  // 0.8.4: [통상 업무] [이슈 하위 업무] — 하위 업무는 그 이슈 아래에 붙고 모델은 이슈 모델
  let mode = preIssue && pick.some(i => i.id === preIssue) ? "sub" : "task";
  const issSel = searchSel([["", pick.length ? "이슈 고르기 · 번호 · 이슈명 · 모델로 검색" : "하위 업무를 지정할 수 있는 진행 중 이슈가 없습니다"], ...pick.map(i => [i.id, `${i.no} ${i.title} · ${i.model || "모델 없음"}${i.part ? ` (${i.part})` : ""}`])], mode === "sub" ? preIssue : "");
  const issRow = field("이슈", issSel), modelRow = field("모델", model);
  const modeSeg = h("div", { class: "seg" }, [["task", "통상 업무"], ["sub", "이슈 하위 업무"]].map(([k, t]) => h("button", { type: "button", "data-k": k, onclick: () => { mode = k; drawMode(); } }, t)));
  const drawMode = () => {
    for (const b of modeSeg.children) b.classList.toggle("on", b.dataset.k === mode);
    for (const el of issRow) el.hidden = mode !== "sub";
    for (const el of modelRow) el.hidden = mode === "sub";
    title.placeholder = mode === "sub" ? "할 일 (예: 오실로 파형 측정 · 정리)" : "업무명 (예: B모델 EMC 대책 회로 검토)";
    titleLb.textContent = mode === "sub" ? "할 일" : "업무명";
  };
  const titleRow = field("업무명", title), titleLb = titleRow[0];
  const checks = [...lead2, ...people].map(u => ({ u, el: h("input", { type: "checkbox" }) }));
  const grps = [...(lead2.length ? [["임원 · 팀장", lead2, h("small", { class: "muted" }, " · 받는 사람의 '받은 업무'에 생김")]] : []),
    ...[...new Set(people.map(u => u.part))].map(pt => [pt || "파트 없음", people.filter(u => u.part === pt), part && pt !== part ? h("small", { class: "muted" }, " · 다른 파트 (그 파트 PL에게 알림)") : ""])];
  const form = h("div", { class: "card" }, h("div", { class: "form" }, ...field("지정할 것", modeSeg), ...issRow, ...titleRow, ...field("요약", summary), ...modelRow, ...field("시작일", st), ...field("목표 마감일", tg), ...field("중요도", imp), ...field("업무 분류", cat), ...field("할 일 · 비고", note),
    ...field("받는 사람", h("div", {}, grps.map(([lb, us, nt]) => h("div", { class: "pick-grp" }, h("span", { class: "pick-pt" }, lb, nt),
      h("div", { class: "picks" }, checks.filter(c => us.includes(c.u)).map(c => h("label", { class: "pick" }, c.el, " ", c.u.name, isLeadRole(c.u.role) ? h("small", { class: "muted" }, ` (${roleKo[c.u.role]})`) : "")))))))),
    h("div", { class: "row", style: "margin-top:12px" }, h("button", { class: "btn pri", onclick: async () => {
      const ids = checks.filter(c => c.el.checked).map(c => c.u.id);
      if (mode === "sub" && !issSel.value) return toast("하위 업무를 붙일 이슈를 고르세요", true);
      try { const r = await api("POST", "/api/assign", { user_ids: ids, title: title.value, ...(mode === "sub" ? { issue_id: Number(issSel.value) } : { models: model.value }), start: st.value, target: tg.value, importance: imp.value, category: cat.value, note: note.value, summary: summary.value });
        toast(`${r.to.join(", ")} 에게 지정했습니다 (받는 사람 화면에 팝업으로 뜹니다)`); pageAssign(); } catch (e) { toast(e.message, true); }
    } }, "지정하기"), h("span", { class: "muted small" }, "받은 사람의 '내 업무'에 통상 업무로 생기고(이슈 하위 업무는 그 이슈 아래 줄), 화면 가운데 팝업(업무명 · 요약 · 목표일)과 빨간 점으로 알립니다. 받은 사람도 내용을 고칠 수 있습니다.")));
  drawMode();
  const groups = {};
  for (const t of list) (groups[t.assign_group || t.id] = groups[t.assign_group || t.id] || []).push(t);
  const fin = t => t.done || t.progress === 100;
  const gl = Object.values(groups);
  const card = g => h("div", { class: "card", style: "margin-bottom:10px" },
    h("div", { class: "row" }, g[0].issue_no ? h("span", { class: "ino-tag", title: g[0].issue_title }, g[0].issue_no) : "", h("b", {}, g[0].title), h("span", { class: "muted small" }, `${g[0].issue_no ? "이슈 하위 업무 · " : ""}${modelName(g[0].model_id) || "공통"} · 목표 ${g[0].target || "-"} · ${g[0].created?.slice(0, 10) || ""} 지정`)),
    h("table", { style: "margin-top:8px" }, h("tbody", {}, g.map(t => h("tr", { class: "click", onclick: () => taskModal(t, false, pageAssign) }, h("td", { style: "width:140px" }, nameTag(t.uname)), h("td", { style: "width:110px" }, h("div", { class: "row" }, (t.progress ?? 0) + "%", h("div", { class: "bar" }, h("i", { style: `width:${t.progress || 0}%` })))),
      h("td", { style: "width:110px" }, badge(t.sched.cls, t.sched.text)), h("td", { class: "num", style: "width:80px" }, fmtH(t.total) + "h"), h("td", { class: "small muted" }, t.hidden ? "받은 사람이 삭제함" : t.notes ? `기록 ${t.notes}건` : ""))))));
  const openG = gl.filter(g => !g.every(fin)), doneG = gl.filter(g => g.every(fin));
  const givenBox = showGiven ? [h("h2", {}, "내가 일을 준 사람", h("span", { class: "sub" }, M.perms.master && !M.perms.pl ? "내가 지정한 진행 중 업무가 있는 사람 · 누르면 그 사람의 '내 업무'를 봅니다" : "진행 중인 지정 업무가 있거나, 우리 파트 진행 이슈의 담당인 사람 · 누르면 그 사람의 '내 업무'를 읽기 전용으로 봅니다")),
    given.length ? h("div", { class: "given" }, given.map(u => h("a", { class: "card person", href: `#/people/${u.id}` }, h("b", {}, u.name), h("div", { class: "muted small" }, [u.part, u.tasks ? `지정 업무 ${u.tasks}` : "", u.issues ? `이슈 ${u.issues}` : ""].filter(Boolean).join(" · ")))))
      : h("div", { class: "card muted" }, "지금 일을 주고 있는 사람이 없습니다.")] : [];
  app().replaceChildren(h("h1", {}, "업무 지정", h("span", { class: "sub" }, "통상 업무 또는 이슈 하위 업무를 내려줍니다" + (part ? ` · 다른 파트 사람에게 주면 그 파트 PL에게 알림이 갑니다` : ""))),
    foldable("assign-form", "새 업무 지정", form, true), ...givenBox,
    h("h2", {}, "내가 지정한 업무", h("span", { class: "sub" }, `진행 ${openG.length} · 완료 ${doneG.length} · 사람을 누르면 그 업무 보기 · 고치기`)),
    ...(openG.length ? openG.map(card) : [h("div", { class: "card muted" }, "진행 중인 지정 업무가 없습니다.")]),
    doneG.length ? foldable("assign-done", `완료된 지정 업무 (${doneG.length})`, doneG.map(card), false) : "");
}

// ── 업무로드 (팀장) ──
async function pageDash() {
  const root = h("div"); app().replaceChildren(root);
  const load = async () => {
    const d = await api("GET", `/api/dashboard?${perQs()}`);
    const t = d.team;
    const bar = (v, over) => h("div", { class: "bar" + (over ? " over" : "") }, h("i", { style: `width:${Math.min(100, Math.round((v || 0) * 100 / 1.5))}%` }));
    const tiles = h("div", { class: "cards" },
      h("div", { class: "card stat" }, h("div", { class: "k" }, "팀 근무 시간율"), h("div", { class: "v" }, fmtPct(t.rate)), h("div", { class: "s" }, `${fmtH(t.input)}h ÷ ${fmtH(t.base)}h`)),
      h("div", { class: "card stat" }, h("div", { class: "k" }, "팀 업무 로드"), h("div", { class: "v" }, fmtPct(t.load))),
      h("div", { class: "card stat" }, h("div", { class: "k" }, "과부하 인원"), h("div", { class: "v" }, t.over + "명")),
      h("div", { class: "card stat" }, h("div", { class: "k" }, "주 52h 초과"), h("div", { class: "v" }, t.w52 + "명")),
      h("div", { class: "card stat" }, h("div", { class: "k" }, "로드 높음"), h("div", { class: "v" }, t.high + "명")),
      h("div", { class: "card stat" }, h("div", { class: "k" }, "적정 · 여유"), h("div", { class: "v" }, `${t.fit} · ${t.spare}명`)));
    const parts = h("div", { class: "tbl" }, h("table", { class: "center" }, h("thead", {}, h("tr", {}, ["파트", "인원", "담당 모델", "cross join", "진행 이슈", "지연 이슈", "근무 시간율", "업무 로드", "과부하"].map(x => h("th", {}, x)))),
      h("tbody", {}, d.parts.map(p => h("tr", {}, h("td", {}, h("b", {}, p.part)), h("td", { class: "num" }, p.n), h("td", { class: "num" }, p.models), h("td", { class: "num" }, p.cross), h("td", { class: "num" }, p.issuesOpen), h("td", { class: "num" }, p.issuesLate),
        h("td", {}, h("div", { class: "row" }, fmtPct(p.rate), bar(p.rate, p.rate > 1.2))), h("td", {}, h("div", { class: "row" }, fmtPct(p.load), bar(p.load))), h("td", { class: "num" }, p.over))))));
    const cols = d.modelCols.filter(mc => d.people.some(p => p.models[mc.name]));
    const judgeB = p => badge(p.rateCls === "과부하" ? "over" : p.rateCls === "적정" ? "fit" : "spare", p.judge);
    const rc = p => p.rate > 1.2 ? "over" : "";
    const layout = getPref("dashLayout", "1");
    let people;
    if (layout === "2") {
      // 안 2: 모델 열을 촘촘하게 (세로 글씨 머리글 · 좁은 칸) → 한 화면에
      people = h("div", { class: "tbl" }, h("table", { class: "dash-people dl2" }, h("thead", {}, h("tr", {}, [["이름", "w-nm"], ["파트", "w-pt"], ["근무 시간율", "w-rt"], ["업무 로드", "w-rt"], ["판정", "w-jd"], ["미입력", "w-ms"]].map(([x, c]) => h("th", { class: c }, x)),
        [{ name: "공통·기타" }, ...cols].map(mc => h("th", { class: "mh", title: mc.part ? `${mc.part} · ${mc.phase} · 배율 ${Math.round(mc.weight * 100)}%` : "모델 없는 업무" }, mc.name)))),
        h("tbody", {}, d.people.map(p => h("tr", { class: "click", onclick: () => (location.hash = `#/people/${p.user_id}`) },
          h("td", {}, nameTag(p.name)), h("td", { class: "small" }, p.part), h("td", { class: "c" }, fmtPct(p.rate)), h("td", { class: "c" }, fmtPct(p.load)),
          h("td", { class: "c", title: p.judge + (p.action ? " · " + p.action : "") }, badge(p.rateCls === "과부하" ? "over" : p.rateCls === "적정" ? "fit" : "spare", p.rateCls || p.judge)), h("td", { class: "c" + (p.missing ? " err" : "") }, p.missing),
          [{ name: "공통·기타" }, ...cols].map(mc => { const v = p.models[mc.name] || 0; const r = p.input ? v / p.input : 0; return h("td", { class: "heat c", title: `${mc.name} ${fmtH(v)}h`, style: v ? (document.documentElement.dataset.dark === "1" ? `background:rgba(91,141,239,${0.10 + r * 0.55})${r > 0.45 ? ";color:#fff" : ""}` : `background:rgba(47,85,151,${0.08 + r * 0.6})${r > 0.45 ? ";color:#fff" : ""}`) : "" }, v ? fmtH(v) : ""); }))))));
    } else {
      // 안 1: 파트 합계 행 + 사람 행을 한 표에 · 모델은 '모델별 투입' 막대 한 칸 (많은 순 3개 이름)
      const palette = ["#2f5597", "#4f81bd", "#7fa7d9", "#9bbb59", "#f79646", "#8064a2", "#4bacc6", "#c0504d", "#a5a5a5"];
      const mcolor = {}; [{ name: "공통·기타" }, ...cols].forEach((mc, i) => (mcolor[mc.name] = mc.name === "공통·기타" ? "#c9ced6" : palette[i % palette.length]));
      const stack = p => { const ent = Object.entries(p.models).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]); const tot = ent.reduce((a, [, v]) => a + v, 0) || 1;
        return h("div", { class: "mstack" }, h("div", { class: "sbar" }, ent.map(([n, v]) => h("i", { title: `${n} ${fmtH(v)}h (${Math.round(v * 100 / tot)}%)`, style: `width:${v * 100 / tot}%;background:${mcolor[n] || "#999"}` }))),
          h("div", { class: "small muted" }, ent.slice(0, 3).map(([n, v]) => `${n} ${fmtH(v)}h`).join(" · ") + (ent.length > 3 ? ` 외 ${ent.length - 3}` : ""))); };
      const rows = [];
      for (const pr of d.parts) {
        const ps = d.people.filter(p => p.part === pr.part); if (!ps.length) continue;
        rows.push(h("tr", { class: "part-row" }, h("td", {}, h("b", {}, pr.part)), h("td", { class: "c" }, pr.n + "명"), h("td", {}, h("div", { class: "row" }, fmtPct(pr.rate), bar(pr.rate, pr.rate > 1.2))), h("td", {}, h("div", { class: "row" }, fmtPct(pr.load), bar(pr.load))),
          h("td", { class: "small" }, pr.over ? `과부하 ${pr.over}명` : ""), h("td", { class: "c" }, ps.reduce((a, p) => a + p.missing, 0) || ""), h("td", { class: "small muted" }, `모델 ${pr.models} · cross ${pr.cross}`)));
        for (const p of ps) rows.push(h("tr", { class: "click", onclick: () => (location.hash = `#/people/${p.user_id}`) },
          h("td", { class: "ind" }, nameTag(p.name)), h("td", { class: "c small muted" }, roleKo[p.role] || ""), h("td", {}, h("div", { class: "row" }, fmtPct(p.rate), bar(p.rate, p.rate > 1.2))), h("td", {}, h("div", { class: "row" }, fmtPct(p.load), bar(p.load))),
          h("td", {}, judgeB(p)), h("td", { class: "c" + (p.missing ? " err" : "") }, p.missing || ""), h("td", {}, stack(p))));
      }
      people = h("div", { class: "tbl" }, h("table", { class: "dash-people dl1" }, h("thead", {}, h("tr", {}, ["파트 / 이름", "인원", "근무 시간율", "업무 로드", "판정", "미입력", "모델별 투입 (많은 순)"].map(x => h("th", {}, x)))), h("tbody", {}, rows)));
    }
    root.replaceChildren(h("div", { class: "row" }, h("h1", {}, "업무로드", h("span", { class: "sub" }, `${d.from} ~ ${d.to} · 오늘 ${d.today}`)), h("div", { class: "spacer" }), periodBar(load)),
      tiles, ...(getPref("dashLayout", "1") === "1" ? [] : [h("h2", {}, "파트별"), parts]), h("div", { class: "row" }, h("h2", {}, getPref("dashLayout", "1") === "1" ? "파트 · 개인별" : "개인별", h("span", { class: "sub" }, "이름을 누르면 그 사람 화면")), h("div", { class: "spacer" }),
        h("div", { class: "seg lay-sw" }, [["1", "파트 묶음 · 모델 막대"], ["2", "모델별 시간 표"]].map(([k, t]) => h("button", { class: getPref("dashLayout", "1") === k ? "on" : "", onclick: () => { setPref("dashLayout", k); load(); } }, t)))), people,
      h("div", { class: "help" }, "근무 시간율 = 투입 ÷ 기준 시간 (주 40h = 100%) · 업무 로드 = Σ(배율 × 시간) ÷ 기준 시간 · 배율: 단계 양산 · 선행검토면 그 배율, 회로플랫폼 · 아트웍 모델은 그 파트 배율, 그 외 등급 배율"));
  };
  await load();
}

// ── 이슈 요약 ──
async function pageSummary() {
  const s = await api("GET", "/api/summary");
  const c = s.count;
  const open = s.issues.filter(i => !(i.done || i.stage === 6));
  const grp = (title, list, k) => [h("h2", { class: k ? "h-" + k : "" }, title, h("span", { class: "sub" }, list.length + "건")), h("div", { class: "tbl" }, h("table", {}, h("thead", {}, h("tr", {}, ["번호", "파트", "모델", "이슈명", "담당", "발생일", "Target", "일정", "단계", "현재 진행", "지연 사유"].map(x => h("th", {}, x)))),
    h("tbody", {}, list.map(i => h("tr", { class: "click" + (k ? " r-" + k : ""), onclick: () => issueModal(i, pageSummary) }, h("td", {}, h("b", {}, noLink(i))), h("td", {}, i.part), h("td", {}, i.model), h("td", {}, i.title), h("td", { class: "small", title: i.members.map(m => `${m.role} ${m.name}`).join(" · ") }, ["정", "부1", "부2"].map(r => i.members.find(m => m.role === r)).filter(Boolean).map(m => String(m.name).split(" ")[0]).join(" · ")),
      h("td", { class: "nowrap" }, i.occurred || ""), h("td", { class: "nowrap" }, i.target || ""), h("td", {}, badge(i.sched.cls, i.sched.text)), h("td", { class: "nowrap" }, M.stages[(i.stage || 1) - 1]), h("td", { class: "small pre status" }, nowCell(i)), h("td", { class: "small pre" }, i.needDelay ? badge("late", "필요") : i.delay_reason))))))];
  app().replaceChildren(h("h1", {}, "이슈 요약"),
    h("div", { class: "cards" }, [["진행", c.open], ["지연", c.late, "late"], ["임박", c.soon, "soon"], ["완료", c.done], ["지연 사유 미입력", c.needDelay, "late"]].map(([k, v, cl]) => h("div", { class: "card stat" + (cl && v ? " k-" + cl : "") }, h("div", { class: "k" }, k), h("div", { class: "v" }, v + "건")))),
    ...grp("지연", open.filter(i => i.sched.cls === "late"), "late"), ...grp("임박", open.filter(i => i.sched.cls === "soon"), "soon"), ...grp("진행", open.filter(i => !["late", "soon"].includes(i.sched.cls))));
}

// ── 사람별 ──
async function pagePeople(uid, tab) {
  if (uid) { const pu = M.users.find(u => u.id === uid); if (pu && isLeadRole(pu.role) && uid !== M.user.id) return pageLeadWork(tab || "mine", uid); return pageMe(uid, M.user.id !== uid); }
  const list = M.users.filter(u => !isLeadRole(u.role) && u.active && !u.gone);
  // 0.8.5.1: 임원 · 팀장 묶음 — 마스터는 임원 · 팀장, 임원은 팀장만 (보기 전용)
  const leads = M.user.role === "master" || M.user.role === "exec" ? M.users.filter(u => u.active && !u.gone && u.id !== M.user.id && (M.user.role === "master" ? isLeadRole(u.role) : u.role === "lead")).sort((a, b) => (a.role === "exec" ? 0 : 1) - (b.role === "exec" ? 0 : 1) || a.ord - b.ord) : [];
  const parts = [...M.parts.filter(p => list.some(u => u.part === p)), ...(list.some(u => !M.parts.includes(u.part)) ? [""] : [])];
  const card = u => h("a", { class: "card person", href: `#/people/${u.id}` }, h("b", {}, u.name), h("div", { class: "muted small" }, roleKo[u.role] + (u.joined && u.joined > M.today ? ` · ${u.joined} 입사` : "")));
  app().replaceChildren(h("h1", {}, "사람별", h("span", { class: "sub" }, `${list.length}명`)),
    leads.length ? h("div", { style: "margin-bottom:14px" }, h("div", { class: "part-hd" }, "임원 · 팀장", h("span", { class: "muted small" }, ` ${leads.length}명 · 보기 전용`)), h("div", { class: "part-cols" }, leads.map(u => h("div", { class: "part-col" }, card(u))))) : "",
    h("div", { class: "part-cols" }, parts.map(p => { const us = list.filter(u => p ? u.part === p : !M.parts.includes(u.part));
      return h("div", { class: "part-col" }, h("div", { class: "part-hd" }, p || "파트 없음", h("span", { class: "muted small" }, ` ${us.length}명`)), ...us.map(card)); })));
}

// 0.7.3: 기준정보 → 이슈 템플릿 (마스터 · 팀장). 칸 4개는 고정, 칸 제목 · 항목 이름 · 설명 · 순서를 고침.
// 항목을 지워도 이슈에 써 둔 글은 남고 그 이슈 칸 아래 '삭제된 항목'으로 보임. 지운 항목은 [살리기]로 되돌림.
function pageTplEdit(body) {
  const st = (M.issueTpl || []).map(b => ({ key: b.key, title: b.title, items: b.items.map(x => ({ id: x.id, label: x.label, hint: x.hint })), deleted: b.deleted.map(x => ({ id: x.id, label: x.label, hint: "" })) }));
  let dirty = false;
  const draw = () => {
    const cards = st.map((b, bi) => {
      const title = h("input", { class: "inp", value: b.title, maxlength: 30, style: "font-weight:700;width:220px" });
      title.addEventListener("input", () => { b.title = title.value; dirty = true; });
      const rows = b.items.map((it, k) => {
        const lb = h("input", { class: "inp", value: it.label, maxlength: 60, placeholder: "항목 이름" });
        const hn = h("input", { class: "inp", value: it.hint, maxlength: 200, placeholder: "입력 칸 안내 (흐리게 보이는 예시)" });
        lb.addEventListener("input", () => { it.label = lb.value; dirty = true; }); hn.addEventListener("input", () => { it.hint = hn.value; dirty = true; });
        const mv = d => { const j = k + d; if (j < 0 || j >= b.items.length) return; [b.items[k], b.items[j]] = [b.items[j], b.items[k]]; dirty = true; draw(); };
        return h("tr", {}, h("td", { class: "c no" }, `${bi + 1}-${k + 1}`), h("td", {}, lb), h("td", {}, hn),
          h("td", { class: "c", style: "white-space:nowrap" }, h("button", { class: "btn sm", title: "위로", onclick: () => mv(-1) }, "↑"), h("button", { class: "btn sm", title: "아래로", onclick: () => mv(1) }, "↓"),
            h("button", { class: "btn sm danger", onclick: () => { b.items.splice(k, 1); if (it.id) b.deleted.push(it); dirty = true; draw(); } }, "지우기")));
      });
      return h("div", { class: "card tpl-card" },
        h("div", { class: "row" }, h("span", { class: "ibox-no" }, bi + 1), title, h("span", { class: "muted small" }, `항목 ${b.items.length}개`), h("div", { class: "spacer" }),
          h("button", { class: "btn sm", onclick: () => { b.items.push({ id: "", label: "", hint: "" }); dirty = true; draw(); } }, "+ 항목 추가")),
        h("table", { class: "tpl-tb" }, h("thead", {}, h("tr", {}, h("th", {}, "번호"), h("th", {}, "항목 이름"), h("th", {}, "설명 (입력 칸 안내)"), h("th", {}, ""))), h("tbody", {}, rows)),
        b.deleted.length ? h("div", { class: "tpl-del" }, h("span", { class: "muted small" }, "지운 항목: "), b.deleted.map((d, k) => h("span", { class: "tpl-del-it" }, d.label, " ", h("button", { class: "link2", onclick: () => { b.deleted.splice(k, 1); b.items.push(d); dirty = true; draw(); } }, "살리기")))) : "");
    });
    body.replaceChildren(
      h("div", { class: "help" }, "이슈 창 진행 현황 4칸의 제목과 항목을 고칩니다 (마스터 · 팀장). 번호는 순서대로 자동으로 붙습니다. 항목을 지워도 이슈에 써 둔 글은 지워지지 않고, 그 이슈 칸 아래 '삭제된 항목'으로 남습니다. 지운 항목은 [살리기]로 되돌릴 수 있습니다."),
      h("div", { class: "tpl-grid" }, cards),
      h("div", { class: "row", style: "margin-top:10px" }, h("button", { class: "btn pri", onclick: async () => {
        try {
          const boxes = st.map(b => ({ key: b.key, title: b.title, items: [...b.items.map(x => ({ id: x.id, label: x.label, hint: x.hint })), ...b.deleted.map(x => ({ id: x.id, label: x.label, del: 1 }))] }));
          const r = await api("PUT", "/api/master/issue-tpl", { boxes });
          M.issueTpl = r.issueTpl; dirty = false; toast("이슈 템플릿을 저장했습니다"); pageMaster();
        } catch (e) { toast(e.message, true); }
      } }, "저장"), h("button", { class: "btn", onclick: async () => { if (!dirty || await confirmBox("고친 내용을 버리고 다시 불러올까요?")) pageMaster(); } }, "되돌리기")));
  };
  draw();
}
// ── 기준정보 ──
async function pageMaster() {
  M = await api("GET", "/api/meta");
  const tab = sessionStorage.getItem("mtab") || "g";
  const T = (k, t) => h("button", { class: tab === k ? "on" : "", onclick: () => { sessionStorage.setItem("mtab", k); pageMaster(); } }, t);
  const body = h("div");
  app().replaceChildren(h("h1", {}, "기준정보", h("span", { class: "sub" }, "여기서 고친 값은 바로 모든 화면 계산에 반영됩니다 · 마스터 · 팀장 · PL이 고칩니다" + (M.perms.pl ? ` (모델은 ${M.perms.plPart}만)` : ""))), h("div", { class: "tabs" }, T("g", "등급 배율"), T("m", "모델"), T("h", "공휴일"), T("l", "휴직"), T("s", "기준값"), T("j", "판정 문구"), T("c", "업무 분류"), M.perms.admin ? T("t", "이슈 템플릿") : ""), body);
  if (tab === "t" && M.perms.admin) pageTplEdit(body);
  if (tab === "g") {
    const ins = M.grades.map(g => ({ g, el: h("input", { class: "inp", style: "width:90px", value: Math.round(g.pct * 1000) / 10 }) }));
    const oth = h("input", { class: "inp", style: "width:90px", value: Math.round(Number(M.settings.other_pct || 0) * 1000) / 10 });
    const nn = h("input", { class: "inp", placeholder: "새 등급 · 파트 이름" }), np = h("input", { class: "inp", style: "width:90px", placeholder: "%" });
    body.append(h("div", { class: "card", style: "max-width:560px" }, h("table", {}, h("thead", {}, h("tr", {}, h("th", {}, "등급 / 파트"), h("th", {}, "배율 (%)"))), h("tbody", {}, ins.map(x => h("tr", {}, h("td", {}, x.g.name), h("td", {}, x.el, " %"))), h("tr", {}, h("td", {}, "공통·기타 (모델 없음)"), h("td", {}, oth, " %")))),
      h("div", { class: "help" }, "단계가 양산 · 선행검토인 모델은 등급과 관계없이 그 배율, 모델의 파트 이름(회로플랫폼 · 아트웍)이 이 표에 있으면 그 파트 배율을 씁니다 (단계 우선)."),
      h("div", { class: "row" }, h("button", { class: "btn pri", onclick: async () => { try { await api("PUT", "/api/master/grades", { items: ins.map(x => ({ name: x.g.name, pct: Number(x.el.value) / 100 })), other_pct: Number(oth.value) / 100 }); toast("저장했습니다"); } catch (e) { toast(e.message, true); } } }, "저장"),
        h("div", { class: "spacer" }), nn, np, h("button", { class: "btn", onclick: async () => { try { await api("POST", "/api/master/grades", { name: nn.value, pct: Number(np.value) / 100 }); pageMaster(); } catch (e) { toast(e.message, true); } } }, "추가"))));
  }
  if (tab === "m") {
    const myPart = M.perms.pl ? M.perms.plPart : "";
    const mk = m => {
      const ro = !!myPart && !!m.id && m.part !== myPart;   // PL: 다른 파트 모델은 보기만
      const r = { name: h("input", { class: "mini-in", value: m.name || "", disabled: ro }), part: sel(myPart ? [myPart] : ["", ...M.parts], m.id ? m.part : myPart, { class: "mini-in", disabled: ro || !!myPart }), grade: sel(["", ...M.grades.map(g => g.name)], m.grade, { class: "mini-in", disabled: ro }),
        phase: sel(["", ...M.phases], m.phase, { class: "mini-in", disabled: ro }), customer: h("input", { class: "mini-in", value: m.customer || "", style: "width:90px", disabled: ro }), sop: dateInput(m.sop, { disabled: ro }),
        active: h("input", { type: "checkbox", checked: m.id ? m.active : true, disabled: ro }) };
      if (ro) return h("tr", { class: "muted" }, h("td", {}, r.name), h("td", {}, m.part), h("td", {}, r.grade), h("td", {}, r.phase), h("td", {}, r.customer), h("td", {}, r.sop), h("td", { class: "c" }, r.active), h("td", { class: "small" }, "🔒"));
      if (m.hidden) for (const el of Object.values(r)) el.disabled = true;   // 삭제한 모델은 되살린 뒤 고침
      const cells = [h("td", {}, r.name), h("td", {}, r.part), h("td", {}, r.grade), h("td", {}, r.phase), h("td", {}, r.customer), h("td", {}, r.sop), h("td", { class: "c" }, r.active)];
      if (!m.id) {   // 새 줄: 아래 '새 모델 추가' 버튼으로 한 번에 넣음
        const tr = h("tr", { class: "new-row" }, ...cells, h("td", { class: "nowrap" }, h("button", { class: "btn sm", title: "이 줄 빼기", onclick: () => { tr.remove(); newRows.splice(newRows.indexOf(r), 1); if (!newRows.length) addNew(); } }, "✕")));
        newRows.push(r); return tr;
      }
      const hideBtn = m.hidden
        ? h("button", { class: "btn sm", onclick: async () => { try { await api("POST", "/api/master/models/hide", { id: m.id, hidden: false }); toast("되살렸습니다"); pageMaster(); } catch (e) { toast(e.message, true); } } }, "되살리기")
        : h("button", { class: "btn sm danger", onclick: async () => { if (!(await confirmBox(`'${m.name}' 모델을 삭제(숨김)합니다.\n모델 목록과 모델 고르기에서 빠집니다. 이 모델에 넣은 시간 · 이슈는 그대로 남고, '삭제한 모델 보기'에서 되살릴 수 있습니다.`))) return; try { await api("POST", "/api/master/models/hide", { id: m.id, hidden: true }); toast("삭제(숨김)했습니다"); pageMaster(); } catch (e) { toast(e.message, true); } } }, "삭제");
      const save = h("button", { class: "btn sm", onclick: async () => { try { await api("PUT", "/api/master/models", { id: m.id, name: r.name.value, part: r.part.value, grade: r.grade.value, phase: r.phase.value, customer: r.customer.value, sop: r.sop.value, active: r.active.checked }); toast("저장했습니다"); pageMaster(); } catch (e) { toast(e.message, true); } } }, "저장");
      return h("tr", { class: m.hidden ? "muted" : "" }, ...cells, h("td", { class: "nowrap" }, m.hidden ? [badge("warn", "삭제됨"), " "] : [save, " "], hideBtn));
    };
    const newRows = [];
    const showHid = sessionStorage.getItem("mhid") === "1";
    const nHid = M.models.filter(m => m.hidden).length;
    const tb = h("tbody", {}, M.models.filter(m => showHid || !m.hidden).map(mk));
    const addNew = () => { tb.append(mk({})); addBtn.textContent = `새 모델 ${newRows.length}줄 추가`; };
    const addBtn = h("button", { class: "btn pri", onclick: async () => {
      const items = newRows.filter(r => r.name.value.trim()).map(r => ({ name: r.name.value, part: r.part.value, grade: r.grade.value, phase: r.phase.value, customer: r.customer.value, sop: r.sop.value, active: r.active.checked }));
      if (!items.length) return toast("새 줄에 모델명을 적어 주세요", true);
      try { const d = await api("POST", "/api/master/models/bulk", { items }); toast(`모델 ${d.added.length}개를 추가했습니다`); pageMaster(); } catch (e) { toast(e.message, true); }
    } }, "");
    addNew();
    body.append(h("div", { class: "row", style: "margin-bottom:8px" }, h("button", { class: "btn", onclick: addNew }, "+ 줄 추가"), addBtn, h("span", { class: "muted small" }, "맨 아래 빈 줄에 적습니다 · 여러 줄을 적고 한 번에 추가"), h("div", { class: "spacer" }),
        h("label", { class: "small chk" }, h("input", { type: "checkbox", checked: showHid, onchange: e => { sessionStorage.setItem("mhid", e.target.checked ? "1" : "0"); pageMaster(); } }), ` 삭제한 모델 보기 (${nHid})`)),
      h("div", { class: "tbl" }, h("table", { class: "models" }, h("thead", {}, h("tr", {}, ["모델명", "파트", "등급", "단계", "고객사", "양산 목표", "관리 (사용)", ""].map(x => h("th", {}, x)))), tb)),
      h("div", { class: "help" }, "관리를 끄면 모델 고르기와 업무로드 모델 칸에서 빠지고 이 목록에는 남습니다. 삭제는 이 목록에서도 숨깁니다 (실제로 지우지 않음 · 넣은 시간과 이슈는 그대로 · '삭제한 모델 보기'에서 되살리기)."));
  }
  if (tab === "h") {
    const [list, presets] = await Promise.all([api("GET", "/api/master/holidays"), api("GET", "/api/master/holidays/preset")]);
    const d = dateInput(""), n = h("input", { class: "inp", placeholder: "명칭 (예: 임시공휴일 · 회사 휴무)", style: "max-width:260px" });
    const yToday = M.today.slice(0, 4);
    // 0.8.6: 기본 목록 (월력요항 기준) — 미리 보고 한 번에 넣기 · 이미 있는 날은 그대로
    const presetBox = presets.filter(p => p.year >= yToday).map(p => {
      const miss = p.list.filter(x => !x.has);
      if (!miss.length) return h("div", { class: "muted small", style: "margin-bottom:6px" }, `✓ ${p.year}년 기본 공휴일 ${p.list.length}일이 모두 들어가 있습니다`);
      return h("div", { class: "row", style: "margin-bottom:8px;gap:8px" }, h("button", { class: "btn pri", onclick: () => {
          const tb = h("tbody", {}, p.list.map(x => h("tr", { class: x.has ? "muted" : "" }, h("td", {}, x.date + " (" + "일월화수목금토"[new Date(x.date + "T00:00:00Z").getUTCDay()] + ")"), h("td", {}, x.name), h("td", { class: "small" }, x.has ? `이미 있음${x.cur && x.cur !== x.name ? ` · ${x.cur}` : ""}` : "추가"))));
          modal(`${p.year}년 공휴일 한 번에 넣기`, h("div", {}, h("div", { class: "muted small", style: "margin-bottom:8px" }, `우주항공청 월력요항 기준 (대체공휴일 포함) · 새로 ${miss.length}일 추가 · 이미 있는 날은 그대로 둡니다`), h("div", { class: "tbl", style: "max-height:420px;overflow:auto" }, h("table", {}, tb)), h("div", { class: "help" }, "임시공휴일 · 선거일 · 회사 휴무일은 들어 있지 않습니다. 정해지면 아래에서 직접 추가해 주세요.")),
            [{ text: `${miss.length}일 넣기`, cls: "pri", fn: async () => { try { const r = await api("POST", "/api/master/holidays/preset", { year: p.year }); toast(`${p.year}년 공휴일 ${r.added}일을 넣었습니다`); pageMaster(); } catch (e) { toast(e.message, true); return false; } } }]);
        } }, `${p.year}년 공휴일 한 번에 넣기`), h("span", { class: "muted small" }, `기본 목록 ${p.list.length}일 중 ${miss.length}일 비어 있음 · 미리 보고 넣습니다`));
    });
    const row = x => h("tr", {}, h("td", { style: "width:150px" }, x.date + " (" + "일월화수목금토"[new Date(x.date + "T00:00:00Z").getUTCDay()] + ")"), h("td", {}, x.name), h("td", {}, h("button", { class: "btn sm danger", onclick: async () => { await api("DELETE", "/api/master/holidays", { date: x.date }); pageMaster(); } }, "빼기")));
    const years = [...new Set(list.map(x => x.date.slice(0, 4)))].sort().reverse();
    const yTbl = y => h("div", { class: "tbl", style: "max-width:560px;margin-bottom:10px" }, h("table", { style: "table-layout:fixed;width:100%" }, h("colgroup", {}, h("col", { style: "width:150px" }), h("col", {}), h("col", { style: "width:70px" })), h("tbody", {}, list.filter(x => x.date.startsWith(y)).map(row))));
    const cur = years.filter(y => y >= yToday), past = years.filter(y => y < yToday);
    body.append(...presetBox,
      h("div", { class: "row", style: "margin:4px 0 10px" }, d, n, h("button", { class: "btn", onclick: async () => { try { await api("POST", "/api/master/holidays", { date: d.value, name: n.value }); pageMaster(); } catch (e) { toast(e.message, true); } } }, "직접 추가")),
      ...cur.sort().map(y => h("div", {}, h("div", { class: "part-hd", style: "max-width:560px" }, `${y}년`, h("span", { class: "muted small" }, ` ${list.filter(x => x.date.startsWith(y)).length}일`)), yTbl(y))),
      past.length ? foldable("holi-past", `지난 해 (${past.join(" · ")})`, past.map(y => h("div", {}, h("div", { class: "muted small" }, `${y}년`), yTbl(y))), false) : "",
      h("div", { class: "help" }, "기본 목록은 해마다 말 업데이트에 다음 해가 들어갑니다. 12월에 다음 해 공휴일이 비어 있으면 마스터에게 알림이 한 번 갑니다."));
  }
  if (tab === "l") {
    const list = await api("GET", "/api/master/leaves");
    const u = sel(M.users.filter(x => !isLeadRole(x.role) && !x.removed).map(x => [x.id, x.name])), s = dateInput(""), e = dateInput("");
    body.append(h("div", { class: "help" }, "휴직 기간은 기준 시간 0 · 미입력에서 빠집니다. 복직일 = 다시 출근하는 첫날 (비우면 휴직 중)."),
      h("div", { class: "row", style: "margin-bottom:8px" }, u, s, e, h("button", { class: "btn pri", onclick: async () => { try { await api("POST", "/api/master/leaves", { user_id: Number(u.value), start: s.value, end: e.value }); pageMaster(); } catch (er) { toast(er.message, true); } } }, "추가")),
      h("div", { class: "tbl", style: "max-width:640px" }, h("table", {}, h("thead", {}, h("tr", {}, ["이름", "시작일", "복직일", ""].map(x => h("th", {}, x)))), h("tbody", {}, list.map(x => {
        const ss = dateInput(x.start), ee = dateInput(x.end);
        return h("tr", {}, h("td", {}, x.name), h("td", {}, ss), h("td", {}, ee), h("td", {}, h("button", { class: "btn sm", onclick: async () => { await api("PUT", "/api/master/leaves", { id: x.id, start: ss.value, end: ee.value }); toast("저장했습니다"); } }, "저장")));
      })))));
  }
  if (tab === "s") {
    const S = M.settings;
    const items = [["hstart", "시간 기록 시작일", "date"], ["day_hours", "하루 기준 시간 (h)"], ["early_hours", "조퇴 차감 시간 (h)"], ["unit", "입력 단위 (h)"], ["over", "과부하 기준 (근무 시간율 초과, 1.2 = 120%)"], ["fit", "적정 기준 (이상)"], ["lhi", "업무 로드 높음 (이상)"], ["llo", "업무 로드 낮음 (미만)"], ["soon_days", "임박 (D-일 이내)"], ["done_keep_days", "완료 이슈를 PL 화면에 보이는 일수"], ["today_fix", "기준 날짜 고정 (비우면 오늘)", "date"]];
    const ins = items.map(([k, t, ty]) => ({ k, el: ty === "date" ? dateInput(S[k] || "") : h("input", { value: S[k] || "" }), t }));
    body.append(h("div", { class: "card", style: "max-width:640px" }, h("div", { class: "form" }, ins.flatMap(x => field(x.t, x.el))),
      h("div", { class: "row", style: "margin-top:12px" }, h("button", { class: "btn pri", onclick: async () => { try { await api("PUT", "/api/master/settings", Object.fromEntries(ins.map(x => [x.k, x.el.value]))); toast("저장했습니다"); M = await api("GET", "/api/meta"); } catch (e) { toast(e.message, true); } } }, "저장"))));
  }
  if (tab === "j") {
    const ins = M.judge.map((j, i) => ({ i, t: h("input", { class: "mini-in", value: j.text || "", style: "width:100%" }), a: h("input", { class: "mini-in", value: j.action || "", style: "width:100%" }) }));
    body.append(h("div", { class: "help" }, "근무 시간율 구분(과부하 · 적정 · 여유)과 업무 로드 구분(높음 · 중간 · 낮음)에 따라 보이는 판정 문구와 권장 조치입니다. 구분 기준값은 '기준값' 탭에서 고칩니다."),
      h("div", { class: "tbl", style: "max-width:980px" }, h("table", {}, h("thead", {}, h("tr", {}, ["근무 시간율", "업무 로드", "판정 문구", "권장 조치"].map(x => h("th", {}, x)))),
        h("tbody", {}, ins.map(x => h("tr", {}, h("td", { class: "nowrap" }, M.judge[x.i].rate), h("td", { class: "nowrap" }, M.judge[x.i].load), h("td", { style: "width:220px" }, x.t), h("td", {}, x.a)))))),
      h("div", { class: "row", style: "margin-top:10px" }, h("button", { class: "btn pri", onclick: async () => { try { await api("PUT", "/api/master/judge", { items: ins.map(x => ({ i: x.i, text: x.t.value, action: x.a.value })) }); toast("저장했습니다"); } catch (e) { toast(e.message, true); } } }, "저장")));
  }
  if (tab === "c") {
    const b = h("input", { class: "inp", placeholder: "대분류" }), m = h("input", { class: "inp", placeholder: "중분류" }), n = h("input", { class: "inp", placeholder: "소분류 (선택 목록에 보이는 이름)" });
    body.append(h("div", { class: "row", style: "margin-bottom:8px" }, b, m, n, h("button", { class: "btn pri", onclick: async () => { try { await api("POST", "/api/master/categories", { big: b.value, mid: m.value, name: n.value }); pageMaster(); } catch (e) { toast(e.message, true); } } }, "추가")),
      h("div", { class: "tbl" }, h("table", {}, h("thead", {}, h("tr", {}, ["대분류", "중분류", "업무 분류"].map(x => h("th", {}, x)))), h("tbody", {}, M.categories.map(c => h("tr", {}, h("td", {}, c.big), h("td", {}, c.mid), h("td", {}, c.name)))))));
  }
}

// ── 관리 ──
// 0.7.6: 이슈 폴더 — 번호를 누르면 파일 서버 폴더 경로를 복사 (브라우저 보안 때문에 사이트에서 폴더를 바로 열 수는 없음)
function folderPath(i) { return i?.folder && M.shareUnc ? M.shareUnc + "\\" + String(i.folder).replace(/\//g, "\\") : ""; }
function noLink(i, tag = "span", cls = "") {
  const pth = folderPath(i);
  if (!pth) return h(tag, { class: cls }, i.no);
  return h(tag, { class: (cls + " no-lnk").trim(), role: "button", tabindex: "0", title: (folderDirect() ? "눌러서 폴더 열기\n" : "눌러서 폴더 경로 복사\n") + pth, onclick: e => { e.stopPropagation(); copyFolder(i); } }, i.no, h("span", { class: "fd" }, "📁"));
}
// 0.7.9: 이 PC에 '폴더 바로 열기'를 설치했는지 (PC마다 다르므로 서버가 아니라 이 브라우저에 저장)
//   관리 > 이슈 폴더에서 'IT가 모든 PC에 배포함'을 켜면, 이 PC에서 따로 끄지 않은 한 바로 열기가 기본
function folderDirect(v) { try { if (v === undefined) { const x = localStorage.getItem("wm_folder_direct"); return x === null ? M.settings?.folder_direct_all === "1" : x === "1"; } localStorage.setItem("wm_folder_direct", v ? "1" : "0"); } catch { return v === undefined ? M.settings?.folder_direct_all === "1" : false; } }
// 0.8.0: 서식 없는 글자로 복사
async function copyText(txt) {
  try { await navigator.clipboard.writeText(txt); return true; }
  catch { const t = h("textarea", { style: "position:fixed;opacity:0" }); t.value = txt; document.body.append(t); t.select(); let ok = false; try { ok = document.execCommand("copy"); } catch {} t.remove(); return ok; }
}
const copyBtn = (txt, label = "📋 복사") => h("button", { class: "btn sm", title: "내용만 복사 (서식 없이)", onclick: async e => { e.stopPropagation(); toast(await copyText(txt) ? "복사했습니다" : "복사가 막혔습니다. 글을 끌어서 선택해 복사하세요", !1); } }, label);
async function copyFolder(i) {
  const pth = folderPath(i);
  if (folderDirect()) {   // workfolder: 링크 → PC에 설치한 처리기가 탐색기로 엶
    const a = h("a", { href: "workfolder:" + encodeURIComponent(String(i.folder)), style: "display:none" }); document.body.append(a); a.click(); a.remove();
    toast(`${i.no} 폴더를 여는 중… (안 열리면 내 정보 > 폴더 바로 열기 확인)`);
    return;
  }
  let ok = true;
  try { await navigator.clipboard.writeText(pth); } catch { const t = h("textarea", { style: "position:fixed;opacity:0" }); t.value = pth; document.body.append(t); t.select(); try { ok = document.execCommand("copy"); } catch { ok = false; } t.remove(); }
  modal(`${i.no} 폴더`, h("div", { class: "fold-pop" },
    h("div", { class: "fpath", title: "끌어서 선택해 복사할 수도 있습니다" }, pth),
    ok ? h("div", { class: "help" }, "경로를 복사했습니다. 키보드에서 ", h("b", {}, "Win + R"), " → ", h("b", {}, "Ctrl + V"), " → ", h("b", {}, "Enter"), " 를 누르면 탐색기에서 이 폴더가 열립니다.")
       : h("div", { class: "help" }, "복사가 막혔습니다. 위 경로를 끌어서 선택해 복사하세요."),
    h("div", { class: "muted small" }, "탐색기 주소창(Ctrl + L)에 붙여 넣어도 됩니다."),
    h("div", { class: "muted small" }, "누르자마자 폴더가 열리게 하려면: 오른쪽 위 내 정보 > '폴더 바로 열기'를 한 번 설치하세요.")), [{ text: "확인", cls: "pri" }]);
}
async function pageAdmin() {
  const tab = sessionStorage.getItem("atab") || "u";
  const T = (k, t) => h("button", { class: tab === k ? "on" : "", onclick: () => { sessionStorage.setItem("atab", k); pageAdmin(); } }, t);
  const body = h("div");
  app().replaceChildren(h("h1", {}, "관리"), h("div", { class: "tabs" }, T("u", "계정"), M.perms.master ? T("imp", "엑셀 가져오기") : "", T("mail", "메일 설정"), T("fold", "이슈 폴더"), T("b", "백업"), T("a", "변경 기록")), body);
  if (tab === "imp" && M.perms.master) {
    const f = h("input", { type: "file", accept: ".json,application/json" });
    const fromI = dateInput(""), toI = dateInput(""), webI = dateInput(M.settings.web_start || "2026-11-16");
    const info = h("div"), out = h("div");
    let seed = null;
    f.addEventListener("change", async () => {
      try { seed = JSON.parse(await f.files[0].text()); } catch { seed = null; return toast("가져오기 파일(seed.json)이 아닙니다", true); }
      // 파일 안의 날짜 범위 · 사람별 마지막 입력일
      const last = {}; let lo = "9999", hi = "";
      const see = (u, d) => { if (d < lo) lo = d; if (d > hi) hi = d; if (!last[u] || d > last[u]) last[u] = d; };
      for (const t of seed.tasks || []) for (const d of Object.keys(t.hours)) see(t.user, d);
      for (const i of seed.issues || []) for (const lg of i.logs || []) for (const d of Object.keys(lg.hours)) see(lg.user, d);
      fromI.value = lo === "9999" ? "" : lo; toI.value = hi;
      info.replaceChildren(h("div", { class: "help" }, `파일: ${seed.source || "-"} (${(seed.extracted || "").slice(0, 16)}) · 사람 ${seed.people?.length} · 업무 ${seed.tasks?.length} · 이슈 ${seed.issues?.length} · 시간이 있는 날짜 ${lo} ~ ${hi}`),
        h("div", { class: "small muted", style: "margin:4px 0 8px" }, "사람별 마지막 입력일: " + (seed.people || []).map(p => `${p.name.split(" ")[0]} ${(last[p.name] || "-").slice(5)}`).join(" · ")));
    });
    const show = (r, dry) => out.append(h("div", { class: "card", style: "margin-top:10px" }, h("b", {}, dry ? `미리보기 (${fromI.value} ~ ${toI.value} · 아직 바뀐 것 없음)` : "가져오기 완료"),
      h("div", { class: "small", style: "margin-top:6px" }, `새 계정 ${r.users} · 업무 새로 ${r.tasksNew} / 고침 ${r.tasksUpd} · 엑셀에서 없어져 숨김 ${r.hidden} · 기간 안 시간 ${r.hoursSet}칸 엑셀 값으로 · 이슈 새로 ${r.issuesNew} / 고침 ${r.issuesUpd} · 모델 추가 ${r.models} · 휴직 추가 ${r.leaves}`),
      r.renamed.length ? h("div", { class: "small", style: "margin-top:4px" }, "업무명이 바뀐 행 (같은 업무로 맞춤): " + r.renamed.slice(0, 15).join(" / ")) : "",
      r.issuesHidden.length ? h("div", { class: "small", style: "margin-top:4px" }, "엑셀 이슈 정리에서 없어져 숨긴 이슈 (기록은 남음): " + r.issuesHidden.join(" / ")) : "",
      r.webKeptHours || r.webKeptTasks?.length || r.webKeptIssues?.length ? h("div", { class: "small", style: "margin-top:4px" }, `웹 우선 (${r.webStart}~): 웹에 이미 있어 그대로 둔 시간 ${r.webKeptHours}칸` +
        (r.webKeptTasks.length ? ` · 웹에서 고친 업무 ${r.webKeptTasks.length}개 (${r.webKeptTasks.slice(0, 8).join(" / ")})` : "") + (r.webKeptIssues.length ? ` · 웹에서 고친 이슈 ${r.webKeptIssues.length}개 (${r.webKeptIssues.slice(0, 8).join(" / ")})` : "")) : "",
      r.skipped.length ? h("div", { class: "small err" }, "건너뜀: " + r.skipped.slice(0, 10).join(" / ")) : ""));
    const go = async dry => {
      if (!seed) return toast("먼저 파일을 고르세요", true);
      if (!dry && !(await confirmBox(`${fromI.value} ~ ${toI.value} 기간의 시간을 엑셀 값으로 맞추고, 업무 · 이슈 내용을 엑셀대로 고치거나 추가합니다.\n기간 밖 시간, 웹에서 만든 업무 · 이슈, 계정 · 비밀번호는 그대로입니다.\n시작 전에 자동 백업을 만듭니다.`))) return;
      if (!dry && !(await typeBox("엑셀 병행은 11/16에 끝났습니다. 정말 가져오려면 아래 칸에 '가져오기'를 입력하세요.", "가져오기"))) return;
      try { const r = await api("POST", "/api/admin/import", { seed, from: fromI.value, to: toI.value, dry, web_start: webI.value }); show(r, dry); if (!dry) { toast("가져왔습니다"); M = await api("GET", "/api/meta"); } } catch (e) { toast(e.message, true); }
    };
    body.append(h("div", { class: "help" }, "엑셀(팀장 파일)에서 만든 가져오기 파일(seed.json)로 웹 데이터를 엑셀에 맞춥니다. 파일을 고르면 들어 있는 날짜 범위가 기간에 자동으로 들어갑니다. 기간을 줄이면 그 날짜의 시간만 엑셀 값으로 바뀝니다 (업무 · 이슈 내용과 새 이슈는 기간과 상관없이 반영)."),
      h("div", { class: "card", style: "max-width:760px" }, h("div", { class: "form" }, ...field("가져오기 파일", f), ...field("반영할 기간", h("div", { class: "row" }, fromI, h("span", { class: "muted" }, "~"), toI)),
          ...field("웹 기준 시작일", h("div", { class: "row" }, webI, h("span", { class: "muted small" }, "이날부터는 웹 우선: 웹에 있는 시간은 그대로, 웹에 없을 때만 엑셀 값 · 이날 이후 웹에서 고친 업무 · 이슈 · 담당은 덮어쓰지 않음")))), info,
        h("div", { class: "row", style: "margin-top:12px" }, h("button", { class: "btn", onclick: () => go(true) }, "미리보기"), h("button", { class: "btn pri", onclick: () => go(false) }, "가져오기"))), out);
  }
  if (tab === "fold") {   // 0.7.6: 이슈 폴더 (파일 서버)
    let v = await api("GET", "/api/master/share");
    const unc = h("input", { class: "inp", value: v.unc, placeholder: "예: \\\\서버\\공유폴더\\이슈 자료 폴더", style: "max-width:560px" });
    const out = h("div");
    const draw = (res) => {
      out.replaceChildren(
        h("div", { class: "card", style: "margin-top:10px" },
          h("b", {}, v.ok ? "✔ 파일 서버 연결됨" : "✖ 연결 안 됨"), v.ok ? "" : h("div", { class: "small", style: "color:var(--bad,#c92a2a);margin-top:4px" }, v.why),
          h("div", { class: "small", style: "margin-top:6px" }, `이슈 ${v.total}건 중 폴더 연결 ${v.linked}건` + (v.none.length ? ` · 폴더 없음 ${v.none.length}건 (${v.none.slice(0, 12).join(", ")}${v.none.length > 12 ? " …" : ""})` : "")),
          v.pending.length ? h("div", { style: "margin-top:10px" }, h("b", {}, `손으로 옮겨 주세요 (${v.pending.length}) — 권한이 없어 시스템이 옮기지 못한 예전 폴더`),
            h("table", { class: "tbl small", style: "margin-top:6px" }, h("thead", {}, h("tr", {}, h("th", {}, "번호"), h("th", {}, "지금"), h("th", {}, "바꿀 위치 · 이름"))),
              h("tbody", {}, v.pending.map(x => h("tr", {}, h("td", {}, x.no), h("td", {}, x.from), h("td", {}, h("span", { class: "fpath" }, x.to.replace("/", " \\ "))))))),
            h("div", { class: "help" }, "옮긴 뒤 [지금 맞추기]를 누르면 새 위치로 연결됩니다 (30분마다 자동으로도 확인).")) : "",
          res ? h("div", { style: "margin-top:10px" }, h("b", {}, "방금 결과"), h("div", { class: "small" }, res.length ? res.map(x => `${x.no} ${x.result}${x.why ? ` (${x.why})` : ""}`).join(" · ") : "바뀐 것 없음")) : ""));
    };
    body.append(h("div", { class: "card" },
      h("h2", {}, "이슈 폴더 (파일 서버)"),
      h("div", { class: "help" }, "이슈를 등록하면 파일 서버에 ", h("b", {}, "모델 \\ 번호 이슈명"), " 폴더를 만듭니다. 이슈 번호를 누르면 그 폴더 경로가 복사됩니다. 시스템은 폴더를 만들기만 하고 파일은 읽지 · 지우지 않습니다."),
      h("div", { class: "form" }, ...field("탐색기 경로", unc)), h("div", { class: "muted small", style: "margin-top:4px" }, "팀원 PC에서 여는 주소입니다 (번호를 눌렀을 때 복사되는 경로의 앞부분). 비우면 설치 때 넣은 값"),
      h("div", { class: "row", style: "gap:6px;margin-top:8px;flex-wrap:wrap" },
        h("button", { class: "btn", onclick: async () => { v = await api("PUT", "/api/master/share", { unc: unc.value }); unc.value = v.unc; M.shareUnc = v.unc; toast("저장했습니다"); draw(); } }, "경로 저장"),
        h("button", { class: "btn", onclick: async () => { const r = await api("POST", "/api/master/share/test"); r.ok ? toast("'_연결시험' 폴더를 만들었습니다. 파일 서버에서 확인한 뒤 직접 지워 주세요") : toast(r.why, true); } }, "연결 시험"),
        h("button", { class: "btn pri", onclick: async () => { const r = await api("POST", "/api/master/share/sync"); if (!r.ok) return toast(r.why, true); v = r.view; draw(r.results.filter(x => x.result !== "있음")); } }, "지금 맞추기")),
      (() => { const c = h("input", { type: "checkbox", checked: M.settings?.folder_direct_all === "1" });
        c.addEventListener("change", async () => { await api("PUT", "/api/master/share", { unc: unc.value, direct_all: c.checked }); M.settings.folder_direct_all = c.checked ? "1" : "0"; toast(c.checked ? "모든 사람: 📁 를 누르면 바로 열기 (각자 내 정보에서 끌 수 있음)" : "각자 내 정보에서 설치 · 체크한 PC만 바로 열기"); });
        return h("label", { class: "chk", style: "margin-top:10px;display:block" }, c, " IT가 '폴더 바로 열기'를 모든 PC에 배포함 — 📁 를 누르면 기본으로 폴더를 바로 엽니다"); })(),
      h("div", { class: "help", style: "margin-top:6px" }, "[지금 맞추기]: 폴더가 없는 이슈는 만들고, 맨 위에 번호만으로 있는 예전 폴더(예: 26-012)는 모델 폴더 안으로 옮기며 이름을 바꿉니다. 업무관리를 켤 때와 30분마다 자동으로도 합니다. 이슈명 · 모델을 나중에 바꿔도 폴더 이름은 그대로 둡니다."),
      out));
    draw();
    return;
  }
  if (tab === "mail") {
    const c = await api("GET", "/api/admin/mail");
    const f = { smtp_host: h("input", { value: c.smtp_host, placeholder: "예: mail.회사.co.kr 또는 IP" }), smtp_port: h("input", { value: c.smtp_port, style: "max-width:120px" }),
      smtp_secure: sel([["0", "보통 (25 · 587, STARTTLS 자동)"], ["1", "SSL (465)"]], c.smtp_secure), smtp_user: h("input", { value: c.smtp_user, placeholder: "로그인이 필요 없으면 비움" }),
      smtp_pass: h("input", { type: "password", placeholder: c.smtp_pass_set ? "(저장됨 · 바꿀 때만 입력)" : "" }), smtp_tls_check: sel([["1", "확인함 (기본)"], ["0", "확인 안 함 (사내 인증서일 때)"]], c.smtp_tls_check),
      mail_from: h("input", { value: c.mail_from, placeholder: "예: 업무관리 <noreply@회사.co.kr>" }), mail_domain: h("input", { value: c.mail_domain, placeholder: "예: company.co.kr (이 도메인 메일만 등록 허용 · 비우면 제한 없음)" }) };
    const to = h("input", { class: "inp", placeholder: "시험 메일 받을 주소", style: "max-width:300px" });
    body.append(h("div", { class: "help" }, "비밀번호 찾기 인증번호를 보낼 사내 메일 서버(SMTP)입니다. 값은 IT팀에 받습니다 (서버 주소 · 포트 · 보내는 계정). 비밀번호는 데이터 파일에 저장되므로 보내기 전용 계정을 권합니다."),
      h("div", { class: "card", style: "max-width:720px" }, h("div", { class: "form" }, ...field("SMTP 서버", f.smtp_host), ...field("포트", f.smtp_port), ...field("보안", f.smtp_secure), ...field("계정", f.smtp_user), ...field("계정 비밀번호", f.smtp_pass), ...field("인증서 확인", f.smtp_tls_check), ...field("보내는 사람", f.mail_from), ...field("회사 메일 도메인", f.mail_domain)),
        h("div", { class: "row", style: "margin-top:12px" }, h("button", { class: "btn pri", onclick: async () => { const b = Object.fromEntries(Object.entries(f).map(([k, el]) => [k, el.value])); if (!b.smtp_pass) delete b.smtp_pass; try { await api("PUT", "/api/admin/mail", b); toast("저장했습니다"); } catch (e) { toast(e.message, true); } } }, "저장"),
          to, h("button", { class: "btn", onclick: async () => { try { await api("POST", "/api/admin/mail/test", { to: to.value.trim() }); toast("시험 메일을 보냈습니다"); } catch (e) { toast(e.message, true); } } }, "시험 메일 보내기"))));
    // 0.8.4: 업무 지정 메일 — 서버 설정이 끝나고 시험 메일이 오면 켬
    const ma = sel([["0", "보내지 않음"], ["1", "보냄"]], c.mail_assign), md = sel([["0", "꺼 둠 (본인이 내 정보에서 켬)"], ["1", "켜 둠 (본인이 끌 수 있음)"]], c.mail_assign_default), mc = sel([["0", "처음 지정할 때만"], ["1", "지정 + 변경 (제목 · 목표일 등)"]], c.mail_assign_change);
    body.append(h("h2", {}, "업무 지정 메일"), h("div", { class: "card", style: "max-width:720px" },
      h("div", { class: "help" }, "업무 · 이슈 하위 업무가 지정되면 받는 사람 회사 메일로도 알립니다 (사이트 팝업 · 🔔은 그대로). 위 메일 서버 설정과 시험 메일이 된 뒤에 켜세요. 메일이 안 나가도 사이트는 멈추지 않고 변경 기록에 '업무 메일 실패'로 남습니다."),
      h("div", { class: "form" }, ...field("업무 지정 메일", ma), ...field("개인 설정 기본값", md), ...field("보내는 때", mc)),
      h("div", { class: "row", style: "margin-top:12px" }, h("button", { class: "btn pri", onclick: async () => { try { await api("PUT", "/api/admin/mail", { mail_assign: ma.value, mail_assign_default: md.value, mail_assign_change: mc.value }); M = await api("GET", "/api/meta"); toast("저장했습니다"); } catch (e) { toast(e.message, true); } } }, "저장"))));
  }
  if (tab === "u") {
    M = await api("GET", "/api/meta");
    const showTemp = (who, pw) => modal("처음 비밀번호", h("div", {}, h("p", {}, `${who} 의 처음 비밀번호:`), h("div", { style: "font-size:26px;font-weight:700;letter-spacing:3px;font-family:Consolas,monospace" }, pw), h("p", { class: "muted small" }, "본인에게 직접 전달하세요 (메신저 · 메일에 남기지 않기를 권합니다). 처음 로그인할 때 새 비밀번호로 바꿉니다. 이 창을 닫으면 다시 볼 수 없고, 파일로도 남지 않습니다.")), []);
    const files = M.acctFiles ? await api("GET", "/api/admin/acctfiles") : [];
    if (files.length) body.append(h("div", { class: "help warn" }, h("b", {}, "보안: 예전 버전에서 만든 계정표 파일이 데이터 폴더에 남아 있습니다 "), `(${files.join(", ")}). 처음 비밀번호가 적혀 있으니 계정을 나눠 줬다면 지우세요. `,
      h("button", { class: "btn sm danger", onclick: async () => { if (!(await confirmBox("계정표 파일을 지웁니다. (아직 로그인 안 한 사람은 '비밀번호 초기화'로 새로 받으면 됩니다)"))) return; const r = await api("DELETE", "/api/admin/acctfiles"); toast(`${r.deleted.length}개 지웠습니다`); M.acctFiles = 0; pageAdmin(); } }, "지금 지우기")));
    const noPw = M.users.filter(u => u.active && !u.has_pw).length;
    if (noPw) body.append(h("div", { class: "help" }, `처음 비밀번호가 아직 없는 계정 ${noPw}개 → '처음 비밀번호 만들기'를 눌러 나온 비밀번호를 본인에게 전달하세요.`));
    const ROLE_OPT = [["member", "팀원"], ["pl", "PL"], ["lead", "팀장"], ["exec", "임원"], ["master", "마스터"]];
    const rows = M.users.filter(u => !u.removed).map(u => {
      const role = sel(ROLE_OPT, u.role, { class: "mini-in" });
      const until = dateInput(u.role_until || "");   // 0.8.3: 임시 권한 끝나는 날 (그날 원래 권한으로)
      const tmpTag = u.role_back ? h("div", { class: "small muted" }, `임시 · ${u.role_until}에 ${roleKo[u.role_back]}(으)로`) : "";
      const part = sel(["", ...M.parts], u.part, { class: "mini-in" }); const title = h("input", { class: "mini-in", value: u.title || "", style: "width:70px" });
      const name = h("input", { class: "mini-in", value: u.name, style: "width:110px" });
      const act = h("input", { type: "checkbox", checked: !!u.active });
      const email = h("input", { class: "mini-in", value: u.email || "", style: "width:190px", placeholder: "회사 메일" });
      const joined = dateInput(u.joined || ""), left = dateInput(u.left_on || "");
      return h("tr", { class: u.gone ? "muted" : "" }, h("td", {}, u.login, u.gone ? [" ", badge("done", "퇴사")] : !u.has_pw ? [" ", badge("warn", "비밀번호 없음")] : u.must_change ? [" ", badge("", "처음 로그인 전")] : ""), h("td", {}, name), h("td", {}, title), h("td", {}, part), h("td", {}, role, tmpTag), h("td", { title: "권한을 바꾸고 날짜를 넣으면 그날 원래 권한으로 자동으로 돌아갑니다 (비우면 지금 권한 그대로)" }, until), h("td", {}, email), h("td", {}, joined), h("td", {}, left), h("td", { class: "c" }, act),
        h("td", { class: "nowrap" }, h("button", { class: "btn sm", onclick: async () => { try {
          if (left.value && left.value !== (u.left_on || "") && !(await confirmBox(`${u.name}: 퇴사일 ${left.value}\n다음 날부터 로그인이 막히고 업무로드 · 사람별 · 담당 고르기 목록에서 빠집니다. 입력한 기록은 그대로 남습니다.`))) return;
          await api("PUT", `/api/admin/users/${u.id}`, { name: name.value, title: title.value, part: part.value, role: role.value, role_until: until.value, active: act.checked, email: email.value.trim(), joined: joined.value, left_on: left.value }); toast("저장했습니다"); M = await api("GET", "/api/meta"); pageAdmin(); } catch (e) { toast(e.message, true); } } }, "저장"), " ",
          h("button", { class: "btn sm", onclick: async () => { if (u.has_pw && !(await confirmBox(`${u.name} 비밀번호를 초기화할까요?`))) return; try { const r = await api("POST", `/api/admin/users/${u.id}/reset`, {}); showTemp(u.name, r.temp); pageAdmin(); } catch (e) { toast(e.message, true); } } }, u.has_pw ? "비밀번호 초기화" : "처음 비밀번호 만들기"),
          u.left_on && u.left_on <= M.today && u.id !== M.user.id ? [" ", h("button", { class: "btn sm danger", title: "계정 목록에서 지웁니다 (퇴사일까지의 기록은 남음)", onclick: async () => {
            if (!(await confirmBox(`${u.name} (${u.login}) 계정을 목록에서 지웁니다.\n퇴사일 ${u.left_on}까지의 업무 · 시간 · 이슈 기록은 업무로드 · 이슈에 그대로 남고, 이 계정으로는 로그인할 수 없습니다.\n(아래 '삭제한 계정'에서 되살릴 수 있습니다)`))) return;
            try { await api("POST", `/api/admin/users/${u.id}/remove`, { removed: true }); toast("지웠습니다"); M = await api("GET", "/api/meta"); pageAdmin(); } catch (e) { toast(e.message, true); } } }, "삭제")] : ""));
    });
    // 0.8.3: 목록에서 지운 계정 (기록은 남음) — 접어 둠 · 되살리기
    const removed = M.users.filter(u => u.removed);
    const removedBox = removed.length ? foldable("acct-removed", `삭제한 계정 (${removed.length})`, h("div", { class: "tbl", style: "max-width:720px" }, h("table", {}, h("thead", {}, h("tr", {}, ["아이디", "이름", "퇴사일", "삭제한 때", ""].map(x => h("th", {}, x)))),
      h("tbody", {}, removed.map(u => h("tr", { class: "muted" }, h("td", {}, u.login), h("td", {}, u.name), h("td", {}, u.left_on || ""), h("td", { class: "small" }, u.removed_at || ""),
        h("td", {}, h("button", { class: "btn sm", onclick: async () => { try { await api("POST", `/api/admin/users/${u.id}/remove`, { removed: false }); toast("되살렸습니다 (퇴사 상태 그대로)"); M = await api("GET", "/api/meta"); pageAdmin(); } catch (e) { toast(e.message, true); } } }, "되살리기"))))))), false) : "";
    const nl = h("input", { class: "inp", style: "width:150px", placeholder: "아이디 (예: 홍길동)" }), nn = h("input", { class: "inp", style: "width:180px", placeholder: "이름 (예: 홍길동 선임)" }), nt = h("input", { class: "inp", style: "width:90px", placeholder: "직급" }), np = sel(["", ...M.parts], ""), nr = sel(ROLE_OPT, "member"), nj = dateInput(M.today);
    body.append(h("div", { class: "tbl" }, h("table", {}, h("thead", {}, h("tr", {}, ["아이디", "이름", "직급", "파트", "권한", "임시 끝", "회사 메일", "입사일", "퇴사일", "사용", ""].map(x => h("th", {}, x)))), h("tbody", {}, rows))), removedBox,
      h("h2", {}, "계정 추가 (입사)"), h("div", { class: "row" }, nl, nn, nt, np, nr, h("span", { class: "muted small" }, "입사일"), nj, h("button", { class: "btn pri", onclick: async () => { try { const r = await api("POST", "/api/admin/users", { login: nl.value, name: nn.value, title: nt.value, part: np.value, role: nr.value, joined: nj.value }); showTemp(nn.value, r.temp); M = await api("GET", "/api/meta"); pageAdmin(); } catch (e) { toast(e.message, true); } } }, "추가")),
      h("div", { class: "help" }, "PL = 그 파트 모델의 이슈를 등록 · 관리 · 업무 지정 · 팀장 = 모든 화면 (개인 업무 화면 없음 · 받은 업무) · 임원 = 팀장과 같음 + 임원 · 팀장끼리 업무 지정 (임원 권한은 마스터만 줌 · 임원 계정은 마스터 · 임원만 고침) · 마스터 = 팀장과 같은 권한 + 본인 업무 화면 (마스터는 여러 명 가능 · 마스터만 다른 사람에게 줄 수 있음).",
        h("br"), "임시 권한: 권한을 바꾸고 '임시 끝'에 날짜를 넣어 저장하면 그날 원래 권한으로 자동으로 돌아갑니다 (본인 · 마스터에게 🔔). 날짜를 비우고 저장하면 지금 권한으로 굳습니다.",
        h("br"), "삭제: 퇴사일이 오늘이거나 지난 계정만 [삭제]가 보입니다. 목록에서만 빠지고, 퇴사일까지의 기록은 업무로드 · 이슈에 그대로 남습니다.",
        h("br"), "입사: 계정 추가 때 입사일을 넣으면 그 전 날짜는 기준 시간 · 미입력에서 빠집니다. 퇴사: 퇴사일을 넣고 저장하면 다음 날부터 로그인이 막히고 업무로드 · 사람별 · 담당 고르기 목록에서 빠집니다 (퇴사 전 기간을 고르면 그 기간 집계에는 들어감 · 기록은 그대로)."));
  }
  if (tab === "b") {
    const b = await api("GET", "/api/admin/backups");
    body.append(h("div", { class: "help" }, "서버는 매일 처음 켜질 때와 30분마다 확인해서 하루 한 번 자동 백업합니다 (최근 90개 보관). 백업 파일(.db)은 데이터 전체입니다."),
      h("div", { class: "row", style: "margin-bottom:10px" }, h("button", { class: "btn pri", onclick: async () => { const r = await api("POST", "/api/admin/backups", {}); toast(`백업: ${r.name}`); pageAdmin(); } }, "지금 백업")),
      h("div", { class: "tbl", style: "max-width:700px" }, h("table", {}, h("thead", {}, h("tr", {}, ["백업 파일", "크기", ""].map(x => h("th", {}, x)))), h("tbody", {}, b.list.map(x => h("tr", {}, h("td", {}, x.name), h("td", { class: "num" }, Math.round(x.size / 1024) + " KB"), h("td", {}, h("a", { href: `/api/admin/backups/${encodeURIComponent(x.name)}` }, "내려받기"))))))));
  }
  if (tab === "a") {
    const list = await api("GET", "/api/admin/audit?limit=400");
    body.append(h("div", { class: "tbl" }, h("table", {}, h("thead", {}, h("tr", {}, ["시각", "누가", "작업", "대상", "내용"].map(x => h("th", {}, x)))), h("tbody", {}, list.map(a => h("tr", {}, h("td", { class: "small" }, a.at), h("td", {}, a.name || "-"), h("td", {}, a.action), h("td", { class: "small" }, a.target), h("td", { class: "small" }, (a.detail || "").slice(0, 300))))))));
  }
}

boot().catch(() => showLogin());

