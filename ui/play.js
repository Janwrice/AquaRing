import { buildScene, buildBubbles } from "./scene.js";
import { sound } from "./sound.js";

const $ = (id) => document.getElementById(id);
const toy = $("toy"),
  pumps = [$("left"), $("right")],
  overlay = $("cover");
function fit() {
  toy.style.setProperty("--scale", Math.min(innerWidth / 1224, innerHeight / 852));
}
fit();
window.addEventListener("resize", fit);
document.querySelectorAll(".grip").forEach((el) => (el.innerHTML = "<b></b>".repeat(5)));
window.addEventListener("contextmenu", (e) => e.preventDefault());

const pad = (n) => String(n).padStart(2, "0");
function formatTime(seconds) {
  const whole = Math.floor(seconds);
  return whole < 6000
    ? pad(Math.floor(whole / 60)) + ":" + pad(whole % 60)
    : Math.floor(whole / 3600) + ":" + pad(Math.floor(whole / 60) % 60) + ":" + pad(whole % 60);
}
// Seven-segment LCD. Its unlit electrodes are faintly visible.
const segments = [
  "3,0 17,0 19,2 16,4 4,4 1,2",
  "20,3 20,17 18,19 16,17 16,5",
  "20,21 20,35 16,33 16,22 18,20",
  "3,38 17,38 19,36 16,34 4,34 1,36",
  "0,21 0,35 4,33 4,22 2,20",
  "0,3 0,17 2,19 4,17 4,5",
  "1,19 4,17 16,17 19,19 16,21 4,21",
];
const digits = [63, 6, 91, 79, 102, 109, 125, 7, 127, 111];
function lcd(id, str) {
  const el = $(id);
  if (el.dataset.value === str) return;
  el.dataset.value = str;
  el.setAttribute("aria-label", str);
  el.innerHTML = [...str]
    .map((s) =>
      s === ":"
        ? '<svg viewBox="0 0 5 38" fill="currentColor"><circle cx="2.5" cy="12" r="2.5"/><circle cx="2.5" cy="26" r="2.5"/></svg>'
        : '<svg viewBox="0 0 20 38" fill="currentColor">' +
          segments
            .map(
              (points, i) =>
                '<polygon points="' +
                points +
                '" opacity="' +
                ((digits[s] >> i) & 1 ? 1 : 0.073) +
                '"/>',
            )
            .join("") +
          "</svg>",
    )
    .join("");
  for (const svg of el.children)
    svg.style.width = (svg.viewBox.baseVal.width / 38) * el.clientHeight + "px";
}
lcd("score", "00");
lcd("total", "10");
lcd("time", "00:00");

const invoke = window.__TAURI__?.core.invoke;
let current = null,
  held = 0,
  taps = 0,
  generation = 1,
  reset = true,
  inFlight = false,
  paused = false,
  ready = false;
let last = performance.now(),
  pending = 0,
  clock = 0,
  started = false,
  hadError = false;
const keyCodes = ["KeyF", "KeyJ"],
  keys = new Set(),
  touches = new Map();
const bubbles = buildBubbles($("effects"));
let draw;
function updateInputs() {
  let next = 0;
  for (const i of keys) next |= 1 << i;
  for (const i of touches.values()) next |= 1 << i;
  const edges = next & ~held;
  taps |= edges;
  held = next;
  if (edges) {
    started = true;
    sound.pump();
  }
  pumps.forEach((el, i) => el.setAttribute("aria-pressed", Boolean(held & (1 << i))));
}
function clearInputs() {
  keys.clear();
  touches.clear();
  updateInputs();
  taps = 0;
}
function show(title, summary, action) {
  $("result").textContent = title;
  $("summary").textContent = summary;
  $("resume").textContent = action;
  overlay.hidden = false;
}
function fail(error) {
  console.error(error);
  hadError = true;
  clearInputs();
  sound.flow(0);
  show("水箱未能启动", "请打开 AquaRing.exe，检查 WebView2 和显卡驱动。", "重试");
}
function pause(on) {
  if (hadError || current?.won || !ready) return;
  paused = on;
  $("pause").setAttribute("aria-pressed", on);
  $("pause").setAttribute("aria-label", on ? "继续" : "暂停");
  if (on) {
    clearInputs();
    sound.flow(0);
    show("已暂停", "从上方落圈，套齐 10 个就能过关", "继续游戏");
  } else {
    overlay.hidden = true;
    last = performance.now();
  }
}
function restart() {
  if (hadError) {
    location.reload();
    return;
  }
  clearInputs();
  generation++;
  reset = true;
  current = null;
  started = false;
  pending = 0;
  bubbles.clear();
  pause(false);
  sound.flow(0);
  sound.reset();
  lcd("score", "00");
  lcd("time", "00:00");
}
function toggleSound() {
  sound.toggle();
  $("audio").setAttribute("aria-pressed", sound.enabled);
}
$("audio").setAttribute("aria-pressed", sound.enabled);
$("audio").onclick = toggleSound;
$("pause").onclick = () => pause(!paused);
$("reset").onclick = restart;
$("resume").onclick = () => (paused ? pause(false) : restart());
function available() {
  return ready && !hadError && !paused && !current?.won;
}
function playKey(e) {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  if (![...keyCodes, "Space", "KeyR", "KeyM", "Escape", "Enter"].includes(e.code)) return;
  if (e.code === "Enter" && document.activeElement?.tagName === "BUTTON") return;
  e.preventDefault();
  if (e.repeat) return;
  const i = keyCodes.indexOf(e.code);
  if (i >= 0 && available()) {
    keys.add(i);
    updateInputs();
  } else if (e.code === "KeyR") restart();
  else if (e.code === "KeyM") toggleSound();
  else if (e.code === "Space" || e.code === "Escape" || e.code === "Enter") {
    if (current?.won) restart();
    else pause(!paused);
  }
}
window.addEventListener("keydown", playKey);
window.addEventListener("keyup", (e) => {
  if (keys.delete(keyCodes.indexOf(e.code))) updateInputs();
});
pumps.forEach((button, i) => {
  button.onpointerdown = (e) => {
    if (e.button !== 0 || !available()) return;
    e.preventDefault();
    button.setPointerCapture(e.pointerId);
    touches.set(e.pointerId, i);
    updateInputs();
  };
  button.onlostpointercapture =
    button.onpointercancel =
    button.onpointerup =
      (e) => {
        if (touches.delete(e.pointerId)) updateInputs();
      };
  button.onclick = (e) => {
    if (e.detail === 0 && available()) {
      started = true;
      taps |= 1 << i;
      sound.pump();
    }
  };
});
window.addEventListener("blur", () => {
  clearInputs();
  if (started) pause(true);
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && started) pause(true);
});

function received(f) {
  if (current && f.score > current.score) {
    sound.hit(f.score);
    f.rings.forEach((r, i) => {
      if (r[7] && !current.rings[i][7]) bubbles.pop(r);
    });
  }
  current = f;
  lcd("score", pad(f.score));
  lcd("time", formatTime(f.seconds));
  if (f.won) {
    clearInputs();
    paused = false;
    sound.flow(0);
    sound.win();
    $("pause").setAttribute("aria-pressed", false);
    const record = Number(localStorage.getItem("fastest")) || Infinity;
    const best = Math.min(record, f.seconds);
    localStorage.setItem("fastest", String(best));
    show(
      "全部套中！",
      "用时 " + formatTime(f.seconds) + "　·　最佳 " + formatTime(best),
      "再玩一局",
    );
  }
}
// Keep at most one IPC call in flight. Accumulate real elapsed time and
// remember short key-down edges even when a frame arrives late.
async function physics() {
  const gen = generation;
  const input = { dt: pending, held, taps, restart: reset };
  pending = 0;
  taps = 0;
  reset = false;
  inFlight = true;
  try {
    const f = await invoke("advance", input);
    if (gen === generation) {
      received(f);
      ready = true;
    }
  } catch (e) {
    fail(e);
  } finally {
    inFlight = false;
  }
}

function animate(now) {
  const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
  last = now;
  if (!paused && !hadError) {
    clock += dt;
    if (started) pending = Math.min(0.1, pending + dt);
    if (!inFlight && (reset || (started && !current?.won))) physics();
    if (current) {
      sound.flow(current.won ? 0 : Math.max(...current.pressure));
      // Slight drift in the preview only. Once a pump is pressed all
      // transforms come straight from the simulation.
      if (!started) {
        const rings = current.rings.map((r, i) => {
          const pose = r.slice();
          pose[1] += 0.036 * Math.sin(clock * 1.16 + 2.24 * i);
          pose[0] += 0.018 * Math.cos(clock * 0.85 + 1.08 * i);
          return pose;
        });
        draw({ ...current, rings }, clock);
      } else draw(current, clock);
      bubbles.draw(current, clock, dt);
    }
  }
  requestAnimationFrame(animate);
}
async function init() {
  if (!invoke) throw Error("Tauri IPC is required");
  try {
    draw = buildScene($("sea"));
  } catch (error) {
    console.warn("WebGL unavailable", error);
    const canvas = $("sea").cloneNode();
    $("sea").replaceWith(canvas);
    draw = (await import("./project.js")).project(canvas);
  }
  $("sea").addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    pause(true);
  });
  $("sea").addEventListener("webglcontextrestored", () => {
    if (!paused) pause(true);
  });
  requestAnimationFrame(animate);
}
init().catch(fail);
