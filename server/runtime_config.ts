export function runtimeDatabaseConfiguration(env: Record<string, string | undefined>) {
  const value = env.RUNTIME_DATABASE_URL;
  if (!value) return { error: "Runtime database is not configured." } as const;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { error: "Runtime database URL is invalid." } as const;
  }
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname || !url.username || !url.password)
    return { error: "Runtime database URL is invalid." } as const;
  if (env.VERCEL_ENV !== "development" && env.VERCEL_ENV !== undefined &&
      env.VERCEL_ENV !== "local" && !url.hostname.includes("-pooler"))
    return { error: "Runtime database must use the pooled Neon endpoint." } as const;
  return { url: value } as const;
}
