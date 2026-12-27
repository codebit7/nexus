import assert from 'node:assert/strict';
import test from 'node:test';
import { createMcpResourceAuthorizer } from '../../lib/security/authorize-resource.ts';
import { McpAuthorizationError } from '../../lib/security/permissions.ts';

const context = {
  userId: 'user-1',
  email: 'user@example.com',
  memberId: 'member-1',
  orgId: 'org-1',
  userRole: 'member',
};

function createHarness({ role = 'member', isOwner = false, resources = {}, assignments = [], clientAssignments = [] } = {}) {
  const calls = [];
  const repository = {
    async getResourceRelationship(resourceType, resourceId, orgId) {
      calls.push(['get', resourceType, resourceId, orgId]);
      return resources[`${resourceType}:${resourceId}`] ?? null;
    },
    async isProjectAssigned(orgId, projectId, memberId) {
      calls.push(['assignment', orgId, projectId, memberId]);
      return assignments.some((row) => row.orgId === orgId && row.projectId === projectId && row.memberId === memberId);
    },
    async isClientLinkedToAssignedProject(orgId, clientId, memberId) {
      calls.push(['clientAssignment', orgId, clientId, memberId]);
      return clientAssignments.some((row) => row.orgId === orgId && row.clientId === clientId && row.memberId === memberId);
    },
  };
  const resolveOrganisation = async () => ({
    userId: 'user-1',
    memberId: 'member-1',
    orgId: 'org-1',
    userRole: role,
    isOwner,
  });
  return { authorize: createMcpResourceAuthorizer(repository, resolveOrganisation), calls };
}

function resource(orgId = 'org-1', values = {}) {
  return { orgId, ...values };
}

async function denial(authorize, resourceType, resourceId, action = 'read') {
  await assert.rejects(authorize(context, resourceType, resourceId, action), (error) => {
    assert.ok(error instanceof McpAuthorizationError);
    assert.equal(error.message, 'Not authorized');
    return true;
  });
}

test('returns the resource identity and trusted tenant after authorization', async () => {
  const { authorize } = createHarness({
    resources: { 'project:p1': resource() },
    assignments: [{ orgId: 'org-1', projectId: 'p1', memberId: 'member-1' }],
  });
  assert.deepEqual(await authorize(context, 'project', 'p1', 'read'), {
    resourceType: 'project', resourceId: 'p1', orgId: 'org-1',
  });
});

test('rejects create actions because resource authorization only covers existing resources', async () => {
  const { authorize } = createHarness({ resources: { 'project:p1': resource() } });
  await denial(authorize, 'project', 'p1', 'create');
});

test('missing and cross-tenant resource IDs receive identical generic denials for reads and writes', async () => {
  for (const resourceType of ['project', 'task', 'client', 'invoice', 'teamMember', 'meetingNote']) {
    for (const action of ['read', 'update']) {
      const missing = createHarness();
      const crossTenant = createHarness({ resources: { [`${resourceType}:foreign`]: resource('org-2') } });
      const errors = [];
      for (const [harness, id] of [[missing, 'missing'], [crossTenant, 'foreign']]) {
        try {
          await harness.authorize(context, resourceType, id, action);
        } catch (error) {
          errors.push([error.name, error.message]);
        }
      }
      assert.deepEqual(errors[0], errors[1]);
      assert.equal(errors[0][1], 'Not authorized');
    }
  }
});

test('denies tasks whose parent project belongs to another organization', async () => {
  const { authorize } = createHarness({
    resources: { 'task:t1': resource('org-1', { projectId: 'p2', projectOrgId: 'org-2' }) },
    assignments: [{ orgId: 'org-1', projectId: 'p2', memberId: 'member-1' }],
  });
  await denial(authorize, 'task', 't1', 'update');
});

test('allows assigned project and task access and denies unassigned access', async () => {
  const resources = {
    'project:p1': resource(),
    'task:t1': resource('org-1', { projectId: 'p1', projectOrgId: 'org-1', assigneeId: 'member-1' }),
  };
  const assigned = createHarness({
    resources,
    assignments: [{ orgId: 'org-1', projectId: 'p1', memberId: 'member-1' }],
  });
  assert.equal((await assigned.authorize(context, 'project', 'p1', 'read')).orgId, 'org-1');
  assert.equal((await assigned.authorize(context, 'task', 't1', 'read')).resourceId, 't1');
  const unassigned = createHarness({ resources: {
    ...resources,
    'task:t1': resource('org-1', { projectId: 'p1', projectOrgId: 'org-1', assigneeId: 'member-2' }),
  } });
  await denial(unassigned.authorize, 'project', 'p1');
  await denial(unassigned.authorize, 'task', 't1', 'read');
  await denial(unassigned.authorize, 'task', 't1', 'update');
});

test('allows a directly assigned task read without project assignment', async () => {
  const { authorize } = createHarness({ resources: {
    'task:t1': resource('org-1', { projectId: 'p1', projectOrgId: 'org-1', assigneeId: 'member-1' }),
  } });
  assert.equal((await authorize(context, 'task', 't1', 'read')).resourceId, 't1');
});

test('project assignment permits task reads but not updates to tasks assigned to someone else', async () => {
  const { authorize } = createHarness({
    resources: {
      'task:t1': resource('org-1', { projectId: 'p1', projectOrgId: 'org-1', assigneeId: 'member-2' }),
    },
    assignments: [{ orgId: 'org-1', projectId: 'p1', memberId: 'member-1' }],
  });
  assert.equal((await authorize(context, 'task', 't1', 'read')).resourceId, 't1');
  await denial(authorize, 'task', 't1', 'update');
});

test('allows a member to update a task directly assigned to them', async () => {
  const { authorize } = createHarness({ resources: {
    'task:t1': resource('org-1', { projectId: 'p1', projectOrgId: 'org-1', assigneeId: 'member-1' }),
  } });
  assert.equal((await authorize(context, 'task', 't1', 'update')).resourceId, 't1');
});

test('allows a directly assigned projectless task and denies an unassigned projectless task', async () => {
  const { authorize } = createHarness({ resources: {
    'task:mine': resource('org-1', { assigneeId: 'member-1' }),
    'task:other': resource('org-1', { assigneeId: 'member-2' }),
  } });
  assert.equal((await authorize(context, 'task', 'mine', 'read')).resourceId, 'mine');
  assert.equal((await authorize(context, 'task', 'mine', 'update')).resourceId, 'mine');
  await denial(authorize, 'task', 'other', 'read');
  await denial(authorize, 'task', 'other', 'update');
});

test('limits client and invoice visibility to clients linked to assigned projects', async () => {
  const resources = {
    'client:c1': resource(),
    'invoice:i1': resource('org-1', { clientId: 'c1', clientOrgId: 'org-1' }),
  };
  const assigned = createHarness({
    resources,
    clientAssignments: [{ orgId: 'org-1', clientId: 'c1', memberId: 'member-1' }],
  });
  assert.equal((await assigned.authorize(context, 'client', 'c1', 'read')).resourceType, 'client');
  assert.equal((await assigned.authorize(context, 'invoice', 'i1', 'read')).resourceId, 'i1');
  const unassigned = createHarness({ resources });
  await denial(unassigned.authorize, 'client', 'c1');
  await denial(unassigned.authorize, 'invoice', 'i1');
});

test('denies invoices whose linked client belongs to another organization', async () => {
  for (const role of ['member', 'admin']) {
    const { authorize } = createHarness({ role, resources: {
      'invoice:i1': resource('org-1', { clientId: 'c1', clientOrgId: 'org-2' }),
    } });
    await denial(authorize, 'invoice', 'i1');
  }
});

test('denies projects whose linked client belongs to another organization', async () => {
  for (const role of ['member', 'admin']) {
    const { authorize } = createHarness({ role, resources: {
      'project:p1': resource('org-1', { clientId: 'c1', clientOrgId: 'org-2' }),
    } });
    await denial(authorize, 'project', 'p1');
  }
});

test('members can access only their own meeting notes', async () => {
  const { authorize } = createHarness({ resources: {
    'meetingNote:mine': resource('org-1', { createdBy: 'member-1' }),
    'meetingNote:theirs': resource('org-1', { createdBy: 'member-2' }),
  } });
  assert.equal((await authorize(context, 'meetingNote', 'mine', 'read')).resourceId, 'mine');
  await denial(authorize, 'meetingNote', 'theirs');
});

test('admins can access another member meeting note within their tenant', async () => {
  const { authorize } = createHarness({ role: 'admin', resources: {
    'meetingNote:theirs': resource('org-1', { createdBy: 'member-2' }),
  } });
  assert.equal((await authorize(context, 'meetingNote', 'theirs', 'read')).resourceId, 'theirs');
});

test('denies meeting notes whose linked project belongs to another organization', async () => {
  for (const role of ['member', 'admin']) {
    const { authorize } = createHarness({ role, resources: {
      'meetingNote:crossProject': resource('org-1', {
        projectId: 'p2', projectOrgId: 'org-2', createdBy: 'member-1',
      }),
    } });
    await denial(authorize, 'meetingNote', 'crossProject');
  }
});

test('admins can manage members but cannot manage or delete the workspace owner', async () => {
  const { authorize } = createHarness({ role: 'admin', isOwner: true, resources: {
    'teamMember:regular': resource(),
    'teamMember:owner': resource('org-1', { isOwner: true }),
  } });
  assert.equal((await authorize(context, 'teamMember', 'regular', 'manageRole')).resourceId, 'regular');
  await denial(authorize, 'teamMember', 'owner', 'manageRole');
  await denial(authorize, 'teamMember', 'owner', 'delete');
});

test('uses the revalidated organization and member identity for repository checks', async () => {
  const { authorize, calls } = createHarness({ resources: {
    'project:p1': resource(),
  } });
  await denial(authorize, 'project', 'p1');
  assert.deepEqual(calls, [
    ['get', 'project', 'p1', 'org-1'],
    ['assignment', 'org-1', 'p1', 'member-1'],
  ]);
});

test('converts resolver and repository failures into a generic authorization denial', async () => {
  const repository = {
    async getResourceRelationship() { throw new Error('sensitive database detail'); },
    async isProjectAssigned() { return false; },
    async isClientLinkedToAssignedProject() { return false; },
  };
  const authorize = createMcpResourceAuthorizer(repository, async () => { throw new Error('private context detail'); });
  await denial(authorize, 'project', 'p1');
});
