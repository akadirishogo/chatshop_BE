import { Router } from 'express';
import { z } from 'zod';
import { normalizeNgPhone } from '../lib/phone';
import { requestOtp, verifyOtp } from '../lib/otp';
import { REFRESH_GRACE_MS, issueRefreshToken, sha256, signAccessToken } from '../lib/tokens';
import { RefreshToken, ShopMember, User } from '../models';

const requestSchema = z.object({ phone: z.string() });
const verifySchema = z.object({ phone: z.string(), code: z.string().regex(/^\d{6}$/) });
const refreshSchema = z.object({ refreshToken: z.string().min(1) });

export const authRouter = Router();

authRouter.post('/request-otp', async (req, res) => {
  const body = requestSchema.safeParse(req.body);
  const phone = body.success ? normalizeNgPhone(body.data.phone) : null;
  if (!phone) {
    res.status(400).json({ error: 'Enter a valid Nigerian phone number' });
    return;
  }

  const result = await requestOtp(phone);
  if (!result.ok) {
    res.status(429).json({
      error: 'Please wait before requesting another code',
      retryAfterSeconds: result.retryAfterSeconds,
    });
    return;
  }
  res.json({ ok: true });
});

authRouter.post('/verify-otp', async (req, res) => {
  const body = verifySchema.safeParse(req.body);
  const phone = body.success ? normalizeNgPhone(body.data.phone) : null;
  if (!body.success || !phone) {
    res.status(400).json({ error: 'Invalid phone number or code' });
    return;
  }

  const result = await verifyOtp(phone, body.data.code);
  if (result === 'expired') {
    res.status(400).json({ error: 'That code has expired. Request a new one.' });
    return;
  }
  if (result === 'invalid') {
    res.status(400).json({ error: 'That code is not correct' });
    return;
  }

  // Signing in for the first time creates the account
  const user = await User.findOneAndUpdate(
    { phone },
    { $setOnInsert: { phone } },
    { upsert: true, new: true }
  );
  if (!user) throw new Error('Could not create or load the user');

  // Attach any shops this number was invited to before it had an account
  await ShopMember.updateMany({ phone, userId: null }, { $set: { userId: user._id } });

  const userId = String(user._id);
  res.json({
    accessToken: signAccessToken(userId),
    refreshToken: await issueRefreshToken(userId),
    user: { id: userId, phone: user.phone, name: user.name ?? null },
  });
});

authRouter.post('/refresh', async (req, res) => {
  const body = refreshSchema.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: 'refreshToken is required' });
    return;
  }

  const stored = await RefreshToken.findOne({
    tokenHash: sha256(body.data.refreshToken),
    expiresAt: { $gt: new Date() },
  });
  if (!stored) {
    res.status(401).json({ error: 'Invalid refresh token' });
    return;
  }

  // Rotate: the old token stays valid for a couple of minutes, so if the response
  // is lost on a bad connection the person isn't signed out.
  const graceEnd = new Date(Date.now() + REFRESH_GRACE_MS);
  if (stored.expiresAt > graceEnd) {
    stored.expiresAt = graceEnd;
    await stored.save();
  }

  const userId = String(stored.userId);
  res.json({
    accessToken: signAccessToken(userId),
    refreshToken: await issueRefreshToken(userId),
  });
});

authRouter.post('/logout', async (req, res) => {
  const body = refreshSchema.safeParse(req.body);
  if (body.success) {
    await RefreshToken.deleteOne({ tokenHash: sha256(body.data.refreshToken) });
  }
  res.json({ ok: true });
});