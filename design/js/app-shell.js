/* Shared application shell: sidebar, top-bar tools and the command palette.
   One definition so every screen has the same navigation. In the product this is a single layout component.

   Usage: <body data-page="dashboard"> with <aside class="app-side" id="side"></aside> and <div id="top-tools"></div>. */
(function () {
  "use strict";

  var NAV = [
    { id: "dashboard", label: "Dashboard", icon: "home", href: "dashboard.html" },
    { id: "editor", label: "Editor", icon: "file-text", href: "editor.html", count: "3" },
    { id: "navigation", label: "Navigation", icon: "list", href: "navigation-editor.html" },
    { id: "agent", label: "Agent workspace", icon: "agent", href: "agent-workspace.html", count: "2" },
    { id: "search", label: "Search", icon: "search", href: "search.html" },
    { group: "Site" },
    { id: "theme", label: "Theme", icon: "palette", href: "theme-customizer.html" },
    { id: "publishing", label: "Publishing", icon: "globe", href: "publishing.html" },
    { id: "settings", label: "Settings", icon: "sliders", href: "settings.html" }
  ];

  var PALETTE = [
    { group: "Go to" },
    { label: "Dashboard", icon: "home", href: "dashboard.html" },
    { label: "Editor", icon: "file-text", href: "editor.html" },
    { label: "Navigation editor", icon: "list", href: "navigation-editor.html" },
    { label: "Agent workspace", icon: "agent", href: "agent-workspace.html" },
    { label: "Search", icon: "search", href: "search.html" },
    { label: "Theme", icon: "palette", href: "theme-customizer.html" },
    { label: "Publishing", icon: "globe", href: "publishing.html" },
    { label: "Settings", icon: "sliders", href: "settings.html" },
    { label: "Open the published site", icon: "external", href: "docs-site.html" },
    { group: "Commands" },
    { label: "Switch theme", icon: "moon", theme: true },
    { label: "All design system pages", icon: "layers", href: "../index.html" }
  ];

  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;"); }

  function sidebar(page) {
    var html = '<a class="brand" href="dashboard.html"><span class="brand-mark"><svg data-icon="file-text"></svg></span><span>MDX.new</span></a>' +
      '<button class="project-switch" aria-label="Switch project"><span class="project-glyph">K</span><span class="ds-truncate ds-grow">Kestrel API</span><svg data-icon="chevrons-up-down" class="ds-icon--sm"></svg></button>' +
      '<nav class="ds-nav" aria-label="Main">';
    NAV.forEach(function (n) {
      if (n.group) { html += '<div class="ds-nav-label">' + n.group + "</div>"; return; }
      html += '<a class="ds-nav-item" href="' + n.href + '"' + (n.id === page ? ' aria-current="page"' : "") + '><svg data-icon="' + n.icon + '"></svg><span>' + n.label + "</span>" +
        (n.count ? '<span class="count">' + n.count + "</span>" : "") + "</a>";
    });
    html += '</nav><div class="side-foot">' +
      '<a class="ds-nav-item" href="docs-site.html"><svg data-icon="external"></svg><span>View published site</span></a>' +
      '<a class="ds-nav-item" href="../index.html"><svg data-icon="layers"></svg><span>Design system</span></a>' +
      "</div>";
    return html;
  }

  function topTools() {
    return '<button class="ds-btn ds-btn--secondary ds-btn--sm hide-mobile" data-dialog-open="cmd" aria-label="Open command palette"><svg data-icon="search" class="ds-icon--sm"></svg>Search or jump to <span class="ds-kbd">⌘K</span></button>' +
      '<button class="ds-btn ds-btn--ghost ds-btn--sm ds-btn--icon show-mobile-only" data-dialog-open="cmd" aria-label="Open command palette"><svg data-icon="search"></svg></button>' +
      '<button class="ds-btn ds-btn--ghost ds-btn--sm ds-btn--icon" data-theme-toggle aria-label="Switch theme"><svg data-icon="moon"></svg></button>' +
      '<span class="ds-avatar" title="Maya Reyes" role="img" aria-label="Maya Reyes">MR</span>';
  }

  function palette() {
    var html = '<dialog class="ds-dialog ds-cmd" id="cmd" aria-label="Command palette"><div class="ds-cmd-input"><svg data-icon="search"></svg>' +
      '<input type="text" placeholder="Jump to a screen or run a command" aria-label="Jump to a screen or run a command" autocomplete="off"><span class="ds-kbd">Esc</span></div><div class="ds-cmd-list" role="listbox">';
    PALETTE.forEach(function (p, i) {
      if (p.group) { html += '<div class="ds-cmd-group">' + p.group + "</div>"; return; }
      html += '<a class="ds-cmd-item"' + (p.href ? ' href="' + p.href + '"' : ' href="#"') + (p.theme ? " data-theme-toggle" : "") + (i === 1 ? ' aria-selected="true"' : "") + '><svg data-icon="' + p.icon + '"></svg><span>' + esc(p.label) + "</span></a>";
    });
    html += '<div class="ds-cmd-empty" hidden style="padding:var(--sp-6) var(--sp-4)"><b>Nothing matches “<span class="q"></span>”</b><div class="ds-muted t-small">Try a screen name, such as “publishing”.</div></div></div>' +
      '<div class="ds-cmd-foot"><span><span class="ds-kbd">↑</span> <span class="ds-kbd">↓</span> to move</span><span><span class="ds-kbd">↵</span> to open</span></div></dialog>';
    return html;
  }

  var page = document.body.getAttribute("data-page");
  var side = document.getElementById("side");
  if (side) side.innerHTML = sidebar(page);
  var tools = document.getElementById("top-tools");
  if (tools) { tools.className = "ds-row"; tools.innerHTML = topTools(); }
  var wrap = document.createElement("div");
  wrap.innerHTML = palette();
  document.body.appendChild(wrap.firstChild);
  var scrim = document.createElement("div");
  scrim.className = "app-scrim";
  scrim.setAttribute("data-drawer-toggle", "");
  document.body.insertBefore(scrim, document.body.firstChild);
})();
