import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { Op } from 'sequelize';
import { loginSchema, passwordChangeSchema, profileSchema, type AdminProfile } from '../../common';
import { Admin } from '../../models';
import { body, validate } from '../../middlewares/validate';
import { loginLimiter } from '../../middlewares/rateLimiters';
import { clearAuthCookie, issueAuthCookie, requireAuth } from '../../middlewares/auth';
import { badRequest, conflict, unauthorized } from '../../lib/httpError';

export const authRoutes = Router();

const toProfile = (a: Admin): AdminProfile => ({
  id: a.id,
  name: a.name,
  username: a.username,
  lastLoginAt: a.lastLoginAt?.toISOString() ?? null,
});

// Pre-computed hash so login takes the same time whether or not the username exists.
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', 12);

authRoutes.post('/login', loginLimiter, validate(loginSchema), async (req, res) => {
  const { username, password } = body(req, loginSchema);
  const admin = await Admin.findOne({ where: { username } });
  const ok = await bcrypt.compare(password, admin?.passwordHash ?? DUMMY_HASH);
  if (!admin || !ok || !admin.isActive) throw unauthorized('Invalid username or password');
  await admin.update({ lastLoginAt: new Date() });
  issueAuthCookie(res, admin.id);
  res.json({ data: toProfile(admin) });
});

authRoutes.post('/logout', (_req, res) => {
  clearAuthCookie(res);
  res.json({ data: { ok: true } });
});

authRoutes.get('/me', requireAuth, (req, res) => {
  res.json({ data: toProfile(req.admin!) });
});

authRoutes.put('/profile', requireAuth, validate(profileSchema), async (req, res) => {
  const input = body(req, profileSchema);
  const admin = req.admin!;
  const taken = await Admin.findOne({ where: { username: input.username, id: { [Op.ne]: admin.id } } });
  if (taken) throw conflict('This username is already used by another admin');
  await admin.update(input);
  res.json({ data: toProfile(admin) });
});

authRoutes.put('/password', requireAuth, validate(passwordChangeSchema), async (req, res) => {
  const { currentPassword, newPassword } = body(req, passwordChangeSchema);
  const admin = req.admin!;
  if (!(await bcrypt.compare(currentPassword, admin.passwordHash))) throw badRequest('Current password is incorrect');
  await admin.update({ passwordHash: await bcrypt.hash(newPassword, 12), passwordChangedAt: new Date() });
  // Tokens issued before the change are now rejected; issue a fresh one for this session.
  issueAuthCookie(res, admin.id);
  res.json({ data: { ok: true } });
});
