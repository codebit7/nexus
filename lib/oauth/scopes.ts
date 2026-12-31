export const MCP_SCOPES = ['mcp:read', 'mcp:tasks:write', 'mcp:notes:write'] as const;
export type McpScope = (typeof MCP_SCOPES)[number];

export const optionalScopes: { scope: McpScope; label: string }[] = [
  { scope: 'mcp:tasks:write', label: 'Create, change and assign tasks' },
  { scope: 'mcp:notes:write', label: 'Extract tasks from meeting text (saves drafts, uses AI)' },
];

const toolScopes: Record<string, McpScope> = {
  list_projects: 'mcp:read',
  get_project: 'mcp:read',
  get_project_progress: 'mcp:read',
  list_tasks: 'mcp:read',
  get_task: 'mcp:read',
  list_clients: 'mcp:read',
  get_client: 'mcp:read',
  list_invoices: 'mcp:read',
  get_invoice: 'mcp:read',
  get_meeting_notes: 'mcp:read',
  create_task: 'mcp:tasks:write',
  update_task: 'mcp:tasks:write',
  assign_task: 'mcp:tasks:write',
  extract_tasks_from_meeting: 'mcp:notes:write',
};

/** Read access is the minimum; anything not recognised is dropped. */
export function grantedScopes(requested: readonly unknown[]): McpScope[] {
  return MCP_SCOPES.filter((scope) => scope === 'mcp:read' || requested.includes(scope));
}

/** `undefined` scopes means a first-party session. Unlisted tools are denied to OAuth clients. */
export function isToolAllowed(tool: string, scopes: readonly string[] | undefined): boolean {
  if (!scopes) return true;
  const needed = toolScopes[tool];
  return needed !== undefined && scopes.includes(needed);
}
