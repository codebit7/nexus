# MCP foundation overview

This directory contains the server-side foundation for Nexus Model Context Protocol (MCP) integration. It uses the official TypeScript server package, `@modelcontextprotocol/server`, pinned to version `2.3.1`. The SDK implements the MCP protocol; application code should use SDK protocol types and lifecycle behavior instead of defining competing wire formats.

## Protocol assumptions

MCP is a JSON-RPC based protocol. Protocol behavior must follow the SDK version installed by the repository lockfile, including its negotiated protocol version and capability rules. Do not hard-code a protocol version in application code or infer compatibility from documentation for a different SDK release. Before adding an endpoint, transport, or capability, verify the official SDK API and version-specific guidance against the installed package. The server package uses the v2 API, including `ProtocolError` and `ProtocolErrorCode`.

## Module boundaries

The `lib/mcp` modules form a server-side boundary. `createMcpServer` creates a fresh SDK server, and `registerMcpCapabilities` registers capability modules once per server instance. If a registration callback fails, discard that server instance because it may be partially configured. Logging belongs here and must not depend on request payloads or client UI. Future MCP modules should keep protocol concerns separate from Nexus authorization and tenant-scoped data access. Reuse existing application services and preserve organisation and project isolation. This foundation does not itself provide tools, resources, prompts, transport, or authentication.

## Logging

Use `mcpLogger` from `lib/mcp/logging.ts` for structured JSON log records. Each event carries a level, timestamp, `scope`, one of the fixed event names, and its static message. Optional context is limited to elapsed duration. Set `MCP_LOG_LEVEL` to `debug`, `info`, `warn`, or `error`; the default is `info` in production and `debug` elsewhere.

Never log credentials, tokens, session identifiers, personal data, tenant or project content, request bodies, headers, or raw error objects. The logger uses fixed event messages so caller-supplied text cannot reach its output. Logging must not change request outcomes or expose data across tenant boundaries.
