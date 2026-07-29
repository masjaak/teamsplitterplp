export function getVapidKeyVersion(publicKey: string): string {
  let first = 0x811c9dc5;
  let second = 0x9e3779b9;
  for (let index = 0; index < publicKey.length; index += 1) {
    const code = publicKey.charCodeAt(index);
    first = Math.imul(first ^ code, 0x01000193);
    second = Math.imul(second ^ code, 0x85ebca6b);
  }
  const hash =
    (first >>> 0).toString(36).padStart(7, "0") + (second >>> 0).toString(36).padStart(7, "0");
  return `vapid:${hash.slice(0, 12)}`;
}
