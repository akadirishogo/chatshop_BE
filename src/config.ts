import 'dotenv/config';

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set in .env`);
  return value;
}

export const config = {
  mongoUri: required('MONGODB_URI'),
  port: Number(process.env.PORT) || 4000,
  jwtSecret: required('JWT_SECRET'),
  otpMode: process.env.OTP_MODE ?? 'dev',
  isProduction: process.env.NODE_ENV === 'production',
};

if (config.isProduction && config.otpMode === 'dev') {
  throw new Error('OTP_MODE=dev is not allowed when NODE_ENV=production');
}