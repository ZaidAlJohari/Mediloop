import { router } from 'expo-router';
import { rememberReturnTo } from './guest-storage';

/** "Create account" from guest preview: remember this screen, then open sign-up on top of it. */
export async function startAccountCreation(currentPath: string) {
  await rememberReturnTo(currentPath);
  router.push('/register');
}
