// Email verification (step 3.1). Only email+password accounts need it: Google accounts come
// with a verified email and phone accounts have none. Booking is blocked until verified
// (here in the UI, and by firestore.rules / the booking API on the server).
import { sendEmailVerification } from 'firebase/auth';
import { auth } from '../config/firebase';

const usesPassword = (user) => Boolean(user?.providerData?.some((p) => p.providerId === 'password'));

/** True when the signed-in user must verify their email before booking. */
export const needsEmailVerification = (user = auth.currentUser) => usesPassword(user) && !user.emailVerified;

/** Send the verification email again. */
export const resendVerificationEmail = async () => {
  if (!auth.currentUser) throw new Error('Not signed in');
  await sendEmailVerification(auth.currentUser);
};

/**
 * Re-check after the user clicked the link: reloads the account and refreshes the ID token so
 * the server and rules see email_verified. Returns true when verified.
 */
export const refreshEmailVerification = async () => {
  const user = auth.currentUser;
  if (!user) return false;
  await user.reload();
  if (auth.currentUser.emailVerified) await auth.currentUser.getIdToken(true);
  return auth.currentUser.emailVerified;
};
