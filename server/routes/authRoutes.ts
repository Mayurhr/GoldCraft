import bcrypt from 'bcryptjs';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { db } from '../config/database.ts';
import {
  requireAuth,
  requireRole,
  revokeToken,
  sanitizeUser,
  signAuthToken,
} from '../middleware/auth.ts';

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again in a few minutes.' },
});

const setupSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(40)
    .regex(/^[a-zA-Z0-9_.-]+$/, 'Username may contain letters, numbers, dots, underscores, or hyphens')
    .optional(),
  email: z.string().trim().email('Please enter a valid email address').max(120),
  phone: z.string().trim().max(24).optional().default(''),
  password: z.string().min(8, 'Password must be at least 8 characters').max(100),
  loadDemoData: z.boolean().optional().default(false),
});

const loginSchema = z
  .object({
    identifier: z.string().trim().min(2, 'Username or email is required').max(120).optional(),
    email: z.string().trim().min(2, 'Username or email is required').max(120).optional(),
    password: z.string().min(1, 'Password is required').max(120),
  })
  .refine((d) => Boolean(d.identifier || d.email), {
    message: 'Username or email is required',
  });

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(100),
});

const createUserSchema = z.object({
  name: z.string().trim().min(2).max(80),
  username: z
    .string()
    .trim()
    .min(3)
    .max(40)
    .regex(/^[a-zA-Z0-9_.-]+$/)
    .optional(),
  email: z.string().trim().email().max(120),
  phone: z.string().trim().max(24).optional().default(''),
  password: z.string().min(8, 'Password must be at least 8 characters').max(100),
  role: z.enum(['admin', 'manager', 'staff']),
});

const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  username: z
    .string()
    .trim()
    .min(3)
    .max(40)
    .regex(/^[a-zA-Z0-9_.-]+$/)
    .optional(),
  phone: z.string().trim().max(24).optional(),
  role: z.enum(['admin', 'manager', 'staff']).optional(),
  isActive: z.boolean().optional(),
  newPassword: z.string().min(8).max(100).optional(),
});

// Check whether an initial Admin user has been claimed yet (safe public flag)
router.get('/auth/status', async (_req, res) => {
  try {
    const users = await db.findAll('users');
    const envConfigured = Boolean((process.env.ADMIN_INITIAL_PASSWORD || '').trim().length >= 8);
    const hasAdmin = users.some((u) => u.role === 'admin');
    const settings = await db.getSettings();
    res.json({
      initialized: hasAdmin || envConfigured,
      envAdminConfigured: envConfigured,
      shopName: settings?.shopName || 'Shri Sidhi Vinayaka',
      tagline: settings?.tagline || 'BIS Hallmarked Gold & Fine Silver Jewellery',
      dbEngine: db.getMode().engine,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Unable to check auth status.' });
  }
});

// One-time atomic first-run admin setup/claim route (locks permanently once claimed or when env password set)
let setupInFlight = false;
router.post('/auth/setup', authLimiter, async (req, res) => {
  if (setupInFlight) {
    return res.status(409).json({ error: 'Setup already in progress.' });
  }
  setupInFlight = true;
  try {
    const envConfigured = Boolean((process.env.ADMIN_INITIAL_PASSWORD || '').trim().length >= 8);
    const existingUsers = await db.findAll('users');
    if (envConfigured || existingUsers.some((u) => u.role === 'admin')) {
      return res.status(403).json({
        error: 'Admin account is already initialized. Please sign in with your credentials.',
      });
    }

    const parsed = setupSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid setup input.' });
    }

    const { name, username, email, phone, password, loadDemoData } = parsed.data;
    const normalizedEmail = email.toLowerCase();
    const normalizedUsername = (username || normalizedEmail.split('@')[0] || 'admin')
      .toLowerCase()
      .replace(/[^a-z0-9_.-]/g, '');
    const passwordHash = await bcrypt.hash(password, 12);

    const created = await db.create('users', {
      name,
      username: normalizedUsername,
      email: normalizedEmail,
      phone,
      passwordHash,
      role: 'admin',
      isActive: true,
    });

    await db.logAudit({
      action: 'ADMIN_ACCOUNT_CLAIMED',
      entityType: 'user',
      entityId: created.id,
      userId: created.id,
      userName: created.name,
      details: `Initial administrator account claimed (${normalizedUsername} / ${normalizedEmail})`,
      ipAddress: req.ip,
    });

    if (loadDemoData) {
      await db.seedDemoData({ id: created.id, name: created.name });
    }

    const safeUser = sanitizeUser(created);
    const token = signAuthToken(safeUser);
    res.status(201).json({ token, user: safeUser, demoSeeded: loadDemoData });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Unable to complete initial setup.' });
  } finally {
    setupInFlight = false;
  }
});

router.post('/auth/login', authLimiter, async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials.' });
    }
    const identifier = String(parsed.data.identifier || parsed.data.email || '').trim().toLowerCase();
    const password = parsed.data.password;

    // If ADMIN_INITIAL_PASSWORD is set in env, it authenticates the env admin username or email
    const envPass = (process.env.ADMIN_INITIAL_PASSWORD || '').trim();
    const envEmail = (process.env.ADMIN_INITIAL_EMAIL || 'admin@shrisidhivinayaka.in')
      .trim()
      .toLowerCase();
    const envUsername = (process.env.ADMIN_INITIAL_USERNAME || 'admin').trim().toLowerCase();

    const allUsers = await db.findAll('users');
    let user =
      allUsers.find(
        (u) =>
          String(u.email || '').toLowerCase() === identifier ||
          (u.username && String(u.username).toLowerCase() === identifier)
      ) || null;

    if (envPass && envPass.length >= 8 && (identifier === envEmail || identifier === envUsername)) {
      const { createHash, timingSafeEqual } = await import('crypto');
      const a = createHash('sha256').update(password).digest();
      const b = createHash('sha256').update(envPass).digest();
      if (timingSafeEqual(a, b)) {
        if (!user) {
          user = await db.create('users', {
            name: 'Shop Owner',
            username: envUsername,
            email: envEmail,
            phone: '',
            passwordHash: await bcrypt.hash(envPass, 12),
            role: 'admin',
            isActive: true,
          });
        }
        const safeUser = sanitizeUser(user);
        const token = signAuthToken(safeUser);
        await db.logAudit({
          action: 'USER_LOGIN',
          entityType: 'user',
          entityId: safeUser.id,
          userId: safeUser.id,
          userName: safeUser.name,
          details: 'Signed in via configured environment admin credential',
          ipAddress: req.ip,
        });
        return res.json({ token, user: safeUser });
      }
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    if (!user || !user.passwordHash) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }
    if (!user.isActive) {
      return res.status(403).json({ error: 'This account has been deactivated by an administrator.' });
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    const safeUser = sanitizeUser(user);
    const token = signAuthToken(safeUser);
    await db.logAudit({
      action: 'USER_LOGIN',
      entityType: 'user',
      entityId: safeUser.id,
      userId: safeUser.id,
      userName: safeUser.name,
      details: `Signed in (${safeUser.role})`,
      ipAddress: req.ip,
    });
    res.json({ token, user: safeUser });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Sign in failed.' });
  }
});

router.post('/auth/logout', requireAuth, async (req, res) => {
  if (req.tokenJti) {
    revokeToken(req.tokenJti);
  }
  await db.logAudit({
    action: 'USER_LOGOUT',
    entityType: 'user',
    entityId: req.user?.id,
    userId: req.user?.id,
    userName: req.user?.name,
    details: 'Signed out',
    ipAddress: req.ip,
  });
  res.json({ ok: true });
});

router.get('/auth/me', requireAuth, async (req, res) => {
  res.json({ user: req.user });
});

router.post('/auth/change-password', requireAuth, async (req, res) => {
  try {
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid password input.' });
    }
    const existing = await db.findById('users', req.user!.id);
    if (!existing) return res.status(404).json({ error: 'User not found.' });

    const matches = await bcrypt.compare(parsed.data.currentPassword, existing.passwordHash);
    if (!matches) {
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }

    const passwordHash = await bcrypt.hash(parsed.data.newPassword, 12);
    await db.updateById('users', existing.id, { passwordHash });
    await db.logAudit({
      action: 'PASSWORD_CHANGED',
      entityType: 'user',
      entityId: existing.id,
      userId: existing.id,
      userName: existing.name,
      details: 'Password updated by user',
      ipAddress: req.ip,
    });
    res.json({ ok: true, message: 'Password updated successfully.' });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to update password.' });
  }
});

router.put('/auth/profile', requireAuth, async (req, res) => {
  try {
    const schema = z.object({
      name: z.string().trim().min(2).max(80).optional(),
      username: z
        .string()
        .trim()
        .min(3)
        .max(40)
        .regex(/^[a-zA-Z0-9_.-]+$/)
        .optional(),
      phone: z.string().trim().max(24).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile input.' });
    }
    const existing = await db.findById('users', req.user!.id);
    if (!existing) return res.status(404).json({ error: 'User not found.' });

    const updates: Record<string, any> = {};
    if (parsed.data.name !== undefined) updates.name = parsed.data.name;
    if (parsed.data.phone !== undefined) updates.phone = parsed.data.phone;
    if (parsed.data.username !== undefined) {
      const uname = parsed.data.username.toLowerCase();
      const all = await db.findAll('users');
      if (all.some((u) => u.id !== existing.id && String(u.username || '').toLowerCase() === uname)) {
        return res.status(409).json({ error: 'That username is already taken.' });
      }
      updates.username = uname;
    }
    const updated = await db.updateById('users', existing.id, updates);
    const safeUser = sanitizeUser(updated);
    res.json({ user: safeUser });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to update profile.' });
  }
});

// Admin Employee / User Management
router.get('/users', requireAuth, requireRole('admin', 'manager'), async (_req, res) => {
  const users = await db.findAll('users');
  res.json({
    users: users
      .map((u) => ({ ...sanitizeUser(u), createdAt: u.createdAt }))
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))),
  });
});

router.post('/users', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const parsed = createUserSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid user data.' });
    }
    const email = parsed.data.email.toLowerCase();
    const username = (parsed.data.username || email.split('@')[0]).toLowerCase();
    const existing = await db.findOne('users', { email });
    if (existing) {
      return res.status(409).json({ error: 'A user with this email already exists.' });
    }
    const allUsers = await db.findAll('users');
    if (allUsers.some((u) => String(u.username || '').toLowerCase() === username)) {
      return res.status(409).json({ error: 'A user with this username already exists.' });
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const created = await db.create('users', {
      name: parsed.data.name,
      username,
      email,
      phone: parsed.data.phone,
      passwordHash,
      role: parsed.data.role,
      isActive: true,
    });
    await db.logAudit({
      action: 'USER_CREATED',
      entityType: 'user',
      entityId: created.id,
      userId: req.user!.id,
      userName: req.user!.name,
      details: `Added ${parsed.data.role} account for ${username} (${email})`,
      ipAddress: req.ip,
    });
    res.status(201).json({ user: { ...sanitizeUser(created), createdAt: created.createdAt } });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to create user.' });
  }
});

router.put('/users/:id', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const parsed = updateUserSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update input.' });
    }
    const id = String(req.params.id);
    const target = await db.findById('users', id);
    if (!target) return res.status(404).json({ error: 'User not found.' });

    if (target.id === req.user!.id && parsed.data.isActive === false) {
      return res.status(400).json({ error: 'You cannot deactivate your own admin account.' });
    }

    const updates: Record<string, any> = {};
    if (parsed.data.name !== undefined) updates.name = parsed.data.name;
    if (parsed.data.username !== undefined) updates.username = parsed.data.username.toLowerCase();
    if (parsed.data.phone !== undefined) updates.phone = parsed.data.phone;
    if (parsed.data.role !== undefined) updates.role = parsed.data.role;
    if (parsed.data.isActive !== undefined) updates.isActive = parsed.data.isActive;
    if (parsed.data.newPassword) {
      updates.passwordHash = await bcrypt.hash(parsed.data.newPassword, 12);
    }

    const updated = await db.updateById('users', id, updates);
    await db.logAudit({
      action: 'USER_UPDATED',
      entityType: 'user',
      entityId: id,
      userId: req.user!.id,
      userName: req.user!.name,
      details: `Updated user ${target.email} (${Object.keys(updates).join(', ')})`,
      ipAddress: req.ip,
    });
    res.json({ user: { ...sanitizeUser(updated), createdAt: updated.createdAt } });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to update user.' });
  }
});

router.get('/audit-logs', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 50));
  const logs = await db.findAll('auditLogs');
  logs.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  res.json({ logs: logs.slice(0, limit) });
});

export default router;
