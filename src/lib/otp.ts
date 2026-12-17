import crypto from 'node:crypto';
import { config } from '../config';
import { OtpCode } from '../models';

const OTP_TTL_MS = 5 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;
const DEV_CODE = '123456';

function hashCode(phone: string, code: string): string {
  return crypto.createHmac('sha256', config.jwtSecret).update(`${phone}:${code}`).digest('hex');
}

function generateCode(): string {
  /* if (config.otpMode === 'dev') return DEV_CODE;
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, '0'); */
}

async function deliver(phone: string, code: string): Promise<void> {
  /* if (config.otpMode === 'dev') {
    console.log(`[dev OTP] ${phone}: ${code}`);
    return;
  }
  // The SMS / WhatsApp provider plugs in here later.
  throw new Error('No OTP provider configured'); */
}

export async function requestOtp(
  phone: string
): Promise<{ ok: true } | { ok: false; retryAfterSeconds: number }> {
  const existing = await OtpCode.findOne({ phone }).lean();
  if (existing) {
    const wait = existing.sentAt.getTime() + RESEND_COOLDOWN_MS - Date.now();
    if (wait > 0) return { ok: false, retryAfterSeconds: Math.ceil(wait / 1000) };
  }

  const code = generateCode();
  await OtpCode.updateOne(
    { phone },
    {
      $set: {
        codeHash: hashCode(phone, code),
        attempts: 0,
        sentAt: new Date(),
        expiresAt: new Date(Date.now() + OTP_TTL_MS),
      },
    },
    { upsert: true }
  );

  try {
    await deliver(phone, code);
  } catch (err) {
    await OtpCode.deleteOne({ phone }); // don't leave a code the person never received
    throw err;
  }
  return { ok: true };
}

export async function verifyOtp(phone: string, code: string): Promise<'ok' | 'invalid' | 'expired'> {
  // Atomically count this attempt. No record, an expired one, or too many attempts all return null.
  const record = await OtpCode.findOneAndUpdate(
    { phone, attempts: { $lt: MAX_ATTEMPTS }, expiresAt: { $gt: new Date() } },
    { $inc: { attempts: 1 } },
    { new: true }
  );
  if (!record) return 'expired';

  const expected = Buffer.from(record.codeHash, 'hex');
  const actual = Buffer.from(hashCode(phone, code), 'hex');
  if (!crypto.timingSafeEqual(expected, actual)) return 'invalid';

  await record.deleteOne(); // a code works once
  return 'ok';
}