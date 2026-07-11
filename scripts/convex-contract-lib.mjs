export const CRITICAL_CONVEX_MODULES = new Set([
  "profiles",
  "publicReviews",
  "landingAssets",
  "community",
  "playerHistory",
  "players",
  "memberLink",
]);

export function collectCriticalAnyApiReferences(source) {
  const references = [];
  const pattern = /\banyApi\.([A-Za-z_$][\w$]*)\.([A-Za-z_$][\w$]*)/g;
  for (const match of source.matchAll(pattern)) {
    if (CRITICAL_CONVEX_MODULES.has(match[1])) references.push(`${match[1]}.${match[2]}`);
  }
  return references;
}

export function collectExportedFunctions(source) {
  return new Set(
    [...source.matchAll(/export\s+const\s+([A-Za-z_$][\w$]*)\s*=/g)].map((match) => match[1]),
  );
}

export function findMissingReferences(references, exportsByModule) {
  return [...new Set(references)].filter((reference) => {
    const [moduleName, functionName] = reference.split(".");
    return !exportsByModule.get(moduleName)?.has(functionName);
  });
}
