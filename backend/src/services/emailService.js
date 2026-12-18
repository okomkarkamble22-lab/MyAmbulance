import environment from '../config/environment.js';

export const sendPasswordResetEmail = async ({ email, token }) => {
  const resetUrl = `${environment.clientUrl}/reset-password?token=${encodeURIComponent(token)}`;
  if (!environment.emailServiceUrl) {
    return false;
  }

  const response = await fetch(environment.emailServiceUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(environment.emailServiceToken ? { Authorization: `Bearer ${environment.emailServiceToken}` } : {})
    },
    body: JSON.stringify({
      from: environment.emailFrom,
      to: email,
      subject: 'Reset your MyAmbulance password',
      text: `Use this link to reset your password: ${resetUrl}`
    })
  });
  if (!response.ok) throw new Error('Password reset email delivery failed');
  return true;
};

export const sendVerificationEmail = async ({ email, token }) => {
  const configured = Boolean(environment.emailServiceUrl && environment.emailVerificationUrl && environment.emailServiceToken && environment.emailFrom);
  console.info(`Verification email attempted; configuration complete: ${configured}`);
  if (!configured) throw new Error('Verification email configuration is incomplete');
  const separator = environment.emailVerificationUrl.includes('?') ? '&' : '?';
  const verificationUrl = `${environment.emailVerificationUrl}${separator}token=${encodeURIComponent(token)}`;
  const expirationHours = Math.max(1, Math.ceil(environment.emailVerificationExpiresMs / (60 * 60 * 1000)));
  const response = await fetch(environment.emailServiceUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${environment.emailServiceToken}`
    },
    body: JSON.stringify({
      from: environment.emailFrom,
      to: email,
      subject: 'Verify your MyAmbulance email',
      text: `Welcome to MyAmbulance. Verify your email by opening this link: ${verificationUrl}\n\nThis link expires in ${expirationHours} hours. If you did not create an account, you can ignore this email.`
    })
  });
  if (!response.ok) {
    let detail = 'provider returned an error';
    try {
      const payload = await response.json();
      const message = payload?.message || payload?.error?.message;
      if (typeof message === 'string') detail = message.replace(/\s+/g, ' ').slice(0, 240);
    } catch { /* Keep the status as the diagnostic when the provider body is not JSON. */ }
    console.error(`Verification email provider response: ${response.status}; ${detail}`);
    throw new Error(`Verification email delivery failed (HTTP ${response.status})`);
  }
  console.info(`Verification email provider response: ${response.status}`);
  return true;
};

export default { sendPasswordResetEmail, sendVerificationEmail };
