/** Infer the image type from bytes rather than a client-controlled filename. */
export function uploadedImageType(data: Uint8Array) {
  const b = Buffer.from(data);
  if (
    b.length >= 8 &&
    b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    return { mime: 'image/png', extension: 'png' };
  if (b.length >= 3 && b[0] === 255 && b[1] === 216 && b[2] === 255)
    return { mime: 'image/jpeg', extension: 'jpg' };
  if (
    b.length >= 12 &&
    b.toString('ascii', 0, 4) === 'RIFF' &&
    b.toString('ascii', 8, 12) === 'WEBP'
  )
    return { mime: 'image/webp', extension: 'webp' };
  return null;
}
