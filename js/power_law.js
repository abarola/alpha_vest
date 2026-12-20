/* Lightbox and scroll-to-top interactions for power_law.html.
 * Chart cards are statically rendered in HTML and enhanced by js/chart-reader.js.
 */
document.addEventListener("DOMContentLoaded", () => {
  const lb = document.getElementById("lightbox");
  const lbImg = document.getElementById("lightbox-img");
  const lbCaption = document.getElementById("lightbox-caption");
  const lbClose = lb?.querySelector(".lightbox-close");

  function openLightbox(src, caption) {
    if (!lb || !lbImg) return;
    lbImg.src = src;
    lbImg.alt = caption || "Enlarged chart";
    if (lbCaption) lbCaption.textContent = caption || "";
    lb.classList.add("open");
    lb.setAttribute("aria-hidden", "false");
  }

  function closeLightbox() {
    if (!lb || !lbImg) return;
    lb.classList.remove("open");
    lb.setAttribute("aria-hidden", "true");
    lbImg.src = "";
    lbImg.alt = "";
    if (lbCaption) lbCaption.textContent = "";
  }

  function triggerFromImage(img) {
    if (!img || !img.closest(".image-card")) return;
    const caption =
      img.dataset.caption ||
      img.closest("figure")?.querySelector("h3, figcaption")?.textContent?.trim() ||
      img.alt ||
      "";
    openLightbox(img.src, caption);
  }

  if (lb) {
    lbClose?.addEventListener("click", closeLightbox);
    lb.addEventListener("click", (event) => {
      if (event.target === lb) closeLightbox();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && lb.classList.contains("open")) closeLightbox();
    });

    document.querySelector("main")?.addEventListener("click", (event) => {
      const img = event.target.closest(".image-card img");
      if (img) triggerFromImage(img);
    });

    document.querySelector("main")?.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      const img = event.target.closest(".image-card img");
      if (!img) return;
      event.preventDefault();
      triggerFromImage(img);
    });
  }

  const scrollTopBtn = document.querySelector(".scroll-to-top");
  if (scrollTopBtn) {
    const toggleScrollBtn = () => {
      scrollTopBtn.classList.toggle("visible", window.scrollY > 400);
    };
    window.addEventListener("scroll", toggleScrollBtn, { passive: true });
    toggleScrollBtn();
    scrollTopBtn.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }
});
