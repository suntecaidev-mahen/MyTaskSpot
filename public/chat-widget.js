/*
 * MyTaskSpot chat bubble. Add to any website, just before </body>:
 *   <script src="https://YOUR-MYTASKSPOT-ADDRESS/chat-widget.js" async></script>
 */
(function () {
  if (window.__myTaskSpotChat) return;
  window.__myTaskSpotChat = true;

  var script = document.currentScript;
  var origin = script ? new URL(script.src).origin : window.location.origin;
  var open = false;

  var frame = document.createElement("iframe");
  frame.title = "Chat with Customer Service";
  frame.src = origin + "/chat?embed=1";
  frame.setAttribute("allow", "clipboard-write");
  frame.style.cssText =
    "position:fixed;bottom:96px;right:20px;width:380px;max-width:calc(100vw - 24px);" +
    "height:620px;max-height:calc(100vh - 120px);border:0;border-radius:20px;" +
    "box-shadow:0 20px 50px rgba(30,58,138,.35);z-index:2147483646;display:none;background:#fff";

  var btn = document.createElement("button");
  btn.type = "button";
  btn.setAttribute("aria-label", "Chat with Customer Service");
  btn.style.cssText =
    "position:fixed;bottom:20px;right:20px;width:60px;height:60px;border:0;border-radius:50%;" +
    "cursor:pointer;z-index:2147483647;color:#fff;box-shadow:0 10px 25px rgba(79,70,229,.45);" +
    "background:linear-gradient(135deg,#2563eb,#7c3aed);display:flex;align-items:center;justify-content:center";
  var chatIcon =
    '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';
  var closeIcon =
    '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';
  btn.innerHTML = chatIcon;

  btn.addEventListener("click", function () {
    open = !open;
    frame.style.display = open ? "block" : "none";
    btn.innerHTML = open ? closeIcon : chatIcon;
    btn.setAttribute("aria-label", open ? "Close chat" : "Chat with Customer Service");
  });

  function mount() {
    document.body.appendChild(frame);
    document.body.appendChild(btn);
  }
  if (document.body) mount();
  else document.addEventListener("DOMContentLoaded", mount);
})();
