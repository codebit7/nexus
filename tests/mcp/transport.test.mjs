import assert from 'node:assert/strict';
import test from 'node:test';
import { createMcpRequestHandler } from '../../lib/mcp/transport.ts';
import { createMcpServer } from '../../lib/mcp/server.ts';
import { McpAuthenticationError } from '../../lib/mcp/context.ts';

const context = { userId: 'user-1', email: 'user@example.com', memberId: 'member-1', orgId: 'org-1', userRole: 'owner' };
const authenticatedHandler = createMcpRequestHandler(createMcpServer, async () => context);

test('rejects methods that are not part of the Streamable HTTP transport', async () => {
  const response = await authenticatedHandler(new Request('http://localhost/api/mcp', { method: 'PUT' }));

  assert.equal(response.status, 405);
  assert.equal(response.headers.get('allow'), 'GET, POST, DELETE');
});

test('rejects POST requests with an unsupported content type', async () => {
  const response = await authenticatedHandler(new Request('http://localhost/api/mcp', {
    method: 'POST',
    headers: { 'content-type': 'text/plain' },
    body: '{}',
  }));

  assert.equal(response.status, 415);
});

test('handles an MCP initialization request using the SDK transport', async () => {
  const response = await authenticatedHandler(new Request('http://localhost/api/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test-client', version: '1.0' } },
    }),
  }));

  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') ?? '', /application\/json/);
  const payload = await response.json();
  assert.equal(payload.jsonrpc, '2.0');
  assert.equal(payload.id, 1);
  assert.equal(payload.result.serverInfo.name, 'nexus');
  assert.equal(response.headers.has('mcp-session-id'), false);
});

test('handles a subsequent stateless MCP request', async () => {
  const response = await authenticatedHandler(new Request('http://localhost/api/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'ping', params: {} }),
  }));

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { result: {}, jsonrpc: '2.0', id: 2 });
});

test('rejects malformed JSON-RPC requests safely', async () => {
  const response = await authenticatedHandler(new Request('http://localhost/api/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: '{bad',
  }));

  assert.equal(response.status, 400);
});

test('opens the SDK event stream without creating server sessions', async () => {
  const response = await authenticatedHandler(new Request('http://localhost/api/mcp', {
    method: 'GET',
    headers: { accept: 'text/event-stream' },
  }));

  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') ?? '', /text\/event-stream/);
});

test('closes the server when the GET event stream is canceled', async () => {
  let closeCount = 0;
  const handler = createMcpRequestHandler(() => {
    const server = createMcpServer();
    const close = server.close.bind(server);
    server.close = async () => {
      closeCount += 1;
      await close();
    };
    return server;
  }, async () => context);
  const response = await handler(new Request('http://localhost/api/mcp', {
    method: 'GET',
    headers: { accept: 'text/event-stream' },
  }));

  await response.body.cancel();

  assert.equal(closeCount, 1);
});

test('rejects requests larger than the configured body limit', async () => {
  const response = await authenticatedHandler(new Request('http://localhost/api/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping', params: { value: 'x'.repeat(70_000) } }),
  }));

  assert.equal(response.status, 413);
});

test('handles DELETE through the SDK stateless transport', async () => {
  const response = await authenticatedHandler(new Request('http://localhost/api/mcp', { method: 'DELETE' }));

  assert.equal(response.status, 200);
});

test('rejects unauthenticated GET, POST, and DELETE before server setup', async () => {
  let serverFactoryCalls = 0;
  const handler = createMcpRequestHandler(() => {
    serverFactoryCalls += 1;
    return createMcpServer();
  }, async () => {
    throw new McpAuthenticationError(401);
  });

  for (const method of ['GET', 'POST', 'DELETE']) {
    const response = await handler(new Request('http://localhost/api/mcp', {
      method,
      ...(method === 'POST' ? { headers: { 'content-type': 'application/json' }, body: '{}' } : {}),
    }));
    assert.equal(response.status, 401);
  }

  assert.equal(serverFactoryCalls, 0);
});

test('passes verified context into request-scoped server setup', async () => {
  let receivedContext;
  const handler = createMcpRequestHandler((resolvedContext) => {
    receivedContext = resolvedContext;
    return createMcpServer();
  }, async () => context);

  const response = await handler(new Request('http://localhost/api/mcp', { method: 'DELETE' }));

  assert.equal(response.status, 200);
  assert.equal(receivedContext, context);
});

test('returns a generic forbidden response for verified users without an active organization', async () => {
  const handler = createMcpRequestHandler(createMcpServer, async () => {
    throw new McpAuthenticationError(403);
  });

  const response = await handler(new Request('http://localhost/api/mcp', { method: 'DELETE' }));

  assert.equal(response.status, 403);
  assert.equal(await response.text(), '');
});
