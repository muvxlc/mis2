export default defineNuxtRouteMiddleware(async (to) => {
  const { user, fetchUser } = useUser();

  if (import.meta.server && !user.value) {
    await fetchUser();
  }

  if (!user.value && to.path !== '/login') {
    return navigateTo('/login');
  }

  if (user.value && to.path === '/login') {
    return navigateTo('/');
  }

  if (to.path.startsWith('/admin') && !['superadmin', 'admin'].includes(user.value?.role)) {
    return navigateTo('/');
  }
});
