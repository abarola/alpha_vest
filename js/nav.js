// Progressive enhancement for the canonical shared site header.
document.addEventListener("DOMContentLoaded", () => {
  const header = document.querySelector(".main-header");
  const menuBtn = header?.querySelector(".menu-toggle");
  const nav = document.getElementById("primary-nav");
  if (!header || !menuBtn || !nav) return;

  const siteIndex = new URL(header.querySelector(".brand a").href);
  const pathKey = (url) => url.pathname.replace(/(index)?[.]html$/, "");
  const onHome = pathKey(location) === pathKey(siteIndex);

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
      } else {
        link.removeAttribute("aria-current");
      }
    });
    const stock = location.pathname.includes("/stocks/") || pathKey(location).endsWith("/stock-details");
    toggles.forEach((button) => {
      const menu = button.nextElementSibling;
      button.classList.toggle(
        "is-current",
        Boolean(menu.querySelector("[aria-current]")) || (stock && menu.id === "stocks-nav")
      );
    });
  };
  updateCurrent();
  window.addEventListener("hashchange", updateCurrent);

  const updateHeaderHeight = () => {
    document.documentElement.style.setProperty("--header-height", `${header.offsetHeight}px`);
  };
  updateHeaderHeight();
  if (typeof ResizeObserver === "function") new ResizeObserver(updateHeaderHeight).observe(header);
});
