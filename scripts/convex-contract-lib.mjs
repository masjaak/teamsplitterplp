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

export function collectGeneratedApiReferences(source) {
  const references = [];
  const pattern = /\bapi\.([A-Za-z_$][\w$]*)\.([A-Za-z_$][\w$]*)/g;
  for (const match of source.matchAll(pattern)) {
    if (CRITICAL_CONVEX_MODULES.has(match[1])) references.push(`${match[1]}.${match[2]}`);
  }
  return references;
}

export function collectMemberVerificationContractViolations(source) {
  const violations = [];
  if (/\banyApi\.profiles\./.test(source)) violations.push("reintroduces anyApi.profiles");
  if (/\bas (?:any|unknown)\b|\bunknown as\b/.test(source))
    violations.push("contains an unsafe cast");
  if (/type (?:MutationResult|UpdateMutationResult)\b/.test(source)) {
    violations.push("manually declares a backend mutation response");
  }
  return violations;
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
