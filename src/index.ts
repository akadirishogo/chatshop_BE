import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import mongoose from 'mongoose';
import { config } from './config';
import { authRouter } from './routes/auth';
import { conversationsRouter } from './routes/conversations';
import { followsRouter } from './routes/follows';
import { meRouter } from './routes/me';
import { shopsRouter } from './routes/shops';

const app = express();
app.use(cors());
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ ok: true });
});

// Per-IP limit on everything under /auth (the per-phone limits live in lib/otp.ts)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: config.isProduction ? 30 : 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
});

app.use('/auth', authLimiter, authRouter);
app.use('/shops', shopsRouter);
app.use('/follows', followsRouter);
app.use('/conversations', conversationsRouter);
app.use('/me', meRouter);

// Last resort: log the real error, send a generic one
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ error: 'Something went wrong' });
});

async function main() {
  await mongoose.connect(config.mongoUri);
  console.log('MongoDB connected');

  app.listen(config.port, '0.0.0.0', () => {
    console.log(`API listening on http://localhost:${config.port}`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});