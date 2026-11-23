export function createHeroAssets(signal) {
  const variant = innerWidth <= 760 || navigator.connection?.saveData || navigator.deviceMemory <= 4
    ? "mobile"
    : "desktop";
  const modelFiles = [`hall-new-v3-${variant}.glb`, "trophy-polished-v2.glb", "flag-polished-v2.glb"];
  // shortcut: models use same-origin files until the R2 public-asset contract is verified; switch this base after migration integration.
  const modelRequests = modelFiles.map((name) =>
    fetch(`/assets/plp-hall/models/${name}`, { priority: "high", signal }),
  );
  for (const request of modelRequests) request.catch(() => {});
  return { variant, modelFiles, modelRequests };
}
