import { randomBytes } from 'node:crypto';
import { getThaIDAuthUrl } from '../../../utils/thaid';
import { isSecureCookie } from '../../../utils/auth';

export default defineEventHandler(async (event) => {
  const state = randomBytes(32).toString('hex');

  setCookie(event, 'thaid_oauth_state', state, {
    httpOnly: true,
    secure: isSecureCookie(),
    sameSite: 'lax',
    maxAge: 600,
    path: '/api/auth/thaid',
  });

  const url = getThaIDAuthUrl(state);
  return sendRedirect(event, url);
});
