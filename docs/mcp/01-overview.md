# MCP foundation overview

This directory contains the server-side foundation for Nexus Model Context Protocol (MCP) integration. It uses the official TypeScript server package, `@modelcontextprotocol/server`, pinned to version `2.3.1`. The SDK implements the MCP protocol; application code should use SDK protocol types and lifecycle behavior instead of defining competing wire formats.

## Protocol assumptions

MCP is a JSON-RPC based protocol. Protocol behavior must follow the SDK version installed by the repository lockfile, including its negotiated protocol version and capability rules. Do not hard-code a protocol version in application code or infer compatibility from documentation for a different SDK release. Before adding an endpoint, transport, or capability, verify the official SDK API and version-specific guidance against the installed package. The server package uses the v2 API, including `ProtocolError` and `ProtocolErrorCode`.

## Module boundaries

The `lib/mcp` modules form a server-side boundary. `createMcpServer` creates a fresh SDK server, and `registerMcpCapabilities` registers capability modules once per server instance. If a registration callback fails, discard that server instance because it may be partially configured. Logging belongs here and must not depend on request payloads or client UI. Future MCP modules should keep protocol concerns separate from Nexus authorization and tenant-scoped data access. Reuse existing application services and preserve organisation and project isolation. The request handler resolves a trusted user and organization context before constructing the per-request server. This foundation does not itself provide tools, resources, prompts, or OAuth issuance.

## HTTP transport

The MCP endpoint is available at `/api/mcp` through a Node.js App Router route. The route uses the SDK's Web Standard Streamable HTTP transport with stateless sessions and JSON responses. Each request creates a fresh MCP server and transport; session state is not retained between requests. The route accepts GET, POST, and DELETE as supported by the selected SDK transport. Other methods receive HTTP 405. POST requests must use `application/json` and are limited to 64 KiB; unsupported content types receive HTTP 415 and larger bodies receive HTTP 413.

## Authentication context

Each supported request must authenticate with either a Supabase access token in a Bearer authorization header or the existing verified Supabase SSR cookie session when no Authorization header is present. Bearer tokens are verified with Supabase Auth; cookie sessions are verified through `supabase.auth.getUser()`. A malformed or rejected Bearer credential does not fall back to cookie authentication.

After authentication, the resolver looks up `team_members` by the verified Supabase user ID and derives `memberId`, `orgId`, and `userRole` from that row. The current schema and signup flow link the member row ID to the auth user ID; the row's `org_id` is the supported organization context. Caller-supplied identity, organization, or role values are ignored. Users with a future `banned_until` value are rejected.

Missing, malformed, rejected, or banned identities receive a generic HTTP 401. A verified user without a matching member row or organization receives HTTP 403. Resolution failures do not expose provider errors or identity details. OAuth issuance and client registration remain future work; this integration accepts existing Supabase credentials and does not issue MCP OAuth tokens.

For a local smoke test, start the app with `npm run dev` and point a compatible Streamable HTTP MCP client at `http://localhost:3000/api/mcp` using a supported credential source. Confirm initialization and capability discovery. The current foundation registers no business capabilities, so authentication context alone does not provide workspace tools or tool-specific authorization.

## Tenant authorization

Future business handlers must pass the trusted request `McpContext` to `resolveMcpOrganisation` before using its organization or role. This helper rechecks the caller's `team_members` row by authenticated user ID and organization ID and takes `user_role` and `is_owner` from that database row.

Use `hasMcpPermission` or `requireMcpPermission` for role-level decisions, then `authorizeMcpResource` for existing resource reads or mutations. Resource checks cover projects, tasks, clients, invoices, team members, and meeting notes. Members can read projects and their linked client/invoice data through project assignments, read tasks assigned to them or in assigned projects, update only their assigned tasks, and read/change/delete their own meeting notes. Admins can access tenant resources; only workspace owners can manage member roles, and the owner cannot be removed or have their role changed.

Creation has no existing resource ID to authorize. A handler must resolve the trusted organization, call `requireMcpPermission`, and authorize any parent resource before inserting. Every subsequent service-role read or write must still include the returned trusted `orgId` in its database filter and must not use an organization or role from tool arguments. Denials use a generic authorization error so cross-organization resource IDs do not reveal whether a row exists.

These helpers establish the authorization boundary for later MCP tool issues. No business capabilities currently consume them.

## Logging

Use `mcpLogger` from `lib/mcp/logging.ts` for structured JSON log records. Each event carries a level, timestamp, `scope`, one of the fixed event names, and its static message. Optional context is limited to elapsed duration. Set `MCP_LOG_LEVEL` to `debug`, `info`, `warn`, or `error`; the default is `info` in production and `debug` elsewhere.

Never log credentials, tokens, session identifiers, personal data, tenant or project content, request bodies, headers, or raw error objects. The logger uses fixed event messages so caller-supplied text cannot reach its output. Logging must not change request outcomes or expose data across tenant boundaries.
