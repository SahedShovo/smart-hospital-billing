function normalizeDatabaseUrl(value: string): string {
  try {
    const url = new URL(value);
    const protocol = ['postgres:', 'postgresql:'].includes(url.protocol.toLowerCase())
      ? 'postgres:'
      : url.protocol.toLowerCase();
    const port = url.port || (protocol === 'postgres:' ? '5432' : '');
    const query = [...url.searchParams.entries()]
      .sort(([keyA, valueA], [keyB, valueB]) =>
        keyA.localeCompare(keyB) || valueA.localeCompare(valueB),
      )
      .map(([key, item]) => `${encodeURIComponent(key)}=${encodeURIComponent(item)}`)
      .join('&');

    return [
      protocol,
      url.username,
      url.password,
      url.hostname.toLowerCase(),
      port,
      url.pathname.replace(/\/+$/, ''),
      query,
    ].join('|');
  } catch {
    return value.trim();
  }
}

export function sameDatabaseUrl(left: string, right: string): boolean {
  const leftTrimmed = left.trim();
  const rightTrimmed = right.trim();
  return leftTrimmed === rightTrimmed || normalizeDatabaseUrl(leftTrimmed) === normalizeDatabaseUrl(rightTrimmed);
}

export function assertDatabaseUrlsDiffer(
  targetUrl: string,
  protectedUrl: string | undefined,
  targetName: string,
  protectedName: string,
): void {
  if (protectedUrl && sameDatabaseUrl(targetUrl, protectedUrl)) {
    throw new Error(`${targetName} must point to a separate database from ${protectedName}`);
  }
}
