/**
 * Modern picture frame lightbox for Locus.
 * Shows post content images in a crisp picture frame over a dimmed backdrop on click.
 */

function initLightbox() {
  if (typeof document === "undefined") return;

  let dialog = document.querySelector("dialog.lightbox-dialog");
  if (!dialog) {
    dialog = document.createElement("dialog");
    dialog.className = "lightbox-dialog";
    dialog.setAttribute("aria-label", "Image viewer");
    dialog.setAttribute("aria-modal", "true");
    dialog.innerHTML = `
      <div class="lightbox-wrapper">
        <button class="lightbox-close" type="button" aria-label="Close image frame" title="Close (Esc)">
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
        <figure class="lightbox-frame">
          <div class="lightbox-frame-inner">
            <img class="lightbox-image" src="" alt="">
          </div>
          <figcaption class="lightbox-caption"></figcaption>
        </figure>
      </div>
    `;
    document.body.appendChild(dialog);
  }

  const imgEl = dialog.querySelector(".lightbox-image");
  const captionEl = dialog.querySelector(".lightbox-caption");
  const closeBtn = dialog.querySelector(".lightbox-close");
  let lastFocusedElement = null;

  function openLightbox(sourceImg) {
    lastFocusedElement = document.activeElement;
    const fullSrc = sourceImg.dataset.fullSrc || sourceImg.currentSrc || sourceImg.src;
    const altText = sourceImg.alt || "";
    const captionText = sourceImg.getAttribute("title") || sourceImg.alt || "";

    imgEl.src = fullSrc;
    imgEl.alt = altText;

    if (captionText.trim()) {
      captionEl.textContent = captionText.trim();
      captionEl.hidden = false;
    } else {
      captionEl.textContent = "";
      captionEl.hidden = true;
    }

    dialog.showModal();
    document.body.classList.add("lightbox-open");
    closeBtn.focus();
  }

  function closeLightbox() {
    if (dialog.open) {
      dialog.close();
    }
  }

  dialog.addEventListener("close", () => {
    document.body.classList.remove("lightbox-open");
    imgEl.src = "";
    if (lastFocusedElement && typeof lastFocusedElement.focus === "function") {
      lastFocusedElement.focus();
    }
  });

  closeBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    closeLightbox();
  });

  // Clicking backdrop outside the picture frame wrapper closes modal
  dialog.addEventListener("click", (e) => {
    const wrapper = dialog.querySelector(".lightbox-wrapper");
    if (!wrapper || !wrapper.contains(e.target)) {
      closeLightbox();
    }
  });

  // Attach event handlers to content images
  const contentImages = document.querySelectorAll(".post-content img");
  contentImages.forEach((img) => {
    // If wrapped in an external link, don't hijack unless it points to an image
    const link = img.closest("a");
    if (link) {
      const href = link.getAttribute("href") || "";
      const isImgLink = /\.(jpe?g|png|webp|gif|svg|avif)($|\?)/i.test(href);
      if (!isImgLink) return;
    }

    img.setAttribute("tabindex", "0");
    img.setAttribute("role", "button");
    const labelDesc = img.alt ? ` "${img.alt}"` : "";
    img.setAttribute("aria-label", `View full image${labelDesc} in picture frame`);

    img.addEventListener("click", (e) => {
      e.preventDefault();
      openLightbox(img);
    });

    img.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openLightbox(img);
      }
    });
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initLightbox);
} else {
  initLightbox();
}

export { initLightbox };
