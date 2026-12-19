export const dynamic = 'force-dynamic';

/** Liveness check for the web process (docs/01-architecture.md §11). */
export function GET() {
  return Response.json({ data: { status: 'ok' } });
}
