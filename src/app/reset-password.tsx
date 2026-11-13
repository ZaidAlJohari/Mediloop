import { ResetPasswordForm } from '@/components/auth/password-reset';

// Opened by /auth/callback after a password-reset link (the link signs this device in briefly).
export default function ResetPasswordScreen() {
  return <ResetPasswordForm />;
}
