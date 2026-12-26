import type { McpContext } from '../mcp/context.ts';

export type McpResourceType = 'project' | 'task' | 'client' | 'invoice' | 'teamMember' | 'meetingNote';
export type McpResourceAction = 'read' | 'create' | 'update' | 'delete' | 'manageRole';

export class McpAuthorizationError extends Error {
  constructor() {
    super('Not authorized');
    this.name = 'McpAuthorizationError';
  }
}

type McpPermissionContext = Pick<McpContext, 'userId' | 'memberId' | 'userRole'> & { isOwner: boolean };

export function hasMcpPermission(
  context: McpPermissionContext,
  resourceType: McpResourceType,
  action: McpResourceAction,
  targetIsOwner = false,
): boolean {
  if (!['project', 'task', 'client', 'invoice', 'teamMember', 'meetingNote'].includes(resourceType)) return false;
  if (!['read', 'create', 'update', 'delete', 'manageRole'].includes(action)) return false;
  if (context.userRole !== 'admin' && context.userRole !== 'member') return false;

  if (action === 'manageRole') {
    return resourceType === 'teamMember' && context.userRole === 'admin' && context.isOwner && !targetIsOwner;
  }

  if (resourceType === 'teamMember' && action === 'delete' && targetIsOwner) return false;

  if (context.userRole === 'admin') return true;

  if (action === 'read') return true;
  if (resourceType === 'task') return action === 'create' || action === 'update';
  if (resourceType === 'meetingNote') return ['create', 'update', 'delete'].includes(action);

  return false;
}

export function requireMcpPermission(
  context: McpPermissionContext,
  resourceType: McpResourceType,
  action: McpResourceAction,
  targetIsOwner = false,
): void {
  if (!hasMcpPermission(context, resourceType, action, targetIsOwner)) {
    throw new McpAuthorizationError();
  }
}
