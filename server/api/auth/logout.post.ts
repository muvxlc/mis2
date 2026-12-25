import { isSecureCookie } from '../../utils/auth';

export default defineEventHandler(async (event) => {
  deleteCookie(event, 'token', {
    httpOnly: true,
    secure: isSecureCookie(),
    sameSite: 'lax',
    path: '/',
  });
  return { success: true };
});
