import { NextRequest, NextResponse } from 'next/server';
import { bodyErrorResponse, readBoundedJson, requireAdminRequest, requireSameOrigin } from '@/lib/api-security';
import { requireRequestBudget, trustedClientAddress } from '@/lib/request-rate-limit';
import { openPracticeStore, parsePractice } from '@/lib/analytics/workbuddy-practice.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
let store: ReturnType<typeof openPracticeStore> | undefined;
function receipts() { return store ??= openPracticeStore(); }

export async function POST(request: NextRequest) {
  const blocked = requireSameOrigin(request) ||
    requireRequestBudget('workbuddy-practice', trustedClientAddress(request), 120);
  if (blocked) return blocked;
  try {
    const practice = parsePractice(await readBoundedJson(request, 1024));
    if (!practice) return NextResponse.json({ success: false }, { status: 400 });
    receipts().record(practice);
    return NextResponse.json({ success: true });
  } catch (err) {
    return bodyErrorResponse(err) || NextResponse.json({ success: false }, { status: 503 });
  }
}

export async function GET(request: NextRequest) {
  const auth = await requireAdminRequest(request);
  if ('response' in auth) return auth.response;
  return NextResponse.json({ success: true, ...receipts().summary(request.nextUrl.searchParams.get('days')) },
    { headers: { 'Cache-Control': 'no-store' } });
}
