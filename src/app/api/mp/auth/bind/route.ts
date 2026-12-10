import { getMembershipStatus } from '@/lib/membership';
import { readBoundedJson, bodyErrorResponse } from '@/lib/api-security';
import { requireRequestBudget, trustedClientAddress } from '@/lib/request-rate-limit';
import { MiniappAuthError, bindMiniappSession } from '@/lib/miniapp-auth';
import { type NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  const limited = requireRequestBudget('mp-bind-ip', trustedClientAddress(request), 10, 600_000);
  if (limited) return limited;
  try {
    const body = await readBoundedJson(request, 4_096) as Record<string, unknown>;
    const result = await bindMiniappSession({
      request,
      code: typeof body?.code === 'string' ? body.code : '',
    });
    return NextResponse.json({
      success: true,
      ...result,
      membership: await getMembershipStatus(result.userId),
    });
  } catch (error) {
    const bodyError = bodyErrorResponse(error);
    if (bodyError) return bodyError;
    if (error instanceof MiniappAuthError) {
      return NextResponse.json(
        { success: false, code: error.code, error: error.message },
        { status: error.status }
      );
    }
    console.error('[mp/auth/bind]', error);
    return NextResponse.json(
      {
        success: false,
        code: 'INTERNAL_ERROR',
        error: '小程序绑定失败，请稍后重试',
      },
      { status: 500 }
    );
  }
}
