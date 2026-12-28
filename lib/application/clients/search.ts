export function clientSearchFilter(search: string | undefined): string | null {
  const safe = search?.trim().replace(/[,()\\*]/g, '');
  return safe ? `name.ilike.%${safe}%,email.ilike.%${safe}%` : null;
}