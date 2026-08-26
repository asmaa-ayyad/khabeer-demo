const KEY = "khabeer-flow-demo-v3";
const clientName = () => t("name.sarah");
const providerName = () => t("name.omar");
const serviceName = () => t("service.electrical");
const problemText = () => t("problem.text");
const proBio = () => t("bio.text");
const proField = () => t("field.electrical");
const proSpec = () => t("spec.electrical");
const proSkills = () => [t("skill.wiring"), t("skill.panels"), t("skill.loads")];
const clientMsg = () => t("chat.client");
const providerReply = () => t("chat.provider");
const agreeClient = () => t("chat.agreeClient");
const agreeExpert = () => t("chat.agreeExpert");

const defaultState = () => ({
  request: null,
  messages: [],
  notifications: { client: [], provider: [] },
  providerActivated: false,
});

let state = load();
let demoRunning = false;
let demoToken = 0;
let currentRole = "client";
let signupRole = "client";
let analyzingBio = false;
let chatReturnTo = null;
let voiceOn = true;
let voPersona = "male";
let userHasGestured = false;
let voMap = {};
let voToken = 0;
let currentUtterance = null;
let voPlayer = null;
let bedPlayer = null;
let bedPlaying = false;
let useProviderBed = false;
let useClientBed = false;
let talkWait = Promise.resolve();
const CLIENT_VO_ENDS = [7.56, 11.66, 18.72, 26.86, 31.38, 37.98, 42.54, 47.52, 55.32, 63.28, 69.82, 75.98, 83.44, 90.12];
function clientVoSrc() {
  return "assets/vo/client-full.mp3?v=796";
}
function clientVoLines() {
  return Array.from({ length: 14 }, (_, i) => t(`vo.c${String(i + 1).padStart(2, "0")}`));
}
function providerVoSrc() {
  return lang === "en" ? "assets/vo/provider-full-en.mp3?v=694" : "assets/vo/provider-full.mp3?v=570";
}

function providerVoDuration() {
  return lang === "en" ? 117480 : 116832;
}

function providerVoLines() {
  return Array.from({ length: 20 }, (_, i) => t(`vo.p${String(i + 1).padStart(2, "0")}`));
}
const SILENT_WAV =
  "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";

const LIGHT = new Set(["client-home", "provider-home", "chat"]);
const PROVIDER = new Set([
  "login",
  "pro-about",
  "pro-work",
  "provider-home",
  "provider-profile",
  "provider-stats",
  "my-services",
  "requests",
  "request-details",
  "active-service",
  "provider-notifications",
]);
const CLIENT = new Set([
  "signup",
  "complete-profile",
  "client-home",
  "ai-assistant",
  "ai-record",
  "ai-analyze",
  "ai-suggest",
  "search",
  "search-results",
  "expert-profile",
  "request-service",
  "client-requests",
  "notifications",
  "client-profile",
  "success",
]);

function load() {
  const params = new URLSearchParams(location.search);
  if (params.get("embed") === "1" || params.get("screen")) {
    return defaultState();
  }
  try {
    return { ...defaultState(), ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {
    return defaultState();
  }
}

function save() {
  if (new URLSearchParams(location.search).get("embed") === "1") return;
  localStorage.setItem(KEY, JSON.stringify(state));
}

function $(sel, root = document) {
  return root.querySelector(sel);
}

function $$(sel, root = document) {
  return [...root.querySelectorAll(sel)];
}

function isOnScreen(el) {
  return !!(el && el.getClientRects().length);
}

function pick(sel, root = document) {
  if (typeof sel !== "string") return sel;
  const nodes = $$(sel, root);
  return nodes.find(isOnScreen) || nodes[0] || null;
}

window.bindHids = function bindHids() {
  const rtl = document.documentElement.getAttribute("dir") !== "ltr";
  document.querySelectorAll("[data-hid]").forEach((el) => el.removeAttribute("id"));
  const used = new Set();
  document.querySelectorAll("[data-hid]").forEach((el) => {
    const hid = el.getAttribute("data-hid");
    if (!hid || used.has(hid)) return;
    const inShot = el.closest(".shot-ui");
    const inHtml = el.closest(".html-ui");
    if (inShot && !(rtl && el.closest(".has-shot"))) return;
    if (inHtml && rtl && el.closest(".has-shot")) return;
    el.id = hid;
    used.add(hid);
  });
};

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function hold(ms) {
  return wait(voiceOn ? Math.min(380, ms) : ms);
}

function readVoicePref() {
  const params = new URLSearchParams(location.search);
  if (params.get("voice") === "0") return false;
  if (params.get("voice") === "1") return true;
  return true;
}

function parseFlowParam() {
  const raw = (new URLSearchParams(location.search).get("flow") || "").trim().toLowerCase();
  if (raw.startsWith("provider")) return "provider";
  if (raw.startsWith("client")) return "client";
  if (raw.startsWith("full")) return "full";
  return "";
}

async function loadVoMap() {
  try {
    voMap = await fetch("assets/vo/map.json").then((r) => r.json());
  } catch {
    voMap = {};
  }
}

function ensureVoPlayer() {
  if (voPlayer) return voPlayer;
  voPlayer = new Audio();
  voPlayer.preload = "auto";
  voPlayer.volume = 1;
  return voPlayer;
}

function ensureBedPlayer() {
  if (bedPlayer) return bedPlayer;
  bedPlayer = new Audio();
  bedPlayer.preload = "auto";
  bedPlayer.volume = 1;
  return bedPlayer;
}

function stopBed() {
  bedPlaying = false;
  useProviderBed = false;
  useClientBed = false;
  if (!bedPlayer) return;
  try {
    bedPlayer.pause();
    bedPlayer.currentTime = 0;
  } catch {
    /* ignore */
  }
}

function voFileForText(text) {
  if (voMap[text]) return voMap[text];
  const table = I18N[lang] || {};
  for (const [key, val] of Object.entries(table)) {
    if (val !== text || !key.startsWith("vo.")) continue;
    const id = key.slice(3);
    if (id === "test") return lang === "en" ? "assets/vo/test-en.mp3" : "assets/vo/test.mp3";
    if (lang === "en") return `assets/vo/${id}-en.mp3`;
    return `assets/vo/${id}.mp3`;
  }
  if (lang === "ar" && text === t("vo.test")) return "assets/vo/test.mp3";
  if (lang === "en" && text === t("vo.test")) return "assets/vo/test-en.mp3";
  return null;
}

async function startClientBed() {
  if (!voiceOn || lang === "en") return;
  const player = ensureBedPlayer();
  try {
    player.pause();
    player.currentTime = 0;
  } catch {
    /* ignore */
  }
  useClientBed = true;
  bedPlaying = true;
  player.src = clientVoSrc();
  player.currentTime = 0;
  player.onended = () => {
    bedPlaying = false;
  };
  try {
    await player.play();
  } catch {
    useClientBed = false;
    bedPlaying = false;
  }
}

async function waitClientBedUntil(endSec) {
  const token = voToken;
  const player = bedPlayer;
  if (!useClientBed || !player) {
    await wait(Math.max(800, Math.round(endSec * 1000)));
    return;
  }
  if (player.currentTime >= endSec - 0.05) return;
  while (token === voToken && useClientBed && player.currentTime + 0.05 < endSec) {
    if (player.ended) break;
    await wait(40);
  }
}

async function startProviderBed() {
  if (!voiceOn || lang === "en") return;
  const player = ensureBedPlayer();
  try {
    player.pause();
    player.currentTime = 0;
  } catch {
    /* ignore */
  }
  useProviderBed = true;
  bedPlaying = true;
  player.src = providerVoSrc();
  player.currentTime = 0;
  player.onended = () => {
    bedPlaying = false;
  };
  try {
    await player.play();
    window.__khabeerBedStarted = true;
  } catch {
    bedPlaying = false;
  }
}

function providerLineMs(text) {
  const lines = providerVoLines();
  const total = lines.reduce((n, line) => n + line.length, 0) || 1;
  const share = String(text).length / total;
  return Math.max(2200, Math.round(providerVoDuration() * share));
}

function unlockAudio() {
  userHasGestured = true;
  unlockSpeech();
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) {
      if (!window.__khabeerAudioCtx) window.__khabeerAudioCtx = new Ctx();
      window.__khabeerAudioCtx.resume?.();
    }
  } catch {
    /* ignore */
  }
  try {
    const ping = new Audio(SILENT_WAV);
    ping.muted = true;
    ping.play()?.catch(() => {});
  } catch {
    /* ignore */
  }
}

function armVoice() {
  voiceOn = true;
  saveVoicePref();
  updateVoiceBtn();
  unlockAudio();
}

function saveVoicePref() {
  try {
    localStorage.setItem("khabeer-vo", voiceOn ? "1" : "0");
  } catch {
    /* ignore */
  }
}

function updateVoiceBtn() {
  const btn = $("#btn-toggle-voice");
  if (!btn) return;
  btn.textContent = voiceOn ? t("dock.voiceOn") : t("dock.voiceOff");
  btn.setAttribute("aria-pressed", voiceOn ? "true" : "false");
  btn.classList.toggle("voice-on", voiceOn);
}

function setCaption() {
  const el = $("#vo-caption");
  if (!el) return;
  el.hidden = true;
  el.textContent = "";
}

function pickVoice() {
  if (!window.speechSynthesis) return null;
  const voices = speechSynthesis.getVoices();
  if (lang === "en") {
    return voices.find((v) => /^en[-_]US/i.test(v.lang)) || voices.find((v) => /^en/i.test(v.lang)) || null;
  }
  const arabic = voices.filter((v) => /^ar/i.test(v.lang) || /arabic/i.test(v.name));
  if (!arabic.length) return null;
  if (voPersona === "female") {
    return (
      arabic.find((v) => /hoda|huda|zariyah|salma|female/i.test(v.name)) ||
      arabic.find((v) => /ar[-_]EG/i.test(v.lang)) ||
      arabic[0]
    );
  }
  return (
    arabic.find((v) => /naayf|nayef|taha|faris|male/i.test(v.name)) ||
    arabic.find((v) => /ar[-_]SA/i.test(v.lang)) ||
    arabic[0]
  );
}

function unlockSpeech() {
  if (!window.speechSynthesis) return;
  try {
    speechSynthesis.resume();
  } catch {
    /* ignore */
  }
}

function stopSpeak() {
  voToken += 1;
  talkWait = Promise.resolve();
  stopBed();
  try {
    if (voPlayer) {
      voPlayer.pause();
      voPlayer.removeAttribute("src");
      voPlayer.load?.();
    }
  } catch {
    /* ignore */
  }
  try {
    speechSynthesis.cancel();
  } catch {
    /* ignore */
  }
  currentUtterance = null;
  setCaption("");
}

function captionMs(text) {
  return Math.min(5200, 1200 + String(text).length * 62);
}

function playVoFile(src, token) {
  const player = ensureVoPlayer();
  return new Promise((resolve, reject) => {
    const done = (ok) => {
      player.onended = null;
      player.onerror = null;
      if (token !== voToken) {
        resolve();
        return;
      }
      if (ok) resolve();
      else reject(new Error("audio"));
    };
    player.onended = () => done(true);
    player.onerror = () => done(false);
    player.muted = false;
    player.src = src;
    const play = player.play();
    if (play && play.catch) play.catch(() => done(false));
  });
}

function speakBrowser(text, token) {
  return new Promise((resolve) => {
    if (!window.speechSynthesis || token !== voToken) {
      wait(captionMs(text)).then(resolve);
      return;
    }
    const voice = pickVoice();
    const u = new SpeechSynthesisUtterance(text);
    currentUtterance = u;
    u.lang = voice?.lang || (lang === "en" ? "en-US" : "ar-SA");
    u.rate = 1;
    u.pitch = 1;
    u.volume = 1;
    if (voice) u.voice = voice;
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (currentUtterance === u) currentUtterance = null;
      resolve();
    };
    u.onend = finish;
    u.onerror = finish;
    try {
      speechSynthesis.resume();
      setTimeout(() => {
        if (token !== voToken) {
          finish();
          return;
        }
        speechSynthesis.speak(u);
      }, 60);
    } catch {
      wait(captionMs(text)).then(finish);
      return;
    }
    wait(Math.max(4000, Math.min(14000, 900 + text.length * 95))).then(finish);
  });
}

async function speak(text) {
  if (!voiceOn || !text) return;
  const token = ++voToken;
  setCaption();
  if (useProviderBed) {
    await wait(providerLineMs(text));
    return;
  }
  if (useClientBed) {
    const idx = clientVoLines().indexOf(text);
    const end = idx >= 0 ? CLIENT_VO_ENDS[idx] : CLIENT_VO_ENDS[CLIENT_VO_ENDS.length - 1];
    await waitClientBedUntil(end);
    return;
  }
  const src = voFileForText(text);
  if (src) {
    try {
      await playVoFile(src, token);
      return;
    } catch {
      /* fall through */
    }
  }
  if (lang === "en") {
    await speakBrowser(text, token);
  }
}

async function narrate(token, text, action) {
  if (!still(token) || !text) return false;
  await talkWait;
  if (!still(token)) return false;
  if (voiceOn) {
    talkWait = speak(text);
    await wait(160);
  }
  if (!still(token)) return false;
  if (typeof action === "function") await action();
  return still(token);
}

async function waitTalk() {
  try {
    await talkWait;
  } catch {
    /* ignore */
  }
  talkWait = Promise.resolve();
}

async function waitForVoiceGesture(token) {
  if (!voiceOn || userHasGestured) {
    if (voiceOn) unlockAudio();
    return still(token);
  }
  const gate = $("#vo-gate");
  if (!gate) {
    unlockAudio();
    return still(token);
  }
  gate.hidden = false;
  return new Promise((resolve) => {
    const playBtn = $("#vo-gate-btn");
    const skipBtn = $("#vo-gate-skip");
    const finish = (keepVoice) => {
      cleanup();
      if (!keepVoice) {
        voiceOn = false;
        saveVoicePref();
        updateVoiceBtn();
      } else {
        armVoice();
      }
      gate.hidden = true;
      userHasGestured = true;
      resolve(still(token));
    };
    const onPlay = () => finish(true);
    const onSkip = () => finish(false);
    const tick = setInterval(() => {
      if (!still(token)) {
        cleanup();
        gate.hidden = true;
        resolve(false);
      }
    }, 200);
    const cleanup = () => {
      clearInterval(tick);
      playBtn?.removeEventListener("click", onPlay);
      skipBtn?.removeEventListener("click", onSkip);
    };
    playBtn?.addEventListener("click", onPlay);
    skipBtn?.addEventListener("click", onSkip);
  });
}

function show(id, anim) {
  const next = document.getElementById(id);
  if (!next) return;
  if (PROVIDER.has(id)) currentRole = "provider";
  if (CLIENT.has(id)) currentRole = "client";
  $$(".screen.active").forEach((el) => el.classList.remove("active", "fade", "back"));
  if (anim === "fade") next.classList.add("fade");
  if (anim === "back") next.classList.add("back");
  next.classList.add("active");
  document.body.dataset.status = LIGHT.has(id) ? "light" : "dark";
  const shotOn =
    document.documentElement.dir !== "ltr" && next.classList.contains("has-shot");
  document.body.classList.toggle("use-shots", shotOn);
  if (typeof window.bindHids === "function") window.bindHids();
  if (id === "chat") renderChat();
  if (id === "notifications") renderNotifs("client");
  if (id === "provider-notifications") renderNotifs("provider");
  if (id === "provider-home") {
    syncProviderHome();
    renderRecentHome();
  }
  if (id === "my-services") renderMyServices();
  if (id === "request-details") syncRequestDetails();
  if (
    ["client-home", "client-requests", "provider-home", "requests", "request-details"].includes(id)
  ) {
    renderDynamic();
  }
  const box = scrollTarget(id);
  if (box) box.scrollTop = 0;
}

function tapTarget(el) {
  if (!el) return;
  const device = $("#device");
  const d = device.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  const dot = document.createElement("div");
  dot.className = "tap";
  dot.style.left = `${r.left - d.left + r.width / 2}px`;
  dot.style.top = `${r.top - d.top + r.height / 2}px`;
  device.appendChild(dot);
  setTimeout(() => dot.remove(), 560);
}

async function tap(el) {
  if (typeof el === "string") el = pick(el);
  if (!el) return;
  tapTarget(el);
  await wait(280);
  el.click();
  await wait(420);
}

function scrollTarget(sel) {
  if (!sel) return null;
  if (typeof sel !== "string") return sel;
  const direct = $(sel);
  const screen = document.getElementById(sel.replace(/^#/, ""));
  const rtl = document.documentElement.dir !== "ltr";
  const candidates = [
    ".shot-scroll",
    ".scroll",
    ".details-scroll",
    ".home-sheet",
    ".home-body",
  ];
  let box = null;
  if (screen) {
    for (const s of candidates) {
      const n = screen.querySelector(s);
      if (!n) continue;
      if (n.closest(".shot-ui") && !(rtl && screen.classList.contains("has-shot"))) continue;
      if (n.closest(".html-ui") && rtl && screen.classList.contains("has-shot")) continue;
      box = n;
      break;
    }
  }
  const pickEl = box || direct;
  if (pickEl && pickEl.scrollHeight - pickEl.clientHeight > 8) return pickEl;
  return pickEl;
}

async function scrollEl(sel, duration = 1600, to = "end") {
  const el = scrollTarget(sel);
  if (!el) return;
  const max = Math.max(0, el.scrollHeight - el.clientHeight);
  const target = to === "end" ? max : to === "start" ? 0 : Number(to) || 0;
  if (max <= 8 || Math.abs(target - el.scrollTop) <= 8) return;
  const start = el.scrollTop;
  const t0 = performance.now();
  await new Promise((resolve) => {
    function step(now) {
      const p = Math.min(1, (now - t0) / duration);
      const ease = 1 - Math.pow(1 - p, 3);
      el.scrollTop = start + (target - start) * ease;
      if (p < 1) requestAnimationFrame(step);
      else resolve();
    }
    requestAnimationFrame(step);
  });
}

async function reveal(sel, { duration = 1400, back = false, pause = 450 } = {}) {
  const el = scrollTarget(sel);
  if (!el) return;
  await wait(80);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  await scrollEl(el, duration, "end");
  await wait(pause);
  if (back) {
    await scrollEl(el, Math.max(700, Math.round(duration * 0.7)), "start");
    await wait(280);
  }
}

function resetToSplash({ stopDemo = false } = {}) {
  if (stopDemo) {
    demoToken += 1;
    demoRunning = false;
  }
  stopSpeak();
  $("#vo-gate") && ($("#vo-gate").hidden = true);
  state = defaultState();
  save();
  clearForms();
  renderDynamic();
  show("splash", "fade");
}

async function typeInto(input, text, speed = 42) {
  if (!input) return;
  const wrap = input.closest(".field, .textarea, .search-pill, .bio-box, .select-field, .shot-ui");
  wrap?.classList.add("focused");
  input.classList.toggle("has-text", false);
  input.value = "";
  for (const ch of text) {
    input.value += ch;
    if (input.classList.contains("shot-problem") && input.value.trim()) {
      input.classList.add("has-text");
    }
    await wait(speed);
  }
  wrap?.classList.remove("focused");
}

function addNotif(audience, title, body) {
  state.notifications[audience].unshift({
    id: Date.now() + Math.random(),
    title,
    body,
    time: t("time.now"),
    unread: true,
  });
  save();
}

function submitRequest() {
  const ac = currentRole === "client" || signupRole === "client";
  state.request = {
    id: "req-1",
    client: clientName(),
    provider: ac ? t("name.ahmed") : providerName(),
    service: ac ? t("service.acTech") : serviceName(),
    status: "pending",
    kind: ac ? "ac" : "electrical",
    problem: $("#in-problem")?.value || (ac ? t("problem.ac") : problemText()),
  };
  addNotif("client", t("notif.sentTitle"), t("notif.sentBody"));
  addNotif("provider", t("notif.newTitle"), t("notif.newBody", { name: clientName() }));
  save();
  renderDynamic();
}

function acceptRequest() {
  if (!state.request) submitRequest();
  state.request.status = "accepted";
  addNotif("client", t("notif.acceptedTitle"), t("notif.acceptedBody", { name: providerName() }));
  save();
  syncRequestDetails();
  renderMyServices();
  renderRecentHome();
  renderDynamic();
}

function finishService() {
  if (!state.request) return;
  state.request.status = "completed";
  save();
  syncRequestDetails();
  renderMyServices();
  renderRecentHome();
  $("#complete-overlay")?.classList.add("show");
}

function requestCard(forProvider) {
  const req = state.request;
  if (!req) return `<p class="empty">${t("empty.orders")}</p>`;
  const badge =
    req.status === "accepted"
      ? `<span class="badge ok">${t("badge.ok")}</span>`
      : forProvider
        ? `<span class="badge new">${t("badge.new")}</span>`
        : `<span class="badge wait">${t("badge.wait")}</span>`;
  const title = forProvider ? req.client : req.provider;
  const go = forProvider ? ` data-go="request-details"` : "";
  return `<article class="req"${go}>
    <div style="display:flex;justify-content:space-between;gap:10px">
      <div>
        <h4 style="font-size:14px">${title}</h4>
        <div class="meta">${req.service}</div>
      </div>
      ${badge}
    </div>
    <p class="muted" style="margin-top:8px">${req.problem}</p>
  </article>`;
}

function renderDynamic() {
  const req = state.request;
  const banner = $("#client-accepted-banner");
  $("#client-bell-dot")?.classList.toggle("hidden", !state.notifications.client.some((n) => n.unread));
  $("#prov-bell-dot")?.classList.toggle("hidden", !state.notifications.provider.some((n) => n.unread));

  if (banner) {
    if (req?.status === "accepted") {
      banner.classList.remove("hidden");
      banner.textContent = t("accepted.banner", { name: providerName() });
    } else {
      banner.classList.add("hidden");
    }
  }

  const clientList = $("#client-request-list");
  if (clientList) renderClientOrders();

  const count = $("#open-req-count");
  if (count) count.textContent = req && req.status !== "accepted" ? "1" : "0";

  const preview = $("#home-request-preview");
  const plist = $("#provider-request-list");
  const card = requestCard(true);
  if (preview) preview.innerHTML = req ? card : `<p class="empty">${t("empty.clients")}</p>`;
  if (plist) plist.innerHTML = req ? card : `<p class="empty">${t("empty.clients")}</p>`;

  const badge = $("#detail-badge");
  if (badge && req) {
    badge.className = req.status === "accepted" ? "badge ok" : "badge new";
    badge.textContent = req.status === "accepted" ? t("badge.ok") : t("badge.new");
  }
}

function plainNotifTitle(title) {
  return String(title || "").replace(/<\/?b>/gi, "");
}

function renderNotifs(audience) {
  const list = audience === "client" ? $("#notif-list") : $("#prov-notif-list");
  if (!list) return;
  const items = state.notifications[audience];
  if (!items.length) {
    list.innerHTML = `<p class="empty">${t("empty.notifs")}</p>`;
    return;
  }
  list.innerHTML = items
    .map((n) => {
      const go = audience === "provider" ? n.go || "request-details" : "";
      const goAttr = go ? ` data-go="${go}"` : "";
      return `<div class="n-card n-row ${n.unread ? "unread" : ""}"${goAttr}>
        <h4>${plainNotifTitle(n.title)}</h4>
        <p>${n.body}</p>
        <time>${n.time}</time>
      </div>`;
    })
    .join("");
}

function syncProviderHome() {
  const live = !!state.providerActivated;
  $("#home-pending")?.classList.toggle("hidden", live);
  $("#home-active")?.classList.toggle("hidden", !live);
}

function activateProviderHome() {
  state.providerActivated = true;
  save();
  syncProviderHome();
  renderRecentHome();
}

function recentCard(name, status, kind, go) {
  const pill = kind === "done" ? "green" : "blue";
  return `<article class="svc-mini"${go ? ` data-go="request-details"` : ""}>
    <div class="top">
      <div class="who"><img src="assets/avatar-sarah.svg" alt="" />${name}</div>
      <span class="pill ${pill}">${status}</span>
    </div>
    <p class="desc">${problemText()}</p>
    <div class="meta-row">
      <span><img src="assets/icons/date.svg" alt="" />23/4/2025</span>
      <span><img src="assets/icons/time.svg" alt="" />${t("ms.timeVal")}</span>
      <span><img src="assets/icons/locations.svg" alt="" />${t("recent.addr")}</span>
    </div>
  </article>`;
}

function renderRecentHome() {
  const box = $("#home-recent-list");
  if (!box) return;
  const extra =
    recentCard(t("name.mohammed"), t("recent.run"), "run") + recentCard(t("name.khaled"), t("recent.done"), "done");
  if (state.request?.status === "accepted") {
    box.innerHTML = recentCard(clientName(), t("recent.run"), "run", true) + extra;
  } else if (state.request?.status === "completed") {
    box.innerHTML = recentCard(clientName(), t("recent.done"), "done", true) + extra;
  } else {
    box.innerHTML = extra;
  }
}

function myServiceCard(statusKey, name = clientName(), clickable = true, extra = {}) {
  const map = {
    new: { label: t("ms.newLabel"), cls: "wait" },
    progress: { label: t("ms.progressLabel"), cls: "run" },
    done: { label: t("ms.doneLabel"), cls: "done" },
    cancel: { label: t("ms.cancelLabel"), cls: "cancel" },
  };
  const meta = map[statusKey] || map.progress;
  if (extra.label) meta.label = extra.label;
  const order = extra.order || "2220255";
  const avatar =
    extra.avatar || (name === clientName() ? "assets/avatar-sarah.svg" : "assets/avatar-omar.svg");
  const reason = extra.reason
    ? `<div class="ms-sec">
        <div class="k">${t("ms.cancelReason")}</div>
        <div class="v">${extra.reason}</div>
      </div>`
    : "";
  const whoLabel = extra.whoLabel || t("ms.client");
  const issue = extra.problem || problemText();
  const spec = extra.spec
    ? `<div class="spec"><img src="assets/icons/speciality.svg" alt="" /> ${extra.spec}</div>`
    : "";
  const verified = extra.verified
    ? `<img class="v-ico" src="assets/icons/verified.svg" alt="" />`
    : "";
  return `<article class="ms-card"${clickable ? ` data-go="request-details"` : ""}>
    <div class="ms-head">
      <span class="st ${meta.cls}">${meta.label}</span>
      <span class="oid">${t("ms.orderNo")} <b>#${order}</b></span>
    </div>
    <div class="ms-body">
      <div class="ms-sec">
        <div class="k">${t("ms.problem")}</div>
        <div class="v">${issue}</div>
      </div>
      ${reason}
      <div class="ms-dt">
        <div class="ms-dt-col">
          <div class="k">${t("req.date")}</div>
          <div class="val"><img src="assets/icons/date.svg" alt="" />23/4/2025</div>
        </div>
        <div class="ms-dt-col">
          <div class="k">${t("req.time")}</div>
          <div class="val"><img src="assets/icons/time.svg" alt="" />${t("ms.timeVal")}</div>
        </div>
      </div>
      <div class="ms-sec">
        <div class="k">${t("req.address")}</div>
        <div class="val"><img src="assets/icons/locations.svg" alt="" />${t("ms.addrVal")}</div>
      </div>
      <div class="ms-sec last">
        <div class="k">${whoLabel}</div>
        <div class="who"><img src="${avatar}" alt="" /><div class="ms-who-copy"><strong>${name}${verified}</strong>${spec}</div></div>
      </div>
    </div>
  </article>`;
}

function renderClientOrders() {
  const list = $("#client-request-list");
  if (!list) return;
  const expert = state.request?.provider || t("name.ahmed");
  const issue = state.request?.problem || t("problem.ac");
  const who = t("ms.expert");
  list.innerHTML = [
    myServiceCard("progress", expert, false, {
      whoLabel: who,
      problem: issue,
      avatar: "assets/design/photos/expert-3.jpg",
      order: "2220255",
      spec: t("spec.acFix"),
      verified: true,
    }),
    myServiceCard("new", t("name.mohammed"), false, {
      whoLabel: who,
      problem: t("problem.ac"),
      avatar: "assets/design/photos/expert-mohammed-ali.png",
      order: "2220256",
      label: t("orders.wait"),
      spec: t("spec.electrical"),
      verified: true,
    }),
    myServiceCard("done", t("name.omar"), false, {
      whoLabel: who,
      avatar: "assets/design/photos/expert-omar.png",
      order: "2220257",
      spec: t("spec.plumb"),
    }),
    myServiceCard("cancel", t("name.khaled"), false, {
      whoLabel: who,
      reason: t("orders.cancelReason"),
      avatar: "assets/design/photos/expert-khaled.png",
      order: "2220258",
      spec: t("spec.telecom"),
    }),
  ].join("");
}

function renderMyServices(filter = "all") {
  const list = $("#my-services-list");
  if (!list) return;
  const st = state.request?.status;
  if (!state.providerActivated) {
    list.innerHTML = `<p class="empty">${t("ms.empty")}</p>`;
    return;
  }
  const liveKey = st === "completed" ? "done" : st === "accepted" ? "progress" : "new";
  const cards = [
    {
      key: "new",
      name: liveKey === "new" ? clientName() : t("name.engMohammed"),
      clickable: liveKey === "new",
      order: "2220255",
      avatar: liveKey === "new" ? "assets/avatar-sarah.svg" : "assets/design/photos/expert-mohammed-ali.png",
    },
    {
      key: "progress",
      name: liveKey === "progress" ? clientName() : t("name.engMohammed"),
      clickable: liveKey === "progress",
      order: "2220255",
      avatar: liveKey === "progress" ? "assets/avatar-sarah.svg" : "assets/design/photos/expert-mohammed-ali.png",
    },
    {
      key: "done",
      name: liveKey === "done" ? clientName() : t("name.engMohammed"),
      clickable: liveKey === "done",
      order: "2220255",
      avatar: liveKey === "done" ? "assets/avatar-sarah.svg" : "assets/design/photos/expert-mohammed-ali.png",
    },
    {
      key: "cancel",
      name: t("name.engMohammed"),
      clickable: false,
      order: "2220255",
      avatar: "assets/design/photos/expert-mohammed-ali.png",
      reason: t("notif.pCancelBody"),
    },
  ];
  const shown = filter === "all" ? cards : cards.filter((c) => c.key === filter);
  list.innerHTML = shown.length
    ? shown.map((c) => myServiceCard(c.key, c.name, c.clickable, c)).join("")
    : `<p class="empty">${t("ms.emptyFilter")}</p>`;
  const newCount = cards.filter((c) => c.key === "new").length;
  const progressCount = cards.filter((c) => c.key === "progress").length;
  $$("#ms-filters button").forEach((b) => {
    const f = b.dataset.filter;
    b.classList.toggle("on", f === filter);
    if (f === "all") b.textContent = `${t("search.all")} (${cards.length})`;
    if (f === "new") b.textContent = `${t("ms.newLabel")} (${newCount})`;
    if (f === "progress") b.textContent = `${t("ms.progressLabel")} (${progressCount})`;
  });
}

function syncRequestDetails() {
  const statusVal = state.request?.status;
  const accepted = statusVal === "accepted";
  const done = statusVal === "completed";
  const title = $("#details-title");
  const status = $("#details-status");
  if (title) title.textContent = accepted || done ? t("details.service") : t("details.new");
  if (status) {
    status.textContent = done
      ? t("details.statusDone")
      : accepted
      ? t("details.statusRun")
      : t("details.statusNew");
    status.className = done ? "pill green" : "pill blue";
  }
  $("#details-actions-new")?.classList.toggle("hidden", accepted || done);
  $("#details-actions-progress")?.classList.toggle("hidden", !accepted || done);
  const back = $("#details-back");
  if (back) back.dataset.go = accepted || done ? "my-services" : "provider-notifications";
}

function ensureProviderRequest() {
  if (!state.request) {
    state.request = {
      id: "req-1",
      client: clientName(),
      provider: providerName(),
      service: serviceName(),
      status: "pending",
      problem: problemText(),
    };
  }
  if (!state.notifications.provider.some((n) => n.go)) {
    state.notifications.provider = [
      {
        id: "n-new",
        title: t("notif.pNewTitle", { name: clientName() }),
        body: t("notif.pNewBody"),
        time: t("time.5m"),
        unread: true,
        icon: "my-orders.svg",
        tone: "blue",
        go: "request-details",
      },
      {
        id: "n-rate",
        title: t("notif.pRateTitle", { name: t("name.mohammed") }),
        body: t("notif.pRateBody"),
        time: t("time.yesterday"),
        unread: false,
        icon: "star.svg",
        tone: "gold",
        go: "provider-home",
      },
      {
        id: "n-cancel",
        title: t("notif.pCancelTitle"),
        body: t("notif.pCancelBody"),
        time: t("time.oct7"),
        unread: false,
        icon: "x-close.svg",
        tone: "red",
        go: "my-services",
      },
      {
        id: "n-alert",
        title: t("notif.pAlertTitle"),
        body: t("notif.pAlertBody"),
        time: t("time.oct7"),
        unread: false,
        icon: "alert.svg",
        tone: "red",
        go: "provider-profile",
      },
    ];
  }
  save();
}

function seedAgreementChat() {
  state.messages = [
    { from: "sarah", text: agreeClient(), at: Date.now() },
    { from: "omar", text: agreeExpert(), at: Date.now() },
  ];
  save();
}

function renderChat() {
  const box = $("#chat-bubbles");
  if (!box) return;
  const providerView = currentRole === "provider";
  const title = $("#chat-title");
  const back = $("#chat-back");
  const avatar = $("#chat-avatar");
  if (title) title.textContent = providerView ? clientName() : (state.request?.provider || providerName());
  if (avatar) {
    if (providerView) avatar.src = "assets/avatar-sarah.svg";
    else if (state.request?.kind === "ac") avatar.src = "assets/design/photos/expert-3.jpg";
    else avatar.src = "assets/design/photos/expert-omar.png";
  }
  box.innerHTML = `<div class="day">${t("chat.today")}</div>`;
  if (back) back.dataset.go = chatReturnTo || (providerView ? "provider-home" : "client-home");
  state.messages.forEach((m) => {
    const mine = providerView ? m.from === "omar" : m.from === "sarah";
    const div = document.createElement("div");
    div.className = `bubble ${mine ? "me" : "them"}`;
    div.textContent = m.text;
    box.appendChild(div);
  });
  box.scrollTop = box.scrollHeight;
}

function sendChat(from, text) {
  state.messages.push({ from, text, at: Date.now() });
  save();
  renderChat();
}

function syncAnalyzeIcon() {
  const has = !!$("#in-bio")?.value.trim();
  const icon = $("#analyze-icon");
  if (icon) icon.src = has ? "assets/icons/send.svg" : "assets/icons/microphone.svg";
}

function setSkills(list) {
  const wrap = $("#skill-wrap");
  if (!wrap) return;
  wrap.innerHTML =
    list
      .map((s) => `<span class="skill-chip">${s}<button type="button" tabindex="-1">×</button></span>`)
      .join("") + `<span class="skill-add" id="skill-add">${t("pro.addSvc")}</span>`;
}

function resetProProfile() {
  analyzingBio = false;
  const bio = $("#in-bio");
  if (bio) bio.value = "";
  const exp = $("#in-exp");
  if (exp) exp.value = "";
  ["val-field", "val-spec"].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove("filled");
    el.textContent = id === "val-field" ? t("pro.fieldPh") : t("pro.spec");
  });
  setSkills([]);
  $("#ai-loading")?.classList.add("hidden");
  $("#ai-success")?.classList.add("hidden");
  if ($("#btn-save-pro")) $("#btn-save-pro").disabled = true;
  if ($("#btn-next-work")) $("#btn-next-work").disabled = true;
  const images = $("#work-images");
  const files = $("#work-files");
  if (images) images.innerHTML = "";
  if (files) files.innerHTML = "";
  syncAnalyzeIcon();
}

function applyProAboutFilled() {
  const bio = $("#in-bio");
  if (bio) bio.value = proBio();
  const field = $("#val-field");
  if (field) {
    field.textContent = proField();
    field.classList.add("filled");
  }
  const spec = $("#val-spec");
  if (spec) {
    spec.textContent = proSpec();
    spec.classList.add("filled");
  }
  const exp = $("#in-exp");
  if (exp) exp.value = "8";
  setSkills(proSkills());
  $("#ai-loading")?.classList.add("hidden");
  $("#ai-success")?.classList.add("hidden");
  if ($("#btn-save-pro")) $("#btn-save-pro").disabled = false;
  syncAnalyzeIcon();
}

function fillWorkImages() {
  const box = $("#work-images");
  if (!box || box.children.length) return;
  ["assets/work-1.svg", "assets/work-2.svg", "assets/work-3.svg"].forEach((src) => {
    const img = document.createElement("img");
    img.src = src;
    img.alt = t("work.alt");
    box.appendChild(img);
  });
  if ($("#btn-next-work")) $("#btn-next-work").disabled = false;
}

function fillWorkFiles() {
  const box = $("#work-files");
  if (!box || box.children.length) return;
  box.innerHTML = `<div class="file-card"><span class="file-badge">PDF</span>${t("file.cert")}</div>`;
  if ($("#btn-next-work")) $("#btn-next-work").disabled = false;
}

async function analyzeProBio() {
  if (analyzingBio) return;
  analyzingBio = true;
  const bio = $("#in-bio");
  if (bio && !bio.value.trim()) {
    await typeInto(bio, proBio(), 16);
  }
  syncAnalyzeIcon();
  $("#ai-success")?.classList.add("hidden");
  $("#ai-loading")?.classList.remove("hidden");
  await wait(1500);
  $("#ai-loading")?.classList.add("hidden");
  $("#ai-success")?.classList.remove("hidden");
  const field = $("#val-field");
  if (field) {
    field.textContent = proField();
    field.classList.add("filled");
  }
  await wait(280);
  const spec = $("#val-spec");
  if (spec) {
    spec.textContent = proSpec();
    spec.classList.add("filled");
  }
  await wait(220);
  const exp = $("#in-exp");
  if (exp) exp.value = "8";
  await wait(220);
  setSkills(proSkills());
  if ($("#btn-save-pro")) $("#btn-save-pro").disabled = false;
  analyzingBio = false;
  await wait(1600);
  $("#ai-success")?.classList.add("hidden");
}

function setLang(next) {
  lang = next === "en" ? "en" : "ar";
  const params = new URLSearchParams(location.search);
  params.set("lang", lang);
  const q = params.toString();
  history.replaceState(null, "", `${location.pathname}${q ? `?${q}` : ""}${location.hash}`);
  applyI18n();
  localizeDemoCopy();
  updateVoiceBtn();
}

function toggleLang() {
  setLang(lang === "en" ? "ar" : "en");
}

function localizeMessages() {
  const keys = ["chat.client", "chat.provider", "chat.agreeClient", "chat.agreeExpert"];
  const map = {};
  keys.forEach((k) => {
    map[I18N.ar[k]] = k;
    map[I18N.en[k]] = k;
  });
  state.messages.forEach((m) => {
    const key = map[m.text];
    if (key) m.text = t(key);
  });
}

function localizeDemoCopy() {
  if (state.request) {
    state.request.client = clientName();
    if (state.request.kind === "ac") {
      state.request.provider = t("name.ahmed");
      state.request.service = t("service.acTech");
      state.request.problem = t("problem.ac");
    } else {
      state.request.provider = providerName();
      state.request.service = serviceName();
      state.request.problem = problemText();
    }
  }
  if (state.notifications.provider.length) {
    state.notifications.provider = [];
    ensureProviderRequest();
  }
  if (state.notifications.client.length) {
    const had = state.notifications.client.length;
    state.notifications.client = [];
    if (state.request || had) {
      addNotif("client", t("notif.sentTitle"), t("notif.sentBody"));
      if (state.request?.status === "accepted") {
        addNotif("client", t("notif.acceptedTitle"), t("notif.acceptedBody", { name: providerName() }));
      }
      if (state.messages.length) {
        addNotif("client", t("notif.msgTitle"), t("notif.msgBody", { name: providerName() }));
      }
    }
  }
  localizeMessages();
  if ($("#in-bio")?.value.trim()) applyProAboutFilled();
  const search = $("#in-search");
  if (search?.value.trim()) search.value = t("demo.searchQ");
  const first = $("#in-first");
  if (first?.value.trim()) {
    first.value = signupRole === "provider" ? t("demo.omarFirst") : t("demo.sarahFirst");
  }
  const last = $("#in-last");
  if (last?.value.trim()) {
    last.value = signupRole === "provider" ? t("demo.omarLast") : t("demo.sarahLast");
  }
  if ($("#in-country")?.value.trim()) $("#in-country").value = t("demo.country");
  if ($("#in-city")?.value.trim()) $("#in-city").value = t("demo.city");
  if ($("#in-problem")?.value.trim()) {
    $("#in-problem").value = state.request?.kind === "ac" ? t("problem.ac") : problemText();
  }
  const searchQ = $("#in-search-q");
  if (searchQ) searchQ.value = t("demo.searchQ");
  renderDynamic();
  renderNotifs("client");
  renderNotifs("provider");
  renderMyServices();
  renderRecentHome();
  renderChat();
  syncRequestDetails();
  syncProviderHome();
}

function onLogout() {
  if (demoRunning) {
    show("splash", "fade");
    return;
  }
  resetToSplash({ stopDemo: false });
}

function bindNav() {
  document.addEventListener(
    "click",
    (e) => {
      const tog = e.target.closest(".js-lang-toggle");
      if (!tog) return;
      e.preventDefault();
      e.stopPropagation();
      toggleLang();
    },
    true
  );
  document.addEventListener("click", (e) => {
    const chip = e.target.closest("#ms-filters [data-filter]");
    if (chip) {
      $$("#ms-filters button").forEach((b) => b.classList.toggle("on", b === chip));
      renderMyServices(chip.dataset.filter);
      return;
    }
    const go = e.target.closest("[data-go]");
    if (!go || go.closest(".dock")) return;
    if (go.id === "btn-client") signupRole = "client";
    if (go.id === "btn-provider") signupRole = "provider";
    if (go.id === "btn-signup") {
      if (signupRole === "provider") {
        resetProProfile();
        show("pro-about");
      } else {
        show("client-home", "fade");
      }
      return;
    }
    const target = go.getAttribute("data-go");
    if (go.classList.contains("n-card") && go.parentElement) {
      const idx = [...go.parentElement.children].indexOf(go);
      if (state.notifications.provider[idx]) {
        state.notifications.provider[idx].unread = false;
        save();
      }
    }
    if (target === "chat") {
      const active = $(".screen.active")?.id;
      if (active && active !== "chat") chatReturnTo = active;
    }
    show(target);
  });

  $("#btn-analyze-bio")?.addEventListener("click", () => {
    analyzeProBio();
  });
  $("#btn-save-pro")?.addEventListener("click", () => {
    if ($("#btn-save-pro")?.disabled) return;
    show("pro-work");
  });
  $("#btn-add-images")?.addEventListener("click", () => fillWorkImages());
  $("#btn-add-files")?.addEventListener("click", () => fillWorkFiles());
  $("#btn-next-work")?.addEventListener("click", () => {
    if ($("#btn-next-work")?.disabled) return;
    state.providerActivated = false;
    ensureProviderRequest();
    show("provider-home", "fade");
    if (!demoRunning) {
      setTimeout(() => {
        if (!demoRunning && !state.providerActivated) activateProviderHome();
      }, 2800);
    }
  });

  $("#splash")?.addEventListener("click", () => {
    if (!demoRunning) show("role", "fade");
  });

  $$("[data-hid='btn-submit-request']").forEach((el) => {
    el.addEventListener("click", () => {
      submitRequest();
      $("#confirm-overlay")?.classList.add("show");
    });
  });
  const closeConfirm = () => {
    $("#confirm-overlay")?.classList.remove("show");
    show("client-home", "fade");
  };
  $("#btn-confirm-ok")?.addEventListener("click", closeConfirm);
  $("#btn-confirm-ok-shot")?.addEventListener("click", closeConfirm);
  $("#btn-accept")?.addEventListener("click", () => {
    acceptRequest();
  });
  $("#btn-send-msg")?.addEventListener("click", () => {
    chatReturnTo = "request-details";
    seedAgreementChat();
    show("chat");
  });
  $("#btn-finish-service")?.addEventListener("click", () => {
    finishService();
  });
  $("#btn-complete-ok")?.addEventListener("click", () => {
    $("#complete-overlay")?.classList.remove("show");
    show("my-services", "fade");
  });
  $("#btn-send")?.addEventListener("click", () => {
    const input = $("#in-chat");
    const text = input?.value.trim();
    if (!text) return;
    sendChat(currentRole === "provider" ? "omar" : "sarah", text);
    input.value = "";
  });

  $("#btn-logout")?.addEventListener("click", onLogout);
  $$("[data-hid='btn-client-logout']").forEach((el) => el.addEventListener("click", onLogout));

  const on = (id, fn) => {
    const el = document.getElementById(id);
    if (el) el.onclick = fn;
  };
  on("start-client-flow", () => startInteractive("client"));
  on("start-provider-flow", () => startInteractive("provider"));
  on("start-client-demo", () => {
    armVoice();
    runClientDemo();
  });
  on("start-provider-demo", () => {
    armVoice();
    runProviderDemo();
  });
  const voiceBtn = $("#btn-toggle-voice");
  if (voiceBtn) {
    voiceBtn.onclick = () => {
      voiceOn = !voiceOn;
      saveVoicePref();
      updateVoiceBtn();
      if (!voiceOn) stopSpeak();
      else {
        armVoice();
        speak(t("vo.test"));
      }
    };
  }
  $("#btn-test-voice")?.addEventListener("click", () => {
    armVoice();
    speak(t("vo.test"));
  });
  on("btn-reset", () => resetToSplash({ stopDemo: true }));
  on("btn-video", () => document.body.classList.toggle("video-mode"));
}

function clearForms() {
  [
    "in-first",
    "in-last",
    "in-email",
    "in-pass",
    "in-confirm",
    "in-country",
    "in-city",
    "in-search",
    "in-problem",
    "in-login-email",
    "in-login-pass",
    "in-chat",
    "in-bio",
    "in-exp",
  ].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = "";
  });
  const terms = $("#in-terms");
  if (terms) terms.checked = false;
  $("#confirm-overlay")?.classList.remove("show");
  $("#complete-overlay")?.classList.remove("show");
  resetProProfile();
}

function startInteractive(role) {
  demoToken += 1;
  demoRunning = false;
  currentRole = role;
  signupRole = role;
  show(role === "client" ? "splash" : "role", "fade");
}

function still(token) {
  return demoRunning && token === demoToken;
}

async function tickRec(seconds = 4) {
  const el = $("#rec-time");
  if (!el) return;
  for (let i = 0; i <= seconds; i += 1) {
    el.textContent = `00:${String(i).padStart(2, "0")}`;
    await wait(380);
  }
}

async function runClientDemo() {
  const token = ++demoToken;
  demoRunning = true;
  currentRole = "client";
  signupRole = "client";
  voPersona = "male";
  stopSpeak();
  clearForms();
  show("splash", "fade");
  if (!(await waitForVoiceGesture(token))) return;
  if (voiceOn && lang !== "en") await startClientBed();
  if (!still(token)) return;

  const fillSignup = async () => {
    await typeInto($("#in-first"), t("demo.sarahFirst"));
    await typeInto($("#in-last"), t("demo.sarahLast"));
    await typeInto($("#in-email"), "sarah@example.com", 32);
    await typeInto($("#in-pass"), "Khabeer1!", 40);
    await typeInto($("#in-confirm"), "Khabeer1!", 40);
    await reveal("#signup");
  };
  const termsSignup = async () => {
    await tap("#in-terms");
    if ($("#in-terms")) $("#in-terms").checked = true;
    await wait(250);
    await tap("#btn-signup");
  };
  const goHomeAnalyze = async () => {
    await reveal("#client-home", { back: true });
    await tap("#btn-analyze-home");
  };
  const describeRecord = async () => {
    await reveal("#ai-assistant", { duration: 900, pause: 220 });
    await tap("#btn-ai-mic");
    await tickRec(3);
    await tap("#btn-ai-stop");
  };
  const analyzing = async () => {
    await wait(1800);
    show("ai-suggest", "fade");
  };
  const pickExpert = async () => {
    await reveal("#ai-suggest");
    await tap("#suggest-ahmed");
  };
  const viewProfile = async () => {
    await reveal("#expert-profile");
    await scrollEl("#expert-profile", 1400);
    await wait(280);
  };
  const sendRequest = async () => {
    await tap("#btn-request");
    await typeInto($("#in-problem"), t("problem.ac"), 16);
    await reveal("#request-service");
    await tap("#btn-submit-request");
  };
  const confirmSent = async () => {
    await wait(900);
    await tap(document.documentElement.dir === "ltr" ? "#btn-confirm-ok" : "#btn-confirm-ok-shot");
  };
  const goSearch = async () => {
    await tap('#client-home .tabbar [data-go="search"]');
    await reveal("#search");
    await typeInto($("#in-search"), t("demo.searchQ"), 40);
    const q = $("#in-search-q");
    if (q) q.value = t("demo.searchQ");
    await wait(220);
    show("search-results");
  };
  const goOrders = async () => {
    await tap('#search-results .tabbar [data-go="client-requests"]');
    await reveal("#client-requests", { back: true });
  };
  const goSettingsOut = async () => {
    await tap('#client-requests .tabbar [data-go="client-profile"]');
    await reveal("#client-profile", { duration: 1400 });
    await tap("#btn-client-logout");
  };

  const steps =
    lang === "en"
      ? [
          ["vo.c01", async () => { await wait(500); show("role", "fade"); }],
          ["vo.c02", async () => tap("#btn-client")],
          ["vo.c03", fillSignup],
          ["vo.c04", termsSignup],
          ["vo.c05", goHomeAnalyze],
          ["vo.c06", describeRecord],
          ["vo.c07", analyzing],
          ["vo.c08", pickExpert],
          ["vo.c09", viewProfile],
          ["vo.c10", sendRequest],
          ["vo.c11", confirmSent],
          ["vo.c12", goSearch],
          ["vo.c13", goOrders],
          ["vo.c14", goSettingsOut],
          ["vo.c15", async () => show("splash", "fade")],
        ]
      : [
          ["vo.c01", async () => { await wait(500); show("role", "fade"); }],
          ["vo.c02", async () => tap("#btn-client")],
          ["vo.c03", async () => { await fillSignup(); await termsSignup(); }],
          ["vo.c04", goHomeAnalyze],
          ["vo.c05", describeRecord],
          ["vo.c06", analyzing],
          ["vo.c07", pickExpert],
          ["vo.c08", viewProfile],
          ["vo.c09", sendRequest],
          ["vo.c10", confirmSent],
          ["vo.c11", goSearch],
          ["vo.c12", goOrders],
          ["vo.c13", goSettingsOut],
          ["vo.c14", async () => show("splash", "fade")],
        ];

  for (const [key, action] of steps) {
    if (!(await narrate(token, t(key), action))) return;
  }
  await waitTalk();
  demoRunning = false;
  window.__khabeerDemoDone = true;
}

async function runProviderDemo() {
  const token = ++demoToken;
  demoRunning = true;
  currentRole = "provider";
  signupRole = "provider";
  voPersona = "male";
  stopSpeak();
  state.providerActivated = false;
  state.messages = [];
  state.notifications.provider = [];
  state.request = {
    id: "req-1",
    client: clientName(),
    provider: providerName(),
    service: serviceName(),
    status: "pending",
    problem: problemText(),
  };
  ensureProviderRequest();
  clearForms();
  show("role", "fade");
  if (!(await waitForVoiceGesture(token))) return;
  if (voiceOn && lang !== "en") await startProviderBed();
  if (!still(token)) return;
  if (
    !(await narrate(token, t("vo.p01"), async () => {
      await wait(400);
    }))
  )
    return;
  if (
    !(await narrate(token, t("vo.p02"), async () => {
      await tap("#btn-provider");
    }))
  )
    return;
  if (
    !(await narrate(token, t("vo.p03"), async () => {
      await typeInto($("#in-first"), t("demo.omarFirst"));
      await typeInto($("#in-last"), t("demo.omarLast"));
      await typeInto($("#in-email"), "omar@example.com", 32);
      await typeInto($("#in-pass"), "Khabeer1!", 40);
      await typeInto($("#in-confirm"), "Khabeer1!", 40);
      await reveal("#signup");
    }))
  )
    return;
  if (
    !(await narrate(token, t("vo.p04"), async () => {
      await tap("#in-terms");
      if ($("#in-terms")) $("#in-terms").checked = true;
      await wait(250);
      await tap("#btn-signup");
    }))
  )
    return;
  if (
    !(await narrate(token, t("vo.p05"), async () => {
      await typeInto($("#in-bio"), proBio(), 16);
      syncAnalyzeIcon();
      tapTarget($("#btn-analyze-bio"));
      await analyzeProBio();
      await reveal("#pro-about");
    }))
  )
    return;
  if (
    !(await narrate(token, t("vo.p06"), async () => {
      await tap("#btn-save-pro");
    }))
  )
    return;
  if (
    !(await narrate(token, t("vo.p07"), async () => {
      await tap("#btn-add-images");
      await wait(350);
      await tap("#btn-add-files");
      await reveal("#pro-work");
    }))
  )
    return;
  if (
    !(await narrate(
      token,
      t("vo.p08"),
      async () => {
        await tap("#btn-next-work");
        await wait(1800);
        activateProviderHome();
      }
    ))
  )
    return;
  if (
    !(await narrate(token, t("vo.p09"), async () => {
      await reveal("#provider-home", { back: true });
    }))
  )
    return;
  if (
    !(await narrate(token, t("vo.p10"), async () => {
      await tap("#btn-prov-bell");
      await reveal("#provider-notifications");
    }))
  )
    return;
  if (
    !(await narrate(token, t("vo.p11"), async () => {
      const ncard = $("#prov-notif-list .n-card");
      if (ncard) await tap(ncard);
      else show("request-details");
    }))
  )
    return;
  if (
    !(await narrate(token, t("vo.p12"), async () => {
      await reveal("#request-details", { back: true });
    }))
  )
    return;
  if (
    !(await narrate(token, t("vo.p13"), async () => {
      await tap("#btn-send-msg");
      await wait(2200);
      await tap("#chat-back");
    }))
  )
    return;
  if (
    !(await narrate(token, t("vo.p14"), async () => {
      await reveal("#request-details");
      await tap("#btn-accept");
    }))
  )
    return;
  if (
    !(await narrate(token, t("vo.p15"), async () => {
      await reveal("#request-details");
      await tap("#btn-finish-service");
    }))
  )
    return;
  if (
    !(await narrate(token, t("vo.p16"), async () => {
      await wait(600);
      await tap("#btn-complete-ok");
    }))
  )
    return;
  if (
    !(await narrate(token, t("vo.p17"), async () => {
      await reveal("#my-services", { back: true });
    }))
  )
    return;
  if (
    !(await narrate(token, t("vo.p18"), async () => {
      await tap('#my-services .tabbar [data-go="provider-profile"]');
      await reveal("#provider-profile", { back: true, duration: 1200 });
    }))
  )
    return;
  if (
    !(await narrate(token, t("vo.p19"), async () => {
      await tap("#btn-open-stats");
      await reveal("#provider-stats");
      await wait(2800);
    }))
  )
    return;
  if (
    !(await narrate(token, t("vo.p20"), async () => {
      await tap("#stats-back");
      await tap("#btn-logout");
    }))
  )
    return;
  useProviderBed = false;
  try {
    bedPlayer?.pause();
  } catch {
    /* ignore */
  }
  if (
    !(await narrate(token, t("vo.p21"), async () => {
      show("splash", "fade");
    }))
  )
    return;
  await waitTalk();
  demoRunning = false;
  window.__khabeerDemoDone = true;
}

function tickClock() {
  const el = $("#clock");
  if (!el) return;
  const d = new Date();
  el.textContent = `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function seedForScreen(id) {
  const needsRequest = [
    "client-home",
    "client-requests",
    "provider-home",
    "requests",
    "request-details",
    "active-service",
  ];
  if (needsRequest.includes(id) && !state.request) {
    const ac = id === "client-home" || id === "client-requests";
    state.request = {
      id: "req-1",
      client: clientName(),
      provider: ac ? t("name.ahmed") : providerName(),
      service: ac ? t("service.acTech") : serviceName(),
      status: id === "active-service" ? "accepted" : "pending",
      kind: ac ? "ac" : "electrical",
      problem: ac ? t("problem.ac") : problemText(),
    };
  }
  if (
    ["my-services", "request-details", "provider-notifications", "provider-profile", "provider-stats"].includes(
      id
    )
  ) {
    state.providerActivated = true;
    ensureProviderRequest();
  }
  if (id === "provider-home") ensureProviderRequest();
  if (id === "chat") {
    if (currentRole === "provider" || state.providerActivated) seedAgreementChat();
    else if (!state.messages.length) {
      state.messages = [
        { from: "sarah", text: clientMsg(), at: Date.now() },
        { from: "omar", text: providerReply(), at: Date.now() },
      ];
    }
  }
  if (id === "notifications" && !state.notifications.client.length) {
    addNotif("client", t("notif.sentTitle"), t("notif.sentBody"));
    addNotif("client", t("notif.msgTitle"), t("notif.msgBody", { name: providerName() }));
  }
  if (id === "provider-notifications") ensureProviderRequest();
  if (id === "pro-about") applyProAboutFilled();
  if (id === "pro-work") {
    applyProAboutFilled();
    fillWorkImages();
    fillWorkFiles();
  }
  const search = $("#in-search");
  if (id === "search-results") {
    if (search) search.value = t("demo.searchQ");
    const q = $("#in-search-q");
    if (q) q.value = t("demo.searchQ");
  }
}

window.addEventListener("message", (e) => {
  const id = e.data && e.data.screen;
  if (typeof id !== "string" || !document.getElementById(id)) return;
  seedForScreen(id);
  renderDynamic();
  show(id, "fade");
});

async function runFullDemo() {
  const loop = new URLSearchParams(location.search).get("loop") === "1";
  do {
    await runClientDemo();
    await wait(800);
    await runProviderDemo();
    if (!loop) break;
    await wait(1200);
  } while (true);
}

async function boot() {
  window.__khabeerDemoDone = false;
  tickClock();
  setInterval(tickClock, 15000);
  bindNav();
  applyI18n();
  localizeDemoCopy();
  await loadVoMap();
  voiceOn = readVoicePref();
  updateVoiceBtn();
  if (window.speechSynthesis) {
    speechSynthesis.getVoices();
    speechSynthesis.addEventListener("voiceschanged", () => {
      speechSynthesis.getVoices();
    });
  }
  document.addEventListener(
    "pointerdown",
    () => {
      userHasGestured = true;
      unlockAudio();
    },
    { capture: true, once: true }
  );
  const params = new URLSearchParams(location.search);
  const video = params.get("video") === "1";
  const embed = params.get("embed") === "1";
  const record = params.get("record") === "1";
  const screen = params.get("screen");
  const flow = parseFlowParam();
  if (record) {
    document.documentElement.classList.add("record-mode");
    document.body.classList.add("embed-mode", "video-mode", "record-mode");
    voiceOn = true;
    userHasGestured = true;
    updateVoiceBtn();
    $("#vo-gate") && ($("#vo-gate").hidden = true);
  } else {
    if (video) document.body.classList.add("video-mode");
    if (embed) document.body.classList.add("embed-mode", "video-mode");
  }
  if (screen) {
    seedForScreen(screen);
    applyI18n();
    renderDynamic();
    show(screen, "fade");
    return;
  }
  applyI18n();
  renderDynamic();
  if (flow === "client") runClientDemo();
  else if (flow === "provider") runProviderDemo();
  else if (flow === "full") runFullDemo();
  else show("splash", "fade");
}

boot();
