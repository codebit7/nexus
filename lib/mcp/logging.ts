export type McpLogLevel = 'debug' | 'info' | 'warn' | 'error';

export const mcpLogMessages = {
  serverInitialized: 'MCP server initialized.',
  capabilitiesRegistered: 'MCP capabilities registered.',
  authFailed: 'MCP authentication failed.',
  rateLimited: 'MCP rate limit exceeded.',
  auditWriteFailed: 'MCP audit entry could not be written.',
} as const;

export type McpLogEvent = keyof typeof mcpLogMessages;

export interface McpLogContext {
  event: McpLogEvent;
  durationMs?: number;
}

const levels: Record<McpLogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const configuredLevel = process.env.MCP_LOG_LEVEL?.toLowerCase();
const minimumLevel: McpLogLevel =
  configuredLevel === 'debug' || configuredLevel === 'info' || configuredLevel === 'warn' || configuredLevel === 'error'
    ? configuredLevel
    : process.env.NODE_ENV === 'production' ? 'info' : 'debug';

function writeLog(level: McpLogLevel, context: McpLogContext) {
  if (levels[level] < levels[minimumLevel]) return;

  const record = {
    timestamp: new Date().toISOString(),
    level,
    scope: 'mcp',
    event: context.event,
    ...(typeof context.durationMs === 'number' ? { durationMs: context.durationMs } : {}),
    message: mcpLogMessages[context.event],
  };

  const serialized = JSON.stringify(record);
  if (level === 'error') console.error(serialized);
  else if (level === 'warn') console.warn(serialized);
  else if (level === 'debug') console.debug(serialized);
  else console.info(serialized);
}

export const mcpLogger = {
  debug: (context: McpLogContext) => writeLog('debug', context),
  info: (context: McpLogContext) => writeLog('info', context),
  warn: (context: McpLogContext) => writeLog('warn', context),
  error: (context: McpLogContext) => writeLog('error', context),
};
