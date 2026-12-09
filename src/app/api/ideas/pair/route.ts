import { readSession } from '@/server/auth';
import { jsonError } from '@/server/http';
import { loadPair } from '@/server/pair-data';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (!(await readSession())) return jsonError('Sign in required.', 401);
  const url = new URL(request.url);
  try {
    const pair = await loadPair(
      url.searchParams.get('base') ?? '',
      url.searchParams.get('compare') ?? '',
      url.searchParams.get('interval') ?? '1d',
      url.searchParams.get('range') ?? '1y',
    );
    return Response.json(pair);
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : 'Could not load that pair.', 400);
  }
}
