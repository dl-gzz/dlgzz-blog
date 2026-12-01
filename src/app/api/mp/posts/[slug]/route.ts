import { getOptionalMiniappSession } from '@/lib/miniapp-auth';
import { getMiniappBlogDetail } from '@/lib/mp-blog';
import { type NextRequest, NextResponse } from 'next/server';

interface RouteProps {
  params: Promise<{
    slug: string;
  }>;
}

export async function GET(request: NextRequest, { params }: RouteProps) {
  try {
    const { slug } = await params;
    const locale = request.nextUrl.searchParams.get('locale') || 'zh';
    let userId: string | null = null;
    try {
      userId = (await getOptionalMiniappSession(request))?.userId || null;
    } catch {
      // An expired optional token behaves like an anonymous reader. The client
      // can refresh its login from the profile page without losing the post.
    }
    const detail = await getMiniappBlogDetail(
      locale,
      decodeURIComponent(slug),
      userId
    );

    if (!detail) {
      return NextResponse.json(
        { success: false, error: 'Post not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      data: detail,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('mp post detail api error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to load post detail' },
      { status: 500 }
    );
  }
}
