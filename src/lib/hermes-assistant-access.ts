import 'server-only';
import { NextResponse } from 'next/server';
import { getHermesAssistantOwner } from './hermes-bridge-client';

/** Never infer ownership from an ID, cookie, caller-supplied userId or QR. */
export async function requireOwnedHermesAssistant(
  assistantId: string,
  user: {
    id: string;
    role?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
  }
) {
  try {
    const owner = await getHermesAssistantOwner(assistantId);
    if (!owner || owner !== user.id) {
      return NextResponse.json(
        { success: false, code: 'ASSISTANT_NOT_FOUND', error: '助手不存在' },
        { status: 404 }
      );
    }
    return null;
  } catch {
    return NextResponse.json(
      {
        success: false,
        code: 'OWNERSHIP_UNAVAILABLE',
        error: '暂时无法验证助手归属，请稍后重试',
      },
      { status: 503 }
    );
  }
}
