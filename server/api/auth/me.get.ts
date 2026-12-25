import { getAuthenticatedUser } from '../../utils/auth';

export default defineEventHandler(async (event) => {
  const user = await getAuthenticatedUser(event);
  if (!user) return null;

  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    role: user.role,
    agency: user.agency,
  };
});
