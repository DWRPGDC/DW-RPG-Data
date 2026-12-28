// Shared by the calculators: the menu for jumping between them, and phone Back support.
(function(){
  var PAGES = [
    ["Build_Calculator.html", "⚔️ Build Calc"],
    ["Skill_Calculator.html", "📖 Skill Calc"],
    ["Equipment_Finder.html", "🔍 Equipment"]
  ];

  // Puts the menu in a strip across the top of the page. It sits in exactly the same place on every
  // tool, whatever that page's own margins are, so the buttons don't jump when switching.
  function addMenu(){
    var style = document.createElement("style");
    style.textContent =
      "html{scrollbar-gutter:stable;}" +
      "body{padding-top:45px !important;}" +
      ".tools-nav{position:absolute;top:0;left:0;right:0;box-sizing:border-box;height:45px;margin:0;padding:8px 12px;" +
      "display:flex;gap:6px;justify-content:center;background:var(--panel);}" +
      ".tools-nav a{box-sizing:border-box;flex:1 1 0;max-width:160px;height:29px;line-height:15px;text-align:center;" +
      "white-space:nowrap;font:12px/15px Inter,sans-serif;padding:6px 4px;" +
      "border:1px solid var(--line);border-radius:8px;color:var(--ink-dim);background:var(--panel);text-decoration:none;}" +
      ".tools-nav a[aria-current]{background:var(--ink);border-color:var(--ink);color:var(--panel);}";
    document.head.appendChild(style);
    var nav = document.createElement("nav");
    nav.className = "tools-nav";
    nav.setAttribute("aria-label", "Tools");
    var here = location.pathname.split("/").pop();
    PAGES.forEach(function(page){
      var a = document.createElement("a");
      a.href = page[0];
      a.textContent = page[1];
      if(page[0] === here) a.setAttribute("aria-current", "page");
      nav.appendChild(a);
    });
    document.body.insertBefore(nav, document.body.firstChild);
  }

  // Makes phone Back close the newest open popup, then go back a step, before leaving the page.
  //   popups: [{ el, close }]   open while el has the class "is-open"
  //   steps():    how many steps in from the start the page is
  //   stepBack(): go back one of them
  //   watch: elements whose class or hidden attribute changes when the step does
  function handleBack(options){
    var stack = [];    // open popups, newest last
    var depth = 0;     // history entries added so far
    var skipping = false;
    function matchHistory(){
      if(skipping) return;
      var wanted = stack.length + options.steps();
      while(depth < wanted) history.pushState({ toolsDepth: ++depth }, "");
      if(depth > wanted){
        // closed from the page itself: drop the leftover entries
        skipping = true;
        var extra = depth - wanted;
        depth = wanted;
        history.go(-extra);
      }
    }
    function update(){
      options.popups.forEach(function(popup){
        var i = stack.indexOf(popup);
        if(popup.el.classList.contains("is-open")){ if(i < 0) stack.push(popup); }
        else if(i >= 0) stack.splice(i, 1);
      });
      matchHistory();
    }
    var observer = new MutationObserver(update);
    options.popups.map(function(p){ return p.el; }).concat(options.watch).forEach(function(el){
      observer.observe(el, { attributes: true, attributeFilter: ["class", "hidden"] });
    });
    window.addEventListener("popstate", function(){
      if(skipping){ skipping = false; matchHistory(); return; }
      if(!depth) return;
      depth--;
      var top = stack.pop();
      if(top) top.close();
      else if(options.steps()) options.stepBack();
    });
  }

  // sw.js opens pages from the saved copy. If it then finds a newer version, offer a reload.
  function watchForUpdates(){
    var sw = navigator.serviceWorker;
    if(!sw) return;
    sw.addEventListener("message", function(e){
      if(!e.data || e.data.type !== "updated" || document.getElementById("updateBar")) return;
      var bar = document.createElement("div");
      bar.id = "updateBar";
      bar.setAttribute("role", "status");
      bar.style.cssText = "position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:10000;display:flex;" +
        "align-items:center;gap:10px;white-space:nowrap;padding:8px 8px 8px 14px;border-radius:999px;font-size:13px;" +
        "background:var(--ink);color:var(--panel);box-shadow:0 4px 14px rgba(0,0,0,.3);";
      bar.textContent = "New version ready";
      var button = document.createElement("button");
      button.type = "button";
      button.textContent = "Reload";
      button.style.cssText = "border:0;border-radius:999px;padding:6px 12px;font-weight:600;cursor:pointer;background:var(--panel);color:var(--ink);";
      button.onclick = function(){ location.reload(); };
      bar.appendChild(button);
      document.body.appendChild(bar);
    });
    sw.startMessages();
    window.addEventListener("load", function(){
      // A short wait lets the page's own data requests start first.
      setTimeout(function(){
        if(sw.controller) sw.controller.postMessage({type: "check-updates"});
      }, 1500);
    });
  }
  watchForUpdates();

  window.ToolsNav = { addMenu: addMenu, handleBack: handleBack };
})();
