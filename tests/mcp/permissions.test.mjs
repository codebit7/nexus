import assert from 'node:assert/strict';
import test from 'node:test';
import {
  McpAuthorizationError,
  hasMcpPermission,
  requireMcpPermission,
} from '../../lib/security/permissions.ts';

const adminContext = { userId: 'user-1', memberId: 'member-1', userRole: 'admin', isOwner: false };
const ownerContext = { userId: 'user-1', memberId: 'member-1', userRole: 'admin', isOwner: true };
const memberContext = { userId: 'user-2', memberId: 'member-2', userRole: 'member', isOwner: false };

test('admins can read and manage tenant resources', () => {
  const resourceTypes = ['project', 'task', 'client', 'invoice', 'teamMember', 'meetingNote'];
  const actions = ['read', 'create', 'update', 'delete'];

  for (const resourceType of resourceTypes) {
    for (const action of actions) {
      assert.equal(hasMcpPermission(adminContext, resourceType, action), true, `${resourceType}:${action}`);
    }
  }
});

test('members can read tenant resources subject to object-level checks', () => {
  for (const resourceType of ['project', 'task', 'client', 'invoice']) {
    assert.equal(hasMcpPermission(memberContext, resourceType, 'read'), true, resourceType);
  }
});

test('members can create tasks, but task updates require assignment checks and deletes are denied', () => {
  assert.equal(hasMcpPermission(memberContext, 'task', 'create'), true);
  assert.equal(hasMcpPermission(memberContext, 'task', 'update'), true);
  assert.equal(hasMcpPermission(memberContext, 'task', 'delete'), false);
});

test('members can create and access meeting notes subject to ownership checks', () => {
  for (const action of ['read', 'create', 'update', 'delete']) {
    assert.equal(hasMcpPermission(memberContext, 'meetingNote', action), true, action);
  }
});

test('members cannot manage projects, clients, invoices, or team members', () => {
  for (const resourceType of ['project', 'client', 'invoice', 'teamMember']) {
    for (const action of ['create', 'update', 'delete', 'manageRole']) {
      assert.equal(hasMcpPermission(memberContext, resourceType, action), false, `${resourceType}:${action}`);
    }
  }
});

test('only workspace owners can manage member roles', () => {
  assert.equal(hasMcpPermission(ownerContext, 'teamMember', 'manageRole'), true);
  assert.equal(hasMcpPermission(adminContext, 'teamMember', 'manageRole'), false);
  assert.equal(hasMcpPermission(memberContext, 'teamMember', 'manageRole'), false);
});

test('admins cannot delete or change the role of the workspace owner', () => {
  assert.equal(hasMcpPermission(adminContext, 'teamMember', 'delete', true), false);
  assert.equal(hasMcpPermission(adminContext, 'teamMember', 'manageRole', true), false);
  assert.equal(hasMcpPermission(ownerContext, 'teamMember', 'delete', true), false);
  assert.equal(hasMcpPermission(ownerContext, 'teamMember', 'manageRole', true), false);
});

test('unknown roles and unsupported actions are denied', () => {
  const unknownRoleContext = { ...memberContext, userRole: 'superuser' };
  assert.equal(hasMcpPermission(unknownRoleContext, 'project', 'read'), false);
  assert.equal(hasMcpPermission(memberContext, 'task', 'publish'), false);
  assert.equal(hasMcpPermission({ ...memberContext, userRole: null }, 'task', 'read'), false);
});

test('requireMcpPermission throws only the generic authorization error on denial', () => {
  assert.doesNotThrow(() => requireMcpPermission(memberContext, 'task', 'read'));
  assert.throws(
    () => requireMcpPermission(memberContext, 'project', 'update'),
    (error) => error instanceof McpAuthorizationError && error.message === 'Not authorized',
  );
});
