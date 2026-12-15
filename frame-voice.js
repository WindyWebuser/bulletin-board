// BeNear frame: listen for the word "help".
//
// Uses the browser's built-in speech recognition (Safari on iPad needs Siri or
// Dictation turned on, and asks once for the microphone). Safari stops listening
// now and then, so we quietly start again; any tap on the screen also restarts it.
// When "help" is heard, onHelp() runs. The frame then shows a 10-second countdown
// before calling the family, so a TV saying "help" can be cancelled.

const WORD = /\bhelp\b/i;

/** status: "unsupported" | "off" | "starting" | "listening" | "blocked" */
export function initVoiceHelp({ onHelp }) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null, wanted = false, running = false, fails = 0, retry = null, lastHeard = 0;
  let status = SR ? "off" : "unsupported";
  const subs = new Set();
  const setStatus = (s) => { if (s !== status) { status = s; subs.forEach((fn) => fn(s)); } };

  function build() {
    rec = new SR();
    rec.continuous = true;
    rec.interimResults = true; // react while the word is still being said
    rec.maxAlternatives = 3;
    rec.lang = "en-US";
    rec.onstart = () => { running = true; fails = 0; setStatus("listening"); };
    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        for (let j = 0; j < r.length; j++) if (WORD.test(r[j].transcript)) return heard();
      }
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") { wanted = false; setStatus("blocked"); }
      // "no-speech", "aborted", "network", "audio-capture": onend tries again
    };
    rec.onend = () => {
      running = false;
      if (wanted) again();
      else if (status !== "blocked") setStatus(SR ? "off" : "unsupported");
    };
  }

  function again() {
    clearTimeout(retry);
    fails++;
    retry = setTimeout(start, Math.min(30000, 300 * fails * fails)); // back off if it keeps failing
  }

  function start() {
    if (!SR || !wanted || running) return;
    try {
      if (!rec) build();
      if (status !== "listening") setStatus("starting");
      rec.start();
    } catch { again(); } // already starting, or not allowed without a tap yet
  }

  function heard() {
    const now = Date.now();
    if (now - lastHeard < 15000) return; // one "help" at a time
    lastHeard = now;
    try { rec.abort(); } catch {}         // start fresh so the same words aren't read twice
    onHelp();
  }

  return {
    supported: !!SR,
    status: () => status,
    onStatus(fn) { subs.add(fn); },
    /** Turn listening on or off (call it from a tap the first time). */
    enable(on) {
      wanted = !!on && !!SR;
      if (wanted) { fails = 0; start(); }
      else { clearTimeout(retry); try { rec?.abort(); } catch {} setStatus(SR ? "off" : "unsupported"); }
    },
    /** Any tap on the frame: start again if Safari stopped listening. */
    kick() { if (wanted && !running) { fails = 0; clearTimeout(retry); start(); } },
  };
}
