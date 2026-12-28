export function memberTaskFilter(memberId: string, projectIds: string[]): string {
  const assigned = `assignee_id.eq.${encodeURIComponent(memberId)}`;
  if (projectIds.length === 0) return assigned;
  return `${assigned},project_id.in.(${projectIds.map((id) => encodeURIComponent(id)).join(',')})`;
}
