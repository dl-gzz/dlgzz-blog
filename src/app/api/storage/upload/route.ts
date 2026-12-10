import { uploadFile } from '@/storage';
import { bodyErrorResponse, readBoundedFormData, requireSession, requireSameOrigin } from '@/lib/api-security';
import { uploadedImageType } from '@/lib/upload-policy';
import { requireRequestBudget } from '@/lib/request-rate-limit';
import { StorageError } from '@/storage/types';
import { type NextRequest, NextResponse } from 'next/server';

export async function POST(request: NextRequest) {
  const csrf = requireSameOrigin(request);
  if (csrf) return csrf;
  const access = await requireSession();
  if ('response' in access) return access.response;
  const limited = requireRequestBudget('image-upload', access.session.user.id, 20);
  if (limited) return limited;
  try {
    const formData = await readBoundedFormData(request, 11 * 1024 * 1024);
    const file = formData.get('file');
    const folder = formData.get('folder');

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 });
    }

    // Validate file size (max 10MB)
    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json(
        { error: 'File size exceeds the 10MB limit' },
        { status: 400 }
      );
    }

    // Validate file type (optional, based on your requirements)
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      return NextResponse.json(
        { error: 'File type not supported' },
        { status: 400 }
      );
    }

    // Convert File to Buffer
    const buffer = Buffer.from(await file.arrayBuffer());
    const detected = uploadedImageType(buffer);
    if (!detected || detected.mime !== file.type) {
      return NextResponse.json({ error: 'Invalid image contents' }, { status: 400 });
    }
    if (folder !== null && (typeof folder !== 'string' ||
        folder.length > 120 || !/^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/.test(folder))) {
      return NextResponse.json({ error: 'Invalid upload folder' }, { status: 400 });
    }

    // Upload to storage
    const result = await uploadFile(
      buffer,
      `image.${detected.extension}`,
      detected.mime,
      `users/${encodeURIComponent(access.session.user.id)}${folder ? `/${folder}` : ''}`
    );

    return NextResponse.json(result);
  } catch (error) {
    const bodyError = bodyErrorResponse(error);
    if (bodyError) return bodyError;
    console.error('[storage] image upload failed');

    if (error instanceof StorageError) {
      return NextResponse.json({ error: 'Storage unavailable' }, { status: 500 });
    }

    return NextResponse.json(
      { error: 'Something went wrong while uploading the file' },
      { status: 500 }
    );
  }
}
