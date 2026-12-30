import { protectedResourceMetadata } from '@/lib/oauth/metadata';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
  return Response.json(protectedResourceMetadata(request), {
    headers: { 'Access-Control-Allow-Origin': '*' },
  });
}