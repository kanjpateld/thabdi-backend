import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { v2 as cloudinary } from 'cloudinary';
import { cloudinaryEnabled, env, isVercel, uploadDir } from '../config/env';

export type UploadKind = 'product' | 'logo' | 'receipt';

export interface StoredFile {
  url: string;
  publicId: string;
}

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
export const ALLOWED_MIME = Object.keys(EXT);

if (cloudinaryEnabled) {
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

/** Saves an uploaded image to Cloudinary (if configured) or to local disk under /uploads. */
export async function saveFile(buffer: Buffer, mime: string, kind: UploadKind): Promise<StoredFile> {
  const ext = EXT[mime];
  if (!ext) throw new Error('Unsupported file type');

  if (cloudinaryEnabled) {
    const result = await new Promise<{ secure_url: string; public_id: string }>((resolve, reject) => {
      cloudinary.uploader
        .upload_stream({ folder: `kathiyawadi/${kind}`, resource_type: 'image' }, (err, res) =>
          err || !res ? reject(err ?? new Error('Upload failed')) : resolve(res),
        )
        .end(buffer);
    });
    return { url: result.secure_url, publicId: result.public_id };
  }

  if (isVercel) {
    // Vercel's filesystem is read-only and not shared between instances, so local uploads cannot work there.
    throw new Error('Image uploads need Cloudinary on Vercel: set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET');
  }

  const name = `${crypto.randomUUID()}.${ext}`;
  const dir = path.join(uploadDir, kind);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, name), buffer);
  return { url: `/uploads/${kind}/${name}`, publicId: `local:${kind}/${name}` };
}

/** Best-effort removal of a previously stored file. Never throws. */
export async function deleteFile(publicId: string | null | undefined) {
  if (!publicId) return;
  try {
    if (publicId.startsWith('local:')) {
      const rel = publicId.slice('local:'.length);
      const full = path.resolve(uploadDir, rel);
      if (full.startsWith(uploadDir + path.sep)) await fs.unlink(full);
    } else if (cloudinaryEnabled) {
      await cloudinary.uploader.destroy(publicId);
    }
  } catch {
    // ignore: the file may already be gone
  }
}
