import { NextRequest, NextResponse } from 'next/server';
import { requireSameOrigin, requireSession, readBoundedJson, bodyErrorResponse } from '@/lib/api-security';
import { requireRequestBudget } from '@/lib/request-rate-limit';
import { userHasPaidBlogAccess } from '@/lib/premium-access';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const csrf = requireSameOrigin(request);
  if (csrf) return csrf;
  const access = await requireSession();
  if ('response' in access) return access.response;
  if (!(await userHasPaidBlogAccess(access.session.user.id))) {
    return NextResponse.json({ error: '平台模型仅向有效会员开放' }, { status: 403 });
  }
  const limited = requireRequestBudget('circle-search', access.session.user.id, 10);
  if (limited) return limited;
  try {
    const { text, question } = await readBoundedJson(request, 64_000) as Record<string, unknown>;
    if (typeof text !== 'string' || text.length > 16_000 ||
        (question !== undefined && (typeof question !== 'string' || question.length > 4_000))) {
      return NextResponse.json({ error: '文本参数无效' }, { status: 400 });
    }

    if (!text) {
      return NextResponse.json(
        { error: '缺少文本数据' },
        { status: 400 }
      );
    }

    const apiKey = process.env.DEEPSEEK_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: 'DeepSeek API Key 未配置' },
        { status: 500 }
      );
    }

    console.log('[Circle Search] 开始调用 DeepSeek API...');
    console.log('[Circle Search] 提取的文本长度:', text.length);

    // 构建提示词
    const prompt = question
      ? `以下是从文章中选中的文本内容:\n\n"""\n${text}\n"""\n\n${question}`
      : `以下是从文章中选中的文本内容:\n\n"""\n${text}\n"""\n\n请解释这段内容，如果是中文内容，请用中文回答。`;

    // 调用 DeepSeek API
    const response = await fetch('https://api.deepseek.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'deepseek-chat',
        messages: [
          {
            role: 'user',
            content: prompt,
          },
        ],
        max_tokens: 2000,
        temperature: 0.7,
      }),
      signal: AbortSignal.timeout(45_000),
    });

    if (!response.ok) {
      await response.body?.cancel();
      console.error('[Circle Search] DeepSeek rejected the request', response.status);
      return NextResponse.json(
        { error: 'DeepSeek API 调用失败' },
        { status: response.status }
      );
    }

    const data = await response.json();
    const answer = data.choices?.[0]?.message?.content || '无法获取回答';

    console.log('[Circle Search] DeepSeek API 调用成功');

    return NextResponse.json({ answer });
  } catch (error) {
    const bodyError = bodyErrorResponse(error);
    if (bodyError) return bodyError;
    console.error('[Circle Search] Request failed', error instanceof Error ? error.name : 'Error');
    return NextResponse.json(
      { error: '服务器错误' },
      { status: 500 }
    );
  }
}
