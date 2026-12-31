import { WebStandardStreamableHTTPServerTransport, readRequestBody } from '@modelcontextprotocol/server';
import type { McpServer } from '@modelcontextprotocol/server';
import { McpAuthenticationError, resolveMcpContext } from './context.ts';
import type { McpContext } from './context.ts';
import { createMcpServer } from './server.ts';
import { bearerChallenge } from '../oauth/metadata.ts';

const maxRequestBodySize = 64 * 1024;

export function createMcpRequestHandler(
  serverFactory: (context: McpContext) => McpServer = createMcpServer,
  contextResolver: (request: Request) => Promise<McpContext> = resolveMcpContext,
) {
  return async function handleMcpRequest(request: Request): Promise<Response> {
    if (!['GET', 'POST', 'DELETE'].includes(request.method)) {
      return new Response(null, { status: 405, headers: { allow: 'GET, POST, DELETE' } });
    }

    let context: McpContext;
    try {
      context = await contextResolver(request);
    } catch (error) {
      if (error instanceof McpAuthenticationError) {
            return new Response(null, {
          status: error.statusCode,
          ...(error.statusCode === 401 ? { headers: { 'www-authenticate': bearerChallenge(request) } } : {}),
        });
      }
      return new Response(null, { status: 500 });
    }

    if (request.method === 'POST') {
      const contentType = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
      if (contentType !== 'application/json') {
        return new Response(null, { status: 415 });
      }

      const body = await readRequestBody(request.clone(), maxRequestBodySize);
      if (body.tooLarge) return new Response(null, { status: 413 });
    }

    const server = serverFactory(context);
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });

    try {
      await server.connect(transport);
      const response = await transport.handleRequest(request);
      if (request.method !== 'GET') {
        await server.close();
        return response;
      }
      if (!response.body) {
        await server.close();
        return response;
      }

      const reader = response.body.getReader();
      let closed = false;
      const closeServer = async () => {
        if (closed) return;
        closed = true;
        await server.close();
      };
      const body = new ReadableStream<Uint8Array>({
        async pull(controller) {
          try {
            const result = await reader.read();
            if (result.done) {
              controller.close();
              await closeServer();
            } else {
              controller.enqueue(result.value);
            }
          } catch (error) {
            controller.error(error);
            await closeServer();
          }
        },
        async cancel(reason) {
          try {
            await reader.cancel(reason);
          } finally {
            await closeServer();
          }
        },
      });
      return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers });
    } catch {
      await server.close();
      return new Response(null, { status: 500 });
    }
  };
}

export const handleMcpRequest = createMcpRequestHandler();
