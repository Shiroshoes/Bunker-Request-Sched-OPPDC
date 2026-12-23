// REQSched: notification sounds, voice announcements and the "Sound & voice" settings.
//
// Everything runs in the browser, there is no audio file to download:
//   - sound effects are made with the Web Audio API
//   - the voice is the browser's built-in text-to-speech (speechSynthesis)
// Load after layout.js.  Use:
//   REQSound.play("siren" | "alert" | "success" | "error" | "warning" | "info")
//   REQSound.speak("Text to read out")
//   REQSound.spoken(ref)   -> "O P P D C 2026 0 1 3 6" (so a reference is read clearly)
//
// Browsers only allow sound after the person has clicked or typed on the page.
// If a sound or voice is blocked, it is kept for a few seconds and played on the first click or key press.

(function () {
  "use strict";
  const { icon, esc } = REQ;

  // ---------------- settings (remembered in this browser) ----------------
  const KEY = "reqsched.prefs";
  const DEFAULTS = { sound: true, voice: true, volume: 0.7 };
  let prefs = { ...DEFAULTS };
  try { prefs = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch (e) { /* use defaults */ }
  const savePrefs = () => { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch (e) { /* ignore */ } };

  // ---------------- blocked sounds wait for the first click ----------------
  let waiting = null; // { run, at }: the latest thing that was blocked
  let armed = false;
  function waitForGesture(run) {
    waiting = { run, at: Date.now() };
    if (armed) return;
    armed = true;
    const go = () => {
      ["pointerdown", "keydown"].forEach((t) => window.removeEventListener(t, go, true));
      armed = false;
      const w = waiting; waiting = null;
      if (w && Date.now() - w.at < 20000) w.run();
    };
    ["pointerdown", "keydown"].forEach((t) => window.addEventListener(t, go, true));
  }

  // ---------------- sound effects ----------------
  let ctx = null;
  function audio() {
    if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) ctx = new AC(); }
    return ctx;
  }

  // one note: frequency, start (s), length (s), wave, loudness
  function note(c, out, f, t, len, type, vol) {
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g); g.connect(out);
    o.start(t); o.stop(t + len + 0.03);
  }

  const SOUNDS = {
    // urgent: a siren, four quick high-low pulses
    siren:   (c, o, t) => [880, 620, 880, 620].forEach((f, i) => note(c, o, f, t + i * 0.2, 0.18, "square", 0.16)),
    // high priority: two rising chimes
    alert:   (c, o, t) => { note(c, o, 660, t, 0.16, "triangle", 0.3); note(c, o, 880, t + 0.16, 0.26, "triangle", 0.3); },
    warning: (c, o, t) => { note(c, o, 740, t, 0.13, "triangle", 0.3); note(c, o, 740, t + 0.18, 0.18, "triangle", 0.3); },
    error:   (c, o, t) => { note(c, o, 220, t, 0.16, "sawtooth", 0.14); note(c, o, 196, t + 0.2, 0.24, "sawtooth", 0.14); },
    success: (c, o, t) => [523, 659, 784].forEach((f, i) => note(c, o, f, t + i * 0.09, 0.2, "sine", 0.3)),
    info:    (c, o, t) => note(c, o, 880, t, 0.2, "sine", 0.26),
  };

  function play(kind, opts) {
    if (!(opts && opts.force) && !prefs.sound) return;
    const fn = SOUNDS[kind] || SOUNDS.info;
    const c = audio();
    if (!c) return;
    const run = () => {
      const master = c.createGain();
      master.gain.value = Math.max(0, Math.min(1, prefs.volume));
      master.connect(c.destination);
      fn(c, master, c.currentTime + 0.02);
    };
    if (c.state === "running") return run();
    // not allowed yet: play it on the first click or key press (or right away if the browser lets it through)
    const again = () => c.resume().then(run);
    waitForGesture(again);
    c.resume().then(() => {
      if (c.state === "running" && waiting && waiting.run === again) { waiting = null; run(); }
    }, () => { /* the gesture listener will try again */ });
  }

  // ---------------- voice ----------------
  const synth = "speechSynthesis" in window ? window.speechSynthesis : null;
  let voices = [];
  if (synth) {
    const load = () => { voices = synth.getVoices(); };
    load();
    synth.addEventListener && synth.addEventListener("voiceschanged", load);
  }
  function pickVoice() {
    return voices.find((v) => /^en[-_]PH/i.test(v.lang)) || voices.find((v) => /^en[-_]US/i.test(v.lang)) ||
      voices.find((v) => /^en/i.test(v.lang)) || null;
  }

  function speak(text, opts) {
    if (!synth || !text) return false;
    if (!(opts && opts.force) && !prefs.voice) return false;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const v = pickVoice();
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = "en-US";
    u.rate = 0.95; u.pitch = 1; u.volume = Math.max(0, Math.min(1, prefs.volume));
    u.onerror = (e) => { if (e.error === "not-allowed") waitForGesture(() => speak(text, opts)); };
    synth.speak(u);
    return true;
  }
  const stop = () => { if (synth) synth.cancel(); };

  // "OPPDC-2026-0136" is read as  O P P D C 2026 0 1 3 6
  const spoken = (ref) => String(ref).replace(/^([A-Za-z]+)-(\d+)-(\d+)$/, (m, a, y, n) => `${a.split("").join(" ")}, ${y}, ${n.split("").join(" ")}`);

  // ---------------- settings button + dialog ----------------
  function stateIcon() { return prefs.sound || prefs.voice ? "speaker-wave" : "speaker-x-mark"; }

  function addButton() {
    const chip = document.querySelector("[data-user-chip]");
    if (!chip || document.getElementById("soundBtn")) return;
    const wrap = document.createElement("div");
    wrap.className = "topbar-tools";
    chip.parentNode.insertBefore(wrap, chip);
    const btn = document.createElement("button");
    btn.type = "button"; btn.id = "soundBtn"; btn.className = "icon-btn";
    btn.setAttribute("aria-label", "Sound and voice settings");
    btn.title = "Sound and voice";
    btn.innerHTML = icon(stateIcon());
    btn.onclick = openSettings;
    wrap.append(btn, chip);
  }
  const refreshButton = () => { const b = document.getElementById("soundBtn"); if (b) b.innerHTML = icon(stateIcon()); };

  let dlg = null;
  function openSettings() {
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.className = "dlg dlg-sound";
      dlg.setAttribute("aria-labelledby", "sndTitle");
      document.body.appendChild(dlg);
      dlg.addEventListener("close", REQ.lockScroll);
    }
    const sw = (id, on, title, text) => `
      <div class="switch-row">
        <div><strong>${title}</strong><span>${text}</span></div>
        <button type="button" class="switch" role="switch" id="${id}" aria-checked="${on}" aria-label="${title}"><i></i></button>
      </div>`;
    dlg.innerHTML = `
      <div class="dlg-head">
        <div><h3 id="sndTitle">Sound &amp; voice</h3><p class="dlg-sub">For alerts and notifications. Saved on this device.</p></div>
        <button type="button" class="dlg-x" data-close aria-label="Close">${icon("x-mark")}</button>
      </div>
      <div class="dlg-body">
        ${sw("swSound", prefs.sound, "Sound effects", "A short sound for alerts and for every message that pops up.")}
        ${sw("swVoice", prefs.voice, "Voice announcements", "Reads urgent and high priority requests out loud.")}
        <div class="vol-row">
          <label for="vol">Volume</label>
          <input type="range" id="vol" min="0" max="100" step="5" value="${Math.round(prefs.volume * 100)}" />
          <output id="volOut">${Math.round(prefs.volume * 100)}%</output>
        </div>
        <div class="snd-tests">
          <button type="button" class="btn btn-outline btn-sm" data-test="siren">${icon("exclamation-triangle")}Test warning</button>
          <button type="button" class="btn btn-outline btn-sm" data-test="success">${icon("check-circle")}Test message</button>
          <button type="button" class="btn btn-outline btn-sm" data-test="voice">${icon("speaker-wave")}Test voice</button>
        </div>
        ${synth ? "" : '<p class="snd-note">This browser can\'t read text out loud, so voice is not available.</p>'}
      </div>
      <div class="dlg-foot"><button type="button" class="btn btn-primary" data-close>Done</button></div>`;

    const q = (s) => dlg.querySelector(s);
    const flip = (id, key) => {
      const b = q("#" + id);
      b.onclick = () => { prefs[key] = !prefs[key]; b.setAttribute("aria-checked", prefs[key]); savePrefs(); refreshButton(); if (!prefs.voice) stop(); };
    };
    flip("swSound", "sound"); flip("swVoice", "voice");
    q("#vol").oninput = (e) => { prefs.volume = e.target.value / 100; q("#volOut").textContent = e.target.value + "%"; savePrefs(); };
    q("#vol").onchange = () => play("info", { force: true });
    dlg.onclick = (e) => {
      if (e.target === dlg || e.target.closest("[data-close]")) return REQ.closeDialog(dlg);
      const t = e.target.closest("[data-test]");
      if (!t) return;
      if (t.dataset.test === "voice") speak("This is how urgent requests will be announced. Three urgent and two high priority requests need attention.", { force: true });
      else play(t.dataset.test, { force: true });
    };
    REQ.openDialog(dlg);
  }

  addButton();
  window.REQSound = { play, speak, stop, spoken, prefs: () => ({ ...prefs }), openSettings };
})();
