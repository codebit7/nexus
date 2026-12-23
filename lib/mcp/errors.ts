import { ProtocolError, ProtocolErrorCode } from '@modelcontextprotocol/server';
import { ZodError } from 'zod';

export function toMcpError(error: unknown): ProtocolError {
  if (error instanceof ProtocolError) return error;

  if (error instanceof ZodError) {
    return new ProtocolError(ProtocolErrorCode.InvalidParams, 'Invalid tool input.');
  }

  return new ProtocolError(ProtocolErrorCode.InternalError, 'The request could not be completed.');
}
