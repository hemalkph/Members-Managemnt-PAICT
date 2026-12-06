import { APP_SOURCE, HELPER_INSTALL_PATH, HELPER_SOURCE, HELPER_TEXT_MAX, HELPER_VERSION } from "@/lib/al-results/doenets-helper";

/**
 * The Tampermonkey userscript members install once. One script, two halves:
 * - on our app it passes jobs (NIC + year) to Tampermonkey's shared storage and posts results back;
 * - on doenets.lk it fills the form, leaves the CAPTCHA to the member, and sends the result box's text.
 * The two tabs talk only through that storage, so doenets.lk never gets a handle on our tab.
 */
export function buildHelperScript(appOrigin: string): string {
  const origin = new URL(appOrigin).origin;
  if (!/^https?:\/\//.test(origin)) throw new Error("The app address must be http or https.");

  const header = [
    "// ==UserScript==",
    "// @name         PAICT doenets helper",
    `// @namespace    ${origin}`,
    `// @version      ${HELPER_VERSION}`,
    "// @description  Fills the doenets.lk A/L results form for A/L Results and sends the result back. You always do the CAPTCHA.",
    "// @match        https://www.doenets.lk/examresults*",
    `// @include      ${origin}/*`,
    "// @grant        GM_getValue",
    "// @grant        GM_setValue",
    "// @grant        GM_deleteValue",
    "// @grant        GM_addValueChangeListener",
    "// @run-at       document-idle",
    "// @noframes",
    `// @downloadURL  ${origin}${HELPER_INSTALL_PATH}`,
    `// @updateURL    ${origin}${HELPER_INSTALL_PATH}`,
    "// ==/UserScript==",
  ].join("\n");

  const body = BODY.replaceAll("__VERSION__", HELPER_VERSION)
    .replaceAll("__HELPER_SOURCE__", HELPER_SOURCE)
    .replaceAll("__APP_SOURCE__", APP_SOURCE)
    .replaceAll("__TEXT_MAX__", String(HELPER_TEXT_MAX));

  return `${header}\n\n${body}`;
}

// Plain browser JavaScript; no backticks or template placeholders inside.
const BODY = String.raw`(function () {
  "use strict";
  var VERSION = "__VERSION__";
  var JOB_TTL = 10 * 60 * 1000;
  var TEXT_MAX = __TEXT_MAX__;
  function now() { return Date.now(); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  if (location.hostname === "www.doenets.lk") doenetsSide(); else appSide();

  // ---------- Our app ----------
  function appSide() {
    document.documentElement.setAttribute("data-paict-doenets-helper", VERSION);

    function post(msg) {
      msg.source = "__HELPER_SOURCE__";
      window.postMessage(msg, location.origin);
    }
    function tabOpen() {
      var pong = GM_getValue("pong", 0);
      return typeof pong === "number" && now() - pong < 5000;
    }
    function state() { post({ type: "state", version: VERSION, tabOpen: tabOpen() }); }

    // Ask the doenets.lk tab if it is still there; it answers from a storage listener,
    // which still runs when that tab is in the background.
    function ping() { GM_setValue("ping", now()); }
    ping();
    setInterval(ping, 2000);
    setInterval(state, 2000);
    GM_addValueChangeListener("pong", function () { state(); });
    state();

    // Tampermonkey runs this in its own sandbox, where window is not the page's window,
    // so check the sender's address and tag instead of e.source.
    window.addEventListener("message", function (e) {
      if (e.origin !== location.origin) return;
      var d = e.data;
      if (!d || typeof d !== "object" || d.source !== "__APP_SOURCE__") return;
      if (d.type === "hello") { state(); return; }
      if (d.type !== "check" || !d.job || typeof d.job !== "object") return;
      var j = d.job;
      var nic = String(j.nic || "").toUpperCase();
      var year = Number(j.year);
      if (typeof j.jobId !== "string" || j.jobId.length > 64) return;
      if (!/^(\d{12}|\d{9}[VX])$/.test(nic) || !(year >= 2000 && year <= 2100)) return;
      GM_setValue("job", { jobId: j.jobId, nic: nic, year: year, at: now() });
    });

    GM_addValueChangeListener("result", function (_name, _old, r, remote) {
      if (!remote || !r || typeof r !== "object" || now() - Number(r.at) > 60000) return;
      post({ type: r.kind === "notice" ? "notice" : "result", jobId: String(r.jobId), text: String(r.text).slice(0, TEXT_MAX) });
      GM_deleteValue("result");
    });
  }

  // ---------- doenets.lk ----------
  function doenetsSide() {
    var me = String(now()) + Math.random().toString(36).slice(2);
    var retired = false;
    var job = null;
    var sent = false;
    var banner = makeBanner();

    // The newest doenets.lk tab does the work; an older one steps aside.
    GM_setValue("owner", me);
    GM_addValueChangeListener("owner", function (_n, _o, v) {
      if (v !== me) { say("A newer doenets.lk tab is being used. You can close this one.", "#6b7280"); retired = true; }
    });

    GM_setValue("pong", now());
    GM_addValueChangeListener("ping", function () { if (!retired) GM_setValue("pong", now()); });

    // A new student: reload for a clean form, then fill it in.
    GM_addValueChangeListener("job", function (_n, _o, v, remote) {
      if (retired || !remote || !v) return;
      location.reload();
    });

    start();

    function start() {
      var j = GM_getValue("job", null);
      if (!j || typeof j !== "object" || now() - Number(j.at) > JOB_TTL) {
        if (j) GM_deleteValue("job");
        say("Press Check on doenets.lk in A/L Results to fill in a student.", "#6b7280");
        return;
      }
      job = j;
      fill(j).catch(function () {
        var msg = "The helper couldn't fill in doenets.lk this time. Fill it in by hand.";
        say(msg, "#b91c1c");
        send("notice", msg);
      });
    }

    function findSelect(test) {
      var all = document.querySelectorAll("select");
      for (var i = 0; i < all.length; i++) if (test(all[i])) return all[i];
      return null;
    }
    function hasOption(sel, fn) {
      for (var i = 0; i < sel.options.length; i++) if (fn(sel.options[i])) return sel.options[i];
      return null;
    }
    async function waitFor(fn, ms) {
      var end = now() + ms;
      while (now() < end) { var v = fn(); if (v) return v; await sleep(150); }
      return null;
    }
    function choose(sel, option) {
      option.selected = true;
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    }

    // doenets.lk swaps its dropdowns when the exam changes, so look them up again each time.
    function examSel() { return findSelect(function (s) { return !!hasOption(s, function (o) { return o.value === "al"; }); }); }
    function yearSel() { return findSelect(function (s) { return !!hasOption(s, function (o) { return /select the year/i.test(o.text); }); }); }
    function bySel() { return findSelect(function (s) { return !!hasOption(s, function (o) { return o.value === "nic"; }); }); }
    function yearsLoaded() {
      var y = yearSel();
      return !!(y && !y.disabled && hasOption(y, function (o) { return o.index > 0 && o.text.trim() !== ""; }));
    }

    async function fill(j) {
      say("Filling in the form…", "#2563eb");
      if (!(await waitFor(examSel, 15000))) throw new Error("no exam select");

      // Right after the page loads, doenets.lk can miss the first choice and leave the year list blank,
      // so pick the exam again until the years show.
      for (var tries = 0; tries < 5 && !yearsLoaded(); tries++) {
        var exam = examSel();
        if (tries > 0) {
          exam.selectedIndex = 0;
          exam.dispatchEvent(new Event("change", { bubbles: true }));
          await sleep(300);
          exam = examSel();
        }
        choose(exam, hasOption(exam, function (o) { return o.value === "al"; }));
        await waitFor(yearsLoaded, 3000);
      }
      if (retired) return;
      if (!yearsLoaded()) throw new Error("years did not load");

      var yearText = String(j.year);
      var yearOpt = hasOption(yearSel(), function (o) { return o.text.trim() === yearText; });
      if (!yearOpt) {
        var msg = "doenets.lk doesn't show " + yearText + " results yet.";
        say(msg, "#b91c1c");
        send("notice", msg);
        return;
      }
      choose(yearSel(), yearOpt);

      var nicOpt = await waitFor(function () {
        var b = bySel();
        return b && !b.disabled && hasOption(b, function (o) { return o.value === "nic"; });
      }, 5000);
      if (!nicOpt) throw new Error("no nic select");
      choose(bySel(), nicOpt);

      var box = await waitFor(function () {
        var el = document.querySelector("input[type=text][placeholder*='NIC'], input[type=text][placeholder*='Enter Your']");
        return el && !el.disabled ? el : null;
      }, 5000);
      if (!box) throw new Error("no search box");
      var setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      setter.call(box, j.nic);
      box.dispatchEvent(new Event("input", { bubbles: true }));
      box.dispatchEvent(new Event("change", { bubbles: true }));

      var captcha = document.querySelector("iframe[src*='hcaptcha'], .h-captcha");
      if (captcha && captcha.scrollIntoView) captcha.scrollIntoView({ block: "center" });
      say("Filled in " + j.nic + ". Tick “I am human”, then press Submit.", "#15803d");
      watchForResult();
    }

    function resultBox() {
      var labels = document.querySelectorAll("strong");
      for (var i = 0; i < labels.length; i++) {
        if (labels[i].textContent.trim() === "Z-Score") {
          var box = labels[i].closest(".center-class") || labels[i].closest(".row");
          if (box && /NIC Number/.test(box.textContent)) return box;
        }
      }
      return null;
    }

    function watchForResult() {
      var told = new WeakSet();
      var obs = new MutationObserver(check);
      obs.observe(document.body, { childList: true, subtree: true, characterData: true });
      check();
      function check() {
        if (sent || retired) return;
        var box = resultBox();
        if (box) {
          obs.disconnect();
          send("result", box.innerText);
          say("Result sent to A/L Results. Check it there and press Save.", "#15803d");
          return;
        }
        // No result: doenets.lk shows a red pop-up instead (for a NIC with no result it says
        // "Sorry for the inconvenience, Please try again"). The member may retry, so keep the job.
        var errors = document.querySelectorAll(".toast-error .toast-message");
        for (var i = 0; i < errors.length; i++) {
          if (told.has(errors[i])) continue;
          told.add(errors[i]);
          var said = errors[i].textContent.trim().slice(0, 120);
          var msg = "doenets.lk showed no result for " + job.nic + " (it said “" + said + "”). " +
            "Check the NIC and try again; if it is right, mark the student Not found.";
          say("No result for " + job.nic + ". Check the NIC, then tick “I am human” and Submit again.", "#b45309");
          tell(msg);
        }
      }
    }

    // A message to the app that leaves the job open, so a retry can still send the result.
    function tell(text) {
      if (!job) return;
      GM_setValue("result", { jobId: job.jobId, kind: "notice", text: String(text).slice(0, 300), at: now() });
    }

    function send(kind, text) {
      if (sent || !job) return;
      sent = true;
      GM_setValue("result", { jobId: job.jobId, kind: kind, text: String(text).slice(0, TEXT_MAX), at: now() });
      GM_deleteValue("job");
    }

    function makeBanner() {
      var el = document.createElement("div");
      el.setAttribute("role", "status");
      el.style.cssText = "position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:2147483647;" +
        "max-width:90vw;padding:10px 16px;border-radius:10px;color:#fff;font:600 14px/1.4 system-ui,sans-serif;" +
        "box-shadow:0 6px 24px rgba(0,0,0,.25);background:#6b7280";
      document.body.appendChild(el);
      return el;
    }
    function say(text, color) {
      if (retired) return; // keep the "newer tab" note
      banner.textContent = "PAICT helper: " + text;
      banner.style.background = color;
    }
  }
})();
`;
