import { ResourceNotFoundError, ResourceTemplate, type McpServer } from '@modelcontextprotocol/server';
import { identifierSchema } from '../schemas.ts';

const mimeType = 'application/json';

function contents(uri: URL, value: object) {
  return { contents: [{ uri: uri.href, mimeType, text: JSON.stringify(value) }] };
}

export function registerCollection(
  server: McpServer,
  name: string,
  uri: string,
  description: string,
  read: () => Promise<object>,
): void {
  server.registerResource(name, uri, { description, mimeType }, async (requested) => {
    try {
      return contents(requested, await read());
    } catch {
      throw new Error('Resource unavailable');
    }
  });
}

/** Missing, invalid and inaccessible records all look the same to the caller. */
export function registerItem(
  server: McpServer,
  name: string,
  template: string,
  description: string,
  read: (id: string) => Promise<object>,
): void {
  server.registerResource(
    name,
    new ResourceTemplate(template, { list: undefined }),
    { description, mimeType },
    async (uri, variables) => {
      const id = identifierSchema.safeParse(variables.id);
      if (!id.success) throw new ResourceNotFoundError(uri.href);
      try {
        return contents(uri, await read(id.data));
      } catch {
        throw new ResourceNotFoundError(uri.href);
      }
    },
  );
}
