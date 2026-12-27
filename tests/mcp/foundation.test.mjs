import assert from 'node:assert/strict';
import test from 'node:test';
import { McpServer, ProtocolError, ProtocolErrorCode } from '@modelcontextprotocol/server';
import { toMcpError } from '../../lib/mcp/errors.ts';
import { mcpLogger } from '../../lib/mcp/logging.ts';
import { createMcpServer } from '../../lib/mcp/server.ts';
import { registerMcpCapabilities } from '../../lib/mcp/registry.ts';
import { identifierSchema, paginationSchema, parseInput } from '../../lib/mcp/schemas.ts';

test('creates an SDK MCP server', () => {
  assert.ok(createMcpServer() instanceof McpServer);
});

test('runs registered capability modules with the server instance', () => {
  const server = createMcpServer();
  const registered = [];

  registerMcpCapabilities(server, [
    (value) => registered.push(value),
    (value) => registered.push(value),
  ]);

  assert.deepEqual(registered, [server, server]);
  assert.throws(() => registerMcpCapabilities(server, []), /already registered/);
});

test('requires discarding a server after capability registration fails', () => {
  const server = createMcpServer();

  assert.throws(() => registerMcpCapabilities(server, [() => {
    throw new Error('registration failed');
  }]), /registration failed/);
  assert.throws(() => registerMcpCapabilities(server, []), /failed.*discard this server instance/);
});

test('parses bounded shared MCP inputs', () => {
  assert.equal(parseInput(identifierSchema, '  project-1  '), 'project-1');
  assert.deepEqual(parseInput(paginationSchema, {}), { limit: 50, offset: 0 });
  assert.throws(() => parseInput(identifierSchema, ''));
  assert.throws(() => parseInput(paginationSchema, { limit: 101 }));
});

test('maps validation and unexpected errors to safe protocol errors', () => {
  const validationError = toMcpError(identifierSchema.safeParse('').error);
  const unexpectedError = toMcpError(new Error('sensitive database detail'));
  const existingError = new ProtocolError(ProtocolErrorCode.InvalidRequest, 'Bad request.');

  assert.ok(validationError instanceof ProtocolError);
  assert.equal(validationError.code, ProtocolErrorCode.InvalidParams);
  assert.equal(validationError.message, 'Invalid tool input.');
  assert.equal(unexpectedError.code, ProtocolErrorCode.InternalError);
  assert.equal(unexpectedError.message, 'The request could not be completed.');
  assert.equal(toMcpError(existingError), existingError);
});

test('logs only the declared safe context fields', () => {
  const originalInfo = console.info;
  let record;
  console.info = (value) => {
    record = JSON.parse(String(value));
  };

  try {
    mcpLogger.info({ event: 'serverInitialized', durationMs: 8, requestId: 'sensitive-session-value' }, 'Sensitive dynamic text.');
  } finally {
    console.info = originalInfo;
  }

  assert.equal(record?.scope, 'mcp');
  assert.equal(record?.event, 'serverInitialized');
  assert.equal(record?.message, 'MCP server initialized.');
  assert.equal('requestId' in (record ?? {}), false);
  assert.equal('token' in (record ?? {}), false);
});
