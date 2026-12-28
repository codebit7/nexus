/** Returns why a status cannot be used on a task in this project, or null when it can. */
export async function taskStatusError(
  supabase: any, orgId: string, status: string, projectId: string | null,
): Promise<string | null> {
  const { data, error } = await supabase
    .from('task_statuses')
    .select('project_id')
    .eq('org_id', orgId)
    .eq('slug', status)
    .maybeSingle();
  if (error) return 'Failed to load status';
  if (!data) return 'Status not found';
  if (data.project_id !== null && data.project_id !== projectId) return "Status is not valid for this task's project";
  return null;
}

export async function landingStatus(supabase: any, orgId: string, projectId: string | null): Promise<string> {
  const { data, error } = await supabase
    .from('task_statuses')
    .select('slug, position, project_id')
    .eq('org_id', orgId)
    .order('position', { ascending: true });
  if (error || !data) return 'todo';
  const first = (data as { slug: string; project_id: string | null }[])
    .find((status) => status.project_id === null || status.project_id === projectId);
  return first?.slug ?? 'todo';
}

/** Project membership is what lets an assignee see the task. */
export async function addAssigneeToProject(
  supabase: any, orgId: string, projectId: string, memberId: string,
): Promise<boolean> {
  const { error } = await supabase
    .from('project_members')
    .upsert(
      { project_id: projectId, member_id: memberId, org_id: orgId },
      { onConflict: 'project_id,member_id', ignoreDuplicates: true },
    );
  return !error;
}