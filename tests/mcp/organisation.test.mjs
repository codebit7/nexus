import assert from 'node:assert/strict';
import test from 'node:test';
import { createMcpOrganisationResolver } from '../../lib/security/resolve-organisation.ts';
import { McpAuthorizationError } from '../../lib/security/permissions.ts';

const validContext = {
  userId: 'user-1',
  email: 'member@example.com',
  memberId: 'user-1',
  orgId: 'org-1',
  userRole: 'member',
};

const validMember = {
  id: 'user-1',
  org_id: 'org-1',
  user_role: 'admin',
  is_owner: true,
};

function createResolver(member = validMember) {
  const calls = [];
  const resolver = createMcpOrganisationResolver({
    async resolveMember(identity) {
      calls.push(identity);
      return member;
    },
  });
  return { resolver, calls };
}

function assertDenied(promise) {
  return assert.rejects(promise, (error) => {
    assert.ok(error instanceof McpAuthorizationError);
    assert.equal(error.message, 'Not authorized');
    return true;
  });
}

test('resolves admin membership and the owner flag from the repository', async () => {
  const { resolver, calls } = createResolver();
  const context = await resolver(validContext);

  assert.deepEqual(calls, [{ userId: 'user-1', orgId: 'org-1' }]);
  assert.deepEqual(context, { ...validContext, userRole: 'admin', isOwner: true });
});

test('resolves member membership and a false owner flag from the repository', async () => {
  const { resolver } = createResolver({ ...validMember, user_role: 'member', is_owner: false });
  const context = await resolver(validContext);

  assert.equal(context.userRole, 'member');
  assert.equal(context.isOwner, false);
});

test('denies missing membership', async () => {
  const { resolver } = createResolver(null);
  await assertDenied(resolver(validContext));
});

test('denies a membership in a different organization', async () => {
  const { resolver } = createResolver({ ...validMember, org_id: 'org-2' });
  await assertDenied(resolver(validContext));
});

test('denies a membership with a different user or member id', async () => {
  const { resolver } = createResolver({ ...validMember, id: 'member-2' });
  await assertDenied(resolver(validContext));
});

test('denies unsupported roles', async () => {
  const { resolver } = createResolver({ ...validMember, user_role: 'owner' });
  await assertDenied(resolver(validContext));
});

test('denies repository failures with the generic authorization error', async () => {
  const resolver = createMcpOrganisationResolver({
    async resolveMember() {
      throw new Error('database details');
    },
  });

  await assertDenied(resolver(validContext));
});


test('denies a caller whose member id does not match its authenticated user', async () => {
  const { resolver, calls } = createResolver();
  await assertDenied(resolver({ ...validContext, memberId: 'other-member' }));
  assert.deepEqual(calls, [{ userId: 'user-1', orgId: 'org-1' }]);
});
