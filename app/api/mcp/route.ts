import { handleMcpRequest } from '@/lib/mcp/transport';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handleMcpRequest;
export const POST = handleMcpRequest;
export const DELETE = handleMcpRequest;
