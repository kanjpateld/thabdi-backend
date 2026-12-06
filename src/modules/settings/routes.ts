import { Router } from 'express';
import multer from 'multer';
import QRCode from 'qrcode';
import { z } from 'zod';
import { settingsUpdateSchema } from '../../common';
import { body, query, validate } from '../../middlewares/validate';
import { badRequest } from '../../lib/httpError';
import { ALLOWED_MIME, saveFile, type UploadKind } from '../../lib/storage';
import { getSettingsRow, toSettingsDto, updateSettings } from './service';

export const settingsRoutes = Router();

settingsRoutes.get('/', async (_req, res) => {
  res.json({ data: toSettingsDto(await getSettingsRow()) });
});

settingsRoutes.put('/', validate(settingsUpdateSchema), async (req, res) => {
  res.json({ data: await updateSettings(body(req, settingsUpdateSchema)) });
});

const qrQuery = z.object({
  format: z.enum(['png', 'svg']).default('png'),
  size: z.coerce.number().int().min(128).max(2048).default(1024),
});
settingsRoutes.get('/qr', validate(qrQuery, 'query'), async (req, res) => {
  const q = query(req, qrQuery);
  const s = await getSettingsRow();
  const opts = { errorCorrectionLevel: 'H' as const, margin: 2, width: q.size, color: { dark: '#3E1C0E', light: '#FFFFFF' } };
  if (q.format === 'svg') {
    res.type('image/svg+xml').send(await QRCode.toString(s.publicOrderUrl, { ...opts, type: 'svg' }));
    return;
  }
  res.type('image/png').send(await QRCode.toBuffer(s.publicOrderUrl, opts));
});

// ---------- uploads ----------
export const uploadRoutes = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME.includes(file.mimetype)) cb(null, true);
    else cb(badRequest('Only JPG, PNG or WEBP images are allowed'));
  },
});

const uploadQuery = z.object({ kind: z.enum(['product', 'logo', 'receipt']) });

uploadRoutes.post('/', validate(uploadQuery, 'query'), upload.single('file'), async (req, res) => {
  if (!req.file) throw badRequest('No file uploaded (field name: "file")');
  const kind = query(req, uploadQuery).kind as UploadKind;
  // Verify magic bytes, not just the declared mime type.
  const b = req.file.buffer;
  const isJpg = b[0] === 0xff && b[1] === 0xd8;
  const isPng = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  const isWebp = b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP';
  if (!isJpg && !isPng && !isWebp) throw badRequest('File content is not a valid image');
  res.status(201).json({ data: await saveFile(req.file.buffer, req.file.mimetype, kind) });
});
