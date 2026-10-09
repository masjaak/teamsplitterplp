// Serialized into the browser by Playwright; no module-local dependencies.
export function visibleImagesReady() {
  return Array.from(document.images).every((image) => {
    const rect = image.getBoundingClientRect();
    const visible = rect.width > 0 && rect.height > 0 && rect.bottom > 0 &&
      rect.right > 0 && rect.top < window.innerHeight && rect.left < window.innerWidth;
    return !visible || (image.complete && image.naturalWidth > 0);
  });
}

// The homepage can render its static hero before Convex statistics arrive.
// Canonical team logos must also load before screenshot animation settling.
export function landingContentReady() {
  const stats = Array.from(document.querySelectorAll(".plp-hero-bottom strong"));
  const logos = Array.from(document.querySelectorAll('[data-team-group="canonical"] img'));
  return stats.length === 4 &&
    stats.every((stat) => stat.textContent?.trim() && stat.textContent.trim() !== "—") &&
    logos.length > 0 && logos.every((image) => image.complete && image.naturalWidth > 0);
}
