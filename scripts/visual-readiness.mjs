// Serialized into the browser by Playwright; no module-local dependencies.
export function visibleImagesReady() {
  return Array.from(document.images).every((image) => {
    const rect = image.getBoundingClientRect();
    const visible =
      rect.width > 0 &&
      rect.height > 0 &&
      rect.bottom > 0 &&
      rect.right > 0 &&
      rect.top < window.innerHeight &&
      rect.left < window.innerWidth;
    return !visible || (image.complete && image.naturalWidth > 0);
  });
}

// Wait for the stable V02 shell; editorial collections may be empty or still loading.
export function landingContentReady() {
  const root = document.querySelector('.plp-home[data-landing-v3-structure="true"]');
  if (!root) return false;
  return [
    "#home .plp-v063-hero-intro h1",
    "#community",
    "#map",
    "#merch",
    "#join",
    ".plp-public-footer",
  ].every((selector) => root.querySelector(selector));
}
