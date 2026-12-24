# MCP foundation overview

This directory contains the server-side foundation for Nexus Model Context Protocol (MCP) integration. It uses the official TypeScript server package, `@modelcontextprotocol/server`, pinned to version `2.3.1`. The SDK implements the MCP protocol; application code should use SDK protocol types and lifecycle behavior instead of defining competing wire formats.

## Protocol assumptions

MCP is a JSON-RPC based protocol. Protocol behavior must follow the SDK version installed by the repository lockfile, including its negotiated protocol version and capability rules. Do not hard-code a protocol version in application code or infer compatibility from documentation for a different SDK release. Before adding an endpoint, transport, or capability, verify the official SDK API and version-specific guidance against the installed package. The server package uses the v2 API, including `ProtocolError` and `ProtocolErrorCode`.

## Module boundaries

The `lib/mcp` modules form a server-side boundary. `createMcpServer` creates a fresh SDK server, and `registerMcpCapabilities` registers capability modules once per server instance. If a registration callback fails, discard that server instance because it may be partially configured. Logging belongs here and must not depend on request payloads or client UI. Future MCP modules should keep protocol concerns separate from Nexus authorization and tenant-scoped data access. Reuse existing application services and preserve organisation and project isolation. This foundation does not itself provide tools, resources, prompts, transport, or authentication.

## HTTP transport

The MCP endpoint is available at `/api/mcp` through a Node.js App Router route. The route uses the SDK's Web Standard Streamable HTTP transport with stateless sessions and JSON responses. Each request creates a fresh MCP server and transport; session state is not retained between requests. The route accepts GET, POST, and DELETE as supported by the selected SDK transport. Other methods receive HTTP 405. POST requests must use `application/json` and are limited to 64 KiB; unsupported content types receive HTTP 415 and larger bodies receive HTTP 413.

For a local smoke test, start the app with `npm run dev` and point a compatible Streamable HTTP MCP client at `http://localhost:3000/api/mcp`. Confirm initialization and capability discovery. The current foundation registers no business capabilities, and the transport does not authenticate callers. Do not use this endpoint to access Nexus workspace data until a trusted authentication and authorization layer is implemented.

## Logging

Use `mcpLogger` from `lib/mcp/logging.ts` for structured JSON log records. Each event carries a level, timestamp, `scope`, one of the fixed event names, and its static message. Optional context is limited to elapsed duration. Set `MCP_LOG_LEVEL` to `debug`, `info`, `warn`, or `error`; the default is `info` in production and `debug` elsewhere.

Never log credentials, tokens, session identifiers, personal data, tenant or project content, request bodies, headers, or raw error objects. The logger uses fixed event messages so caller-supplied text cannot reach its output. Logging must not change request outcomes or expose data across tenant boundaries.
