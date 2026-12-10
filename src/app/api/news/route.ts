import { readSession } from '@/server/auth';
import { jsonError } from '@/server/http';
import { newsView } from '@/server/news';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  if (!(await readSession())) return jsonError('Sign in required.', 401);
  return Response.json(await newsView());
}
