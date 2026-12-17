import { validateEnvironment } from '../config/environment.js';

const validConfig = {
  nodeEnv: 'test',
  port: 5000,
  mongoUri: 'mongodb://localhost/myambulance_test',
  jwtSecret: 'a'.repeat(48),
  clientUrl: 'http://localhost:5173',
  emailServiceUrl: '',
  emailFrom: '',
  emailVerificationUrl: ''
};

describe('startup environment validation', () => {
  test('accepts a strong test configuration without an email provider', () => {
    expect(validateEnvironment(validConfig)).toBe(validConfig);
  });

  test.each([
    [{ ...validConfig, mongoUri: '' }, 'MONGODB_URI'],
    [{ ...validConfig, jwtSecret: 'short' }, 'JWT_SECRET'],
    [{ ...validConfig, jwtSecret: 'development-secret' }, 'JWT_SECRET'],
    [{ ...validConfig, port: 70000 }, 'PORT'],
    [{ ...validConfig, clientUrl: 'invalid' }, 'CLIENT_URL'],
    [{ ...validConfig, emailServiceUrl: 'https://mailer.example/send' }, 'EMAIL_FROM'],
    [{ ...validConfig, jwtSecret: 'development-secret-string-that-is-long-enough' }, 'JWT_SECRET'],
    [{ ...validConfig, nodeEnv: 'production' }, 'EMAIL_SERVICE_URL']
  ])('rejects invalid startup configuration', (config, expectedSetting) => {
    expect(() => validateEnvironment(config)).toThrow(expectedSetting);
  });
});
