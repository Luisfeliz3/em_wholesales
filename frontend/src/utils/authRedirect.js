export default function authRedirect(search) {
  const target = new URLSearchParams(search).get('redirect');
  if (!target) return '/';

  try {
    const origin = window.location.origin;
    const destination = new URL(target, `${origin}/`);
    return destination.origin === origin && !destination.pathname.startsWith('//')
      ? `${destination.pathname}${destination.search}${destination.hash}`
      : '/';
  } catch {
    return '/';
  }
}
