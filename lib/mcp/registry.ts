import type { McpServer } from '@modelcontextprotocol/server';

export type McpCapabilityRegistration = (server: McpServer) => void;

type RegistrationState = 'registering' | 'registered' | 'failed';

const registrationStates = new WeakMap<McpServer, RegistrationState>();

export function registerMcpCapabilities(
  server: McpServer,
  registrations: readonly McpCapabilityRegistration[]
): void {
  const currentState = registrationStates.get(server);
  if (currentState === 'failed') {
    throw new Error('MCP capability registration failed; discard this server instance.');
  }

  if (currentState) {
    throw new Error('MCP capabilities are already registered for this server.');
  }

  registrationStates.set(server, 'registering');
  try {
    for (const register of registrations) {
      register(server);
    }
    registrationStates.set(server, 'registered');
  } catch (error) {
    registrationStates.set(server, 'failed');
    throw error;
  }
}
