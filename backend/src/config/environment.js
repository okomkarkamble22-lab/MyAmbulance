// Loads and exposes environment settings for the backend.
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const configDirectory = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(configDirectory, '../../.env') });

const environment = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 5000,
  mongoUri: process.env.MONGODB_URI || '',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  jwtSecret: process.env.JWT_SECRET || '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  cookieName: process.env.AUTH_COOKIE_NAME || 'myambulance_token',
  cookieMaxAgeMs: Number(process.env.AUTH_COOKIE_MAX_AGE_MS) || 7 * 24 * 60 * 60 * 1000,
  passwordResetExpiresMs: Number(process.env.PASSWORD_RESET_EXPIRES_MS) || 10 * 60 * 1000,
  emailVerificationExpiresMs: Number(process.env.EMAIL_VERIFICATION_EXPIRES_MS) || 24 * 60 * 60 * 1000,
  emailVerificationUrl: process.env.EMAIL_VERIFICATION_URL || '',
  emailFrom: process.env.EMAIL_FROM || '',
  emailServiceUrl: process.env.EMAIL_SERVICE_URL || '',
  emailServiceToken: process.env.EMAIL_SERVICE_TOKEN || '',
  locationRateLimitMs: Number(process.env.LOCATION_RATE_LIMIT_MS) || 1000,
  locationStaleAfterMs: Number(process.env.LOCATION_STALE_AFTER_MS) || 60 * 1000,
  dispatchOfferTimeoutMs: Number(process.env.DISPATCH_OFFER_TIMEOUT_MS) || 30 * 1000,
  dispatchSweepIntervalMs: Number(process.env.DISPATCH_SWEEP_INTERVAL_MS) || 5 * 1000
  ,routingApiUrl: process.env.ROUTING_API_URL || 'https://router.project-osrm.org'
};

const isPlaceholderSecret = (value) => /(change[-_ ]?me|changethis|development[-_ ]?secret|dev[-_ ]?secret|placeholder|example|your[-_ ]|^secret$|^password$)/i.test(value.trim());

export const validateEnvironment = (config = environment) => {
  const errors = [];
  if (!config.mongoUri) errors.push('MONGODB_URI is required');
  if (!config.jwtSecret || config.jwtSecret.length < 32 || isPlaceholderSecret(config.jwtSecret)) {
    errors.push('JWT_SECRET must be a non-placeholder secret with at least 32 characters');
  }
  if (!Number.isFinite(config.port) || config.port < 1 || config.port > 65535) errors.push('PORT must be between 1 and 65535');
  if (!config.clientUrl || !/^https?:\/\//i.test(config.clientUrl)) errors.push('CLIENT_URL must be an absolute HTTP(S) URL');
  if (config.nodeEnv === 'production' && /^http:\/\//i.test(config.clientUrl)) errors.push('CLIENT_URL must use HTTPS in production');
  if (config.emailServiceUrl && !/^https?:\/\//i.test(config.emailServiceUrl)) errors.push('EMAIL_SERVICE_URL must be an absolute HTTP(S) URL');
  if (config.emailServiceUrl && (!config.emailFrom || !config.emailVerificationUrl)) {
    errors.push('EMAIL_FROM and EMAIL_VERIFICATION_URL are required when EMAIL_SERVICE_URL is configured');
  }
  if (config.emailServiceUrl && !config.emailServiceToken) errors.push('EMAIL_SERVICE_TOKEN is required when EMAIL_SERVICE_URL is configured');
  if (config.emailServiceUrl && config.emailServiceUrl !== 'https://api.resend.com/emails') errors.push('EMAIL_SERVICE_URL must be https://api.resend.com/emails for Resend delivery');
  if (config.emailVerificationUrl && !/^https?:\/\//i.test(config.emailVerificationUrl)) errors.push('EMAIL_VERIFICATION_URL must be an absolute HTTP(S) URL');
  if (config.nodeEnv === 'production' && (!config.emailServiceUrl || !config.emailFrom || !config.emailVerificationUrl)) {
    errors.push('EMAIL_SERVICE_URL, EMAIL_FROM and EMAIL_VERIFICATION_URL are required in production');
  }
  if (config.nodeEnv === 'production' && /^http:\/\//i.test(config.emailServiceUrl)) errors.push('EMAIL_SERVICE_URL must use HTTPS in production');
  if (config.nodeEnv === 'production' && /^http:\/\//i.test(config.emailVerificationUrl)) errors.push('EMAIL_VERIFICATION_URL must use HTTPS in production');
  if (errors.length) throw new Error(`Invalid application configuration: ${errors.join('; ')}`);
  return config;
};

export default environment;
