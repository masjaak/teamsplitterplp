// Serialized into the browser by Playwright; no module-local dependencies.
export function visibleImagesReady() {
  return Array.from(document.images).every((image) => {
    const rect = image.getBoundingClientRect();
    const visible = rect.width > 0 && rect.height > 0 && rect.bottom > 0 &&
      rect.right > 0 && rect.top < window.innerHeight && rect.left < window.innerWidth;
    return !visible || (image.complete && image.naturalWidth > 0);
  });
}
