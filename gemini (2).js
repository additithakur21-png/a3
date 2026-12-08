// Gemini AI add-on for A³ FinCanvas.
// Self-contained: it only reads the page and never edits existing features.
(function () {
  "use strict";

  // Change this one line if Google AI Studio shows a different model for your key.
  // Tried in order. If one is overloaded or unavailable, the next one is used.
  const MODELS = ["gemini-3.8-flash", "gemini-3.7-flash", "gemini-3.5-flash", "gemini-3.1-flash-lite", "gemini-2.5-flash"];
  const urlFor = (m) => `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function init() {
    const host = document.createElement("div");
    // Shadow DOM keeps these styles and the site's styles apart.
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `
      <style>
        * { box-sizing: border-box; font-family: system-ui, sans-serif; }
        button { cursor: pointer; border: 0; border-radius: 8px; padding: 10px 14px; background: #1a73e8; color: #fff; }
        button:disabled { opacity: .6; cursor: wait; }
        #toggle { position: fixed; right: 16px; bottom: 16px; z-index: 150; }
        #panel { position: fixed; right: 16px; bottom: 68px; width: min(340px, calc(100vw - 32px));
          max-height: 70vh; overflow: auto; padding: 14px; background: #fff; color: #202124;
          border-radius: 12px; box-shadow: 0 8px 30px rgba(0,0,0,.25); z-index: 150; }
        #panel[hidden] { display: none; }
        /* Stay above the mobile bottom navigation */
        @media (max-width: 900px) { #toggle { bottom: 88px; } #panel { bottom: 140px; max-height: 60vh; } }
        input, textarea { width: 100%; margin: 6px 0; padding: 8px; border: 1px solid #ccc; border-radius: 8px; }
        #answer { white-space: pre-wrap; font-size: 14px; margin-top: 10px; }
        small { color: #5f6368; }
      </style>
      <button id="toggle" type="button">✨ Ask AI</button>
      <div id="panel" hidden>
        <strong>FinCanvas AI (Gemini)</strong>
        <input id="key" type="password" placeholder="Paste Gemini API key" autocomplete="off">
        <textarea id="question" rows="3">Analyse my budget and give me 3 practical tips.</textarea>
        <button id="ask" type="button">Ask</button>
        <div><small>The budget details on screen are sent to Google. AI can make mistakes.</small></div>
        <div id="answer" aria-live="polite"></div>
      </div>`;
    document.body.appendChild(host);

    const $ = (id) => root.getElementById(id);
    const visible = (el) => el.getClientRects().length > 0;

    // The key lives only in this browser tab, never in your source code.
    try { $("key").value = sessionStorage.getItem("geminiKey") || ""; } catch (e) {}

    $("toggle").onclick = () => { $("panel").hidden = !$("panel").hidden; };

    // Read only the dashboard content, never the login form or account details.
    function pageData() {
      const view = document.getElementById("view");
      const period = document.getElementById("period");
      const fields = [...view.querySelectorAll("input, select, textarea")]
        .filter((el) => !["password", "email", "file", "hidden"].includes(el.type) && visible(el) && el.value)
        .filter((el) => !["checkbox", "radio"].includes(el.type) || el.checked)
        .map((el) => `${el.labels?.[0]?.innerText || el.name || el.id}: ${el.value}`)
        .join("\n");
      return (`Screen: ${document.getElementById("viewTitle").innerText}\n` +
        `Period: ${period.selectedOptions[0]?.text || "not set"}\n` +
        `${view.innerText}\n\nForm values:\n${fields}`).slice(0, 12000);
    }

    // Show the AI button only after login.
    const app = document.getElementById("app");
    const sync = () => {
      host.hidden = app.hidden;
      if (app.hidden) { $("panel").hidden = true; $("answer").textContent = ""; }
    };
    new MutationObserver(sync).observe(app, { attributes: true, attributeFilter: ["hidden"] });
    sync();

    $("ask").onclick = async () => {
      const key = $("key").value.trim();
      const question = $("question").value.trim();
      if (!key || !question) {
        $("answer").textContent = "Enter your API key and a question.";
        return;
      }
      try { sessionStorage.setItem("geminiKey", key); } catch (e) {}

      $("ask").disabled = true;
      $("answer").textContent = "Thinking...";
      try {
        const body = JSON.stringify({
          systemInstruction: { parts: [{ text:
            "You are a budgeting helper for students. Use only the numbers provided. " +
            "If data is missing, say so. Reply briefly in plain text without markdown." }] },
          contents: [{ role: "user", parts: [{ text:
            `Page data:\n${pageData()}\n\nQuestion: ${question}` }] }]
        });
        let data, lastErr = "";
        for (let i = 0; i < MODELS.length; i++) {
          $("answer").textContent = i ? `Model busy, trying ${MODELS[i]}...` : "Thinking...";
          const res = await fetch(urlFor(MODELS[i]), {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": key },
            body
          });
          data = await res.json().catch(() => ({}));
          if (res.ok) break;
          lastErr = data.error?.message || `HTTP ${res.status}`;
          // 503 busy, 429 limit, 404 unknown model: try the next model. Anything else (bad key etc.) stops.
          if (![503, 429, 404, 500].includes(res.status)) throw new Error(lastErr);
          data = null;
          if (res.status === 503 || res.status === 429) await sleep(1500);
        }
        if (!data) throw new Error("All models are busy right now. Wait a minute and try again. (" + lastErr + ")");
        const reply = (data.candidates?.[0]?.content?.parts || [])
          .filter((p) => !p.thought)
          .map((p) => p.text || "")
          .join("");
        $("answer").textContent = reply || "Gemini returned no text. Try rephrasing.";
      } catch (err) {
        $("answer").textContent = "Error: " + err.message;
      } finally {
        $("ask").disabled = false;
      }
    };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
