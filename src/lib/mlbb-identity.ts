export type MlbbIdentity = {
  mlbbId: string | null;
  mlbbServerId: string | null;
};

const LEGACY_COMBINED_PATTERN =
  /^(\d{4,16})\s*(?:\(\s*(?:server\s*)?(\d{1,6})\s*\)|-\s*(\d{1,6}))$/i;

export function parseLegacyMlbbIdentity(value: string | null | undefined): MlbbIdentity | null {
  const match = value?.trim().match(LEGACY_COMBINED_PATTERN);
  if (!match) return null;
  return { mlbbId: match[1], mlbbServerId: match[2] ?? null };
}

export function resolveMlbbIdentity(input: {
  mlbbId?: string | null;
  mlbbServerId?: string | null;
  mobileLegendId?: string | null;
  mlbbServer?: string | null;
}): MlbbIdentity {
  const canonicalId = firstText(input.mlbbId, input.mobileLegendId);
  const canonicalServer = firstText(input.mlbbServerId, input.mlbbServer);
  const legacy = parseLegacyMlbbIdentity(canonicalId);

  return {
    mlbbId: legacy?.mlbbId ?? canonicalId,
    mlbbServerId: canonicalServer ?? legacy?.mlbbServerId ?? null,
  };
}

export function formatMlbbIdentity(
  mlbbId: string | null | undefined,
  mlbbServerId: string | null | undefined,
): string {
  const id = mlbbId?.trim();
  if (!id) return "-";
  const server = mlbbServerId?.trim();
  return server ? `${id} (${server})` : id;
}

function firstText(...values: Array<string | null | undefined>): string | null {
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed) return trimmed;
  }
  return null;
}
