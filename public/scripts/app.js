/**
 * Client-side router and UI for Locus.
 * Escapes untrusted strings before innerHTML; trusts build-sanitized bodyHtml.
 */

import { initLightbox } from "./lightbox.js";

const BASE = (() => {
  const script = document.querySelector('script[src*="scripts/app.js"]');
  if (script?.src) {
    const pathname = new URL(script.src, window.location.origin).pathname;
    const marker = "/scripts/app.js";
    const idx = pathname.lastIndexOf(marker);
    if (idx > 0) return pathname.slice(0, idx + 1);
  }
  const raw = String(import.meta.env?.BASE_URL || "/");
  if (!raw || raw === "/") return "/";
  return raw.endsWith("/") ? raw : `${raw}/`;
})();

function withBase(url) {
  const value = String(url ?? "");
  if (!value || BASE === "/") return value;
  if (/^(https?:|mailto:|tel:|data:|#)/i.test(value) || value.startsWith("//")) return value;
  const prefix = BASE.slice(0, -1);
  if (value === "/") return `${prefix}/`;
  if (value.startsWith("/?") || value.startsWith("/#")) return `${prefix}${value}`;
  if (value === prefix || value.startsWith(`${prefix}/`)) return value;
  if (value.startsWith("/")) return `${prefix}${value}`;
  return value;
}

function stripBase(pathname) {
  const pathName = String(pathname ?? "") || "/";
  if (BASE === "/") return pathName;
  const prefix = BASE.slice(0, -1);
  if (pathName === prefix) return "/";
  if (pathName.startsWith(`${prefix}/`)) return pathName.slice(prefix.length) || "/";
  return pathName;
}

function prefixRenderedUrls(root) {
  if (!root || BASE === "/") return;
  for (const el of root.querySelectorAll("[href], [src]")) {
    if (el.hasAttribute("href")) {
      el.setAttribute("href", withBase(el.getAttribute("href")));
    }
    if (el.hasAttribute("src")) {
      el.setAttribute("src", withBase(el.getAttribute("src")));
    }
  }
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeUrl(url) {
  const trimmed = String(url ?? "").trim();
  if (!trimmed) return "#";

  const normalized = trimmed.replace(/[\u0000-\u001F\u007F\s]+/g, "");
  const lower = normalized.toLowerCase();

  if (
    lower.startsWith("javascript:") ||
    lower.startsWith("vbscript:") ||
    lower.startsWith("data:")
  ) {
    return "#";
  }

  if (
    /^(https?:|mailto:|#|\/|\.\/|\.\.\/)/i.test(trimmed) ||
    !/^[a-z][a-z0-9+.-]*:/i.test(trimmed)
  ) {
    return trimmed;
  }

  return "#";
}

let cachedHome = null;
let cachedPages = [];
let cachedPosts = [];

async function loadData() {
  try {
    const [homeRes, pagesRes, postsRes] = await Promise.all([
      fetch(withBase("/home.json?t=" + Date.now())),
      fetch(withBase("/pages.json?t=" + Date.now())),
      fetch(withBase("/posts.json?t=" + Date.now())),
    ]);
    if (homeRes.ok) cachedHome = await homeRes.json();
    if (pagesRes.ok) cachedPages = await pagesRes.json();
    if (postsRes.ok) cachedPosts = await postsRes.json();
  } catch (e) {
    console.debug("Using pre-rendered fallback:", e);
  }
}

function pageIsInNav(page) {
  if (page.inNav !== undefined) return page.inNav;
  return page.inSidebar === true;
}

function renderHeaderNav() {
  const navEl = document.getElementById("header-nav");
  if (!navEl || cachedPages.length === 0) return;

  const navPages = cachedPages.filter((p) => pageIsInNav(p) && p.slug !== "home");
  const parts = [`<a href="${withBase("/")}">Home</a>`];
  for (const p of navPages) {
    parts.push(`<a href="${escapeHtml(safeUrl(p.url))}">${escapeHtml(p.title)}</a>`);
  }
  navEl.innerHTML = parts.join(" &bull; ");
}

function renderSidebar() {
  renderHeaderNav();

  const postsListEl = document.getElementById("sidebar-recent-posts");
  if (postsListEl && cachedPosts.length > 0) {
    postsListEl.innerHTML = cachedPosts
      .slice(0, 5)
      .map(
        (p) =>
          `<li style="margin-bottom: 0.75rem;"><a href="${escapeHtml(safeUrl(p.url))}">${escapeHtml(p.title)}</a></li>`,
      )
      .join("");
  }

  const tagsEl = document.getElementById("sidebar-tags");
  if (tagsEl && cachedPosts.length > 0) {
    const tags = new Set();
    for (const p of cachedPosts) {
      if (Array.isArray(p.tags)) {
        for (const t of p.tags) tags.add(t);
      }
    }
    tagsEl.innerHTML = Array.from(tags)
      .slice(0, 15)
      .map(
        (t) =>
          `<a href="${withBase(`/?tag=${encodeURIComponent(t)}`)}" class="tag-chip">#${escapeHtml(t)}</a>`,
      )
      .join("");
  }
}

function renderPostCard(post) {
  const dateStr = post.date
    ? new Date(post.date).toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : "";
  const tagsBadges = (post.tags || [])
    .map(
      (t) =>
        `<a href="${withBase(`/?tag=${encodeURIComponent(t)}`)}" style="font-size: 1.1rem; color: var(--accent); margin-right: 6px; text-decoration: none;">#${escapeHtml(t)}</a>`,
    )
    .join("");
  const category = escapeHtml(post.category || post.type || "Post");

  return `
    <article class="post-card" style="margin-bottom: 2rem; padding-bottom: 1.5rem; border-bottom: 1px solid var(--border);">
      <div style="font-size: 1.2rem; color: var(--text-muted); margin-bottom: 0.3rem;">
        ${dateStr ? `<time>${escapeHtml(dateStr)}</time> &bull; ` : ""}<span class="category-badge">${category}</span>
      </div>
      <h4 style="margin: 0 0 0.5rem 0; font-size: 2rem;">
        <a href="${escapeHtml(safeUrl(post.url))}" style="text-decoration: none; color: var(--text);">${escapeHtml(post.title)}</a>
      </h4>
      ${post.description ? `<p style="margin: 0 0 0.5rem 0; color: var(--text-muted); font-size: 1.4rem;">${escapeHtml(post.description)}</p>` : ""}
      ${tagsBadges ? `<div style="margin-top: 0.4rem;">${tagsBadges}</div>` : ""}
    </article>`;
}

/** Map legacy /archive URLs to canonical /year. */
function canonicalizePath(pathname) {
  let p = stripBase(pathname).replace(/\/$/, "") || "/";
  if (p === "/archive") return "/year";
  if (p.startsWith("/archive/")) return `/year/${p.slice("/archive/".length)}`;
  return p;
}

function renderRoute() {
  const path = canonicalizePath(window.location.pathname);
  const urlParams = new URLSearchParams(window.location.search);
  const tagFilter = urlParams.get("tag");
  const viewEl = document.getElementById("view-container");
  if (!viewEl) return;

  if (tagFilter && cachedPosts.length > 0) {
    const safeTag = escapeHtml(tagFilter);
    document.title = `Posts tagged #${tagFilter} — Locus`;
    const filtered = cachedPosts.filter((p) => Array.isArray(p.tags) && p.tags.includes(tagFilter));
    viewEl.innerHTML = `
      <div style="margin-bottom: 2rem; display: flex; align-items: center; justify-content: space-between;">
        <h2 style="margin: 0;">Posts tagged <span style="color: var(--accent);">#${safeTag}</span></h2>
        <a href="${withBase("/")}" style="font-size: 1.3rem;">&larr; Clear filter</a>
      </div>
      <div class="recent-posts-grid">
        ${filtered.length > 0 ? filtered.map(renderPostCard).join("") : "<p>No posts found with this tag.</p>"}
      </div>
    `;
    if (typeof initLightbox === "function") initLightbox();
    prefixRenderedUrls(viewEl);
    window.scrollTo(0, 0);
    return;
  }

  if (path === "/" || path === "/home" || path === "/pages/home") {
    document.title = "Locus — Home";
    const homeHtml =
      cachedHome?.bodyHtml ||
      document.getElementById("home-content")?.innerHTML ||
      "<p>Welcome to Locus.</p>";
    const postsCards =
      cachedPosts.length > 0 ? cachedPosts.slice(0, 8).map(renderPostCard).join("") : "";

    viewEl.innerHTML = `
      <article id="home-content">${homeHtml}</article>
      <hr style="margin: 40px 0; border-color: var(--border);">
      <section id="recent-posts-section">
        <h3 style="margin-bottom: 1.5rem;">Recent Writings &amp; Posts</h3>
        <div id="recent-posts-list">${postsCards}</div>
      </section>
    `;
    if (typeof initLightbox === "function") initLightbox();
    prefixRenderedUrls(viewEl);
    window.scrollTo(0, 0);
    return;
  }

  const matchedPage = cachedPages.find(
    (p) =>
      stripBase(p.url) === path ||
      p.url === path ||
      `/${p.slug}` === path ||
      `/pages/${p.slug}` === path,
  );
  if (matchedPage) {
    document.title = `${matchedPage.title} — Locus`;
    viewEl.innerHTML = `
      <article class="page-entry">
        ${matchedPage.bodyHtml}
      </article>
    `;
    if (typeof initLightbox === "function") initLightbox();
    prefixRenderedUrls(viewEl);
    window.scrollTo(0, 0);
    return;
  }

  const matchedPost = cachedPosts.find(
    (p) => stripBase(p.url) === path || p.url === path || p.id === path.replace(/^\//, ""),
  );
  if (matchedPost) {
    document.title = `${matchedPost.title} — Locus`;
    const dateStr = matchedPost.date
      ? new Date(matchedPost.date).toLocaleDateString("en-US", {
          year: "numeric",
          month: "long",
          day: "numeric",
        })
      : "";
    const tagsChips = (matchedPost.tags || [])
      .map(
        (t) =>
          `<a href="${withBase(`/?tag=${encodeURIComponent(t)}`)}" class="tag-chip">#${escapeHtml(t)}</a>`,
      )
      .join(" ");
    const category = escapeHtml(matchedPost.category || matchedPost.type || "Prose");

    viewEl.innerHTML = `
      <article class="prose-entry">
        <header style="margin-bottom: 2rem; padding-bottom: 1.5rem; border-bottom: 1px solid var(--border);">
          <div style="font-size: 1.3rem; color: var(--text-muted); margin-bottom: 0.5rem;">
            ${dateStr ? `<time>${escapeHtml(dateStr)}</time> &bull; ` : ""}
            <span class="category-badge">${category}</span>
          </div>
          <h1 style="margin: 0 0 1rem 0; font-size: 3.2rem;">${escapeHtml(matchedPost.title)}</h1>
          ${matchedPost.description ? `<p style="font-size: 1.6rem; color: var(--text-muted); margin-bottom: 1rem;">${escapeHtml(matchedPost.description)}</p>` : ""}
          ${tagsChips ? `<div style="margin-top: 0.8rem;">${tagsChips}</div>` : ""}
        </header>
        <div class="prose-body">
          ${matchedPost.bodyHtml}
        </div>
        <div style="margin-top: 3rem; padding-top: 1.5rem; border-top: 1px solid var(--border); font-size: 1.3rem;">
          <a href="${withBase("/")}">&larr; Back to Home</a> &bull; <a href="${withBase("/prose")}">All Prose</a>
        </div>
      </article>
    `;
    if (typeof initLightbox === "function") initLightbox();
    prefixRenderedUrls(viewEl);
    window.scrollTo(0, 0);
  }
}

document.addEventListener("click", (e) => {
  const link = e.target.closest("a");
  if (!link) return;
  const href = link.getAttribute("href");
  if (!href) return;

  if (href.startsWith("/?") || href.startsWith("?") || href.startsWith(`${BASE}?`)) {
    e.preventDefault();
    const next = href.startsWith("?") ? `${BASE}${href}` : withBase(href);
    window.history.pushState({}, "", next);
    renderRoute();
    return;
  }

  if (
    href.startsWith("/") &&
    !href.startsWith("//") &&
    !href.endsWith(".xml") &&
    !href.endsWith(".txt") &&
    !href.endsWith(".svg") &&
    !href.endsWith(".png") &&
    !href.endsWith(".jpg") &&
    !href.endsWith(".webp")
  ) {
    e.preventDefault();
    window.history.pushState({}, "", href);
    renderRoute();
  }
});

document.addEventListener("submit", (e) => {
  const form = e.target;
  if (form.id === "contact-form" || form.getAttribute("action")?.startsWith("mailto:")) {
    e.preventDefault();

    const hp = form.querySelector("#hp_contact_check")?.value;
    if (hp) {
      console.warn("Bot submission blocked via honeypot field.");
      return;
    }

    const email = form.querySelector("#exampleEmailInput")?.value || "";
    const reason = form.querySelector("#exampleRecipientInput")?.value || "Inquiry";
    const message = form.querySelector("#exampleMessage")?.value || "";
    const copy = form.querySelector('input[type="checkbox"]')?.checked;

    if (!email || !message) {
      alert("Please enter your email and message.");
      return;
    }

    const recipient = document.querySelector('meta[name="locus-contact"]')?.content?.trim() || "";
    if (!recipient) {
      alert("Contact is not configured.");
      return;
    }
    let mailto = `mailto:${recipient}?subject=${encodeURIComponent(reason + " - " + email)}&body=${encodeURIComponent(message)}`;
    if (copy && email) {
      mailto += `&cc=${encodeURIComponent(email)}`;
    }
    window.location.href = mailto;
  }
});

window.addEventListener("popstate", () => {
  renderRoute();
});

document.addEventListener("DOMContentLoaded", async () => {
  if (typeof initLightbox === "function") initLightbox();
  await loadData();
  renderSidebar();
  prefixRenderedUrls(document);
  renderRoute();
});

if (import.meta.hot) {
  import.meta.hot.on("vite:beforeUpdate", async () => {
    await loadData();
    renderSidebar();
    renderRoute();
  });
}
