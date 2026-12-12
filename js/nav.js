document.addEventListener("DOMContentLoaded", () => {
  const header = document.querySelector(".main-header");
  const menuBtn = header?.querySelector(".menu-toggle");
  const nav = document.getElementById("primary-nav");
  if (!header || !menuBtn || !nav) return;

  // Resolve from the brand link so nested company pages and subdirectory hosts work.
  const siteIndex = new URL(header.querySelector(".brand a").href);
  const groups = {
    Stocks: [["#rankings", "Stock rankings"], ["company_verdict_overview.html", "Company verdicts"]],
    Markets: [["#stats", "Index statistics"], ["#market-movers", "Market movers"],
      ["sector-monitor.html", "Sector monitor"], ["macro.html", "Macro dashboard"],
      ["#portfolio", "Portfolio risk signals"]],
    Strategy: [["#current-portfolio", "Model portfolio targets"], ["backtest.html", "Strategy backtest"],
      ["power_law.html", "Power law"]],
    Research: [["spinoffs.html", "Spinoffs"], ["superinvestors.html", "Superinvestors"],
      ["venture-capital.html", "Venture capital"], ["#compounding-insight", "Compounding"],
      ["#break-even", "Break-even calculator"], ["#links", "Resources"]],
  };
  const pathKey = (url) => url.pathname.replace(/(index)?[.]html$/, "");
  const onHome = pathKey(location) === pathKey(siteIndex);
  function navLink(href, label) {
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.href = onHome && href.startsWith("#") ? href : new URL(href, siteIndex);
    link.textContent = label;
    item.append(link);
    return item;
  }
  nav.replaceChildren(navLink("#overview", "Overview"));
  for (const [label, links] of Object.entries(groups)) {
    const group = document.createElement("li");
    group.className = "has-dropdown";
    const toggle = document.createElement("button");
    toggle.className = "dropdown-toggle";
    toggle.type = "button";
    toggle.textContent = label;
    const caret = document.createElement("span");
    caret.setAttribute("aria-hidden", "true");
    caret.textContent = " ⌄";
    toggle.append(caret);
    const menu = document.createElement("ul");
    menu.id = label.toLowerCase() + "-nav";
    menu.className = "dropdown";
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-controls", menu.id);
    menu.append(...links.map(([href, text]) => navLink(href, text)));
    group.append(toggle, menu);
    nav.append(group);
  }

  const mobile = window.matchMedia("(max-width: 768px)");
  const toggles = Array.from(nav.querySelectorAll(".dropdown-toggle"));
  const closeDropdowns = () => {
    toggles.forEach((button) => {
      button.setAttribute("aria-expanded", "false");
      button.closest(".has-dropdown").classList.remove("open");
    });
  };
  const closeMenu = () => {
    nav.classList.remove("open");
    menuBtn.setAttribute("aria-expanded", "false");
    menuBtn.textContent = "☰";
    closeDropdowns();
  };

  menuBtn.addEventListener("click", () => {
    const opening = menuBtn.getAttribute("aria-expanded") !== "true";
    closeMenu();
    if (opening) {
      nav.classList.add("open");
      menuBtn.setAttribute("aria-expanded", "true");
      menuBtn.textContent = "✕";
    }
  });

  toggles.forEach((button) => {
    button.addEventListener("click", () => {
      const opening = button.getAttribute("aria-expanded") !== "true";
      closeDropdowns();
      if (opening) {
        button.setAttribute("aria-expanded", "true");
        button.closest(".has-dropdown").classList.add("open");
      }
    });
    button.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowDown") return;
      event.preventDefault();
      closeDropdowns();
      button.setAttribute("aria-expanded", "true");
      button.closest(".has-dropdown").classList.add("open");
      button.nextElementSibling.querySelector("a")?.focus();
    });
  });

  nav.addEventListener("click", (event) => {
    if (!event.target.closest("a")) return;
    closeMenu();
    if (mobile.matches) menuBtn.focus();
  });
  document.addEventListener("click", (event) => {
    if (!header.contains(event.target)) closeMenu();
  });
  header.addEventListener("focusout", (event) => {
    if (!header.contains(event.relatedTarget)) closeMenu();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const openDropdown = toggles.find((button) => button.getAttribute("aria-expanded") === "true");
    if (openDropdown) {
      closeDropdowns();
      openDropdown.focus();
    } else if (nav.classList.contains("open")) {
      closeMenu();
      menuBtn.focus();
    }
  });
  mobile.addEventListener("change", closeMenu);

  const updateCurrent = () => {
    const section = document.getElementById(location.hash.slice(1))?.closest("main > [id]");
    const hash = location.hash === "#market-movers" ? location.hash : "#" + (section?.id || "overview");
    nav.querySelectorAll("a").forEach((link) => {
      const current = onHome
        ? link.hash === hash
        : !link.hash && pathKey(link) === pathKey(location);
      if (current) {
        link.setAttribute("aria-current", onHome ? "location" : "page");
      } else link.removeAttribute("aria-current");
    });
    const stock = location.pathname.includes("/stocks/") || pathKey(location).endsWith("/stock-details");
    toggles.forEach((button) => {
      const menu = button.nextElementSibling;
      button.classList.toggle("is-current", Boolean(menu.querySelector("[aria-current]")) ||
        (stock && menu.id === "stocks-nav"));
    });
  };
  updateCurrent();
  window.addEventListener("hashchange", updateCurrent);

  // A viewport-relative inset keeps anchored sections clear of the compact header.
  const updateHeaderHeight = () => {
    document.documentElement.style.setProperty("--header-height", `${header.offsetHeight}px`);
  };
  updateHeaderHeight();
  if (typeof ResizeObserver === "function") new ResizeObserver(updateHeaderHeight).observe(header);
});
