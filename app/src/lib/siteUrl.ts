// AWS Deployment - Site URL configuration
// Dynamically resolves to current origin (ALB / EC2 / localhost) or custom AWS domain
const DEFAULT_SITE_URL = typeof window !== 'undefined' && window.location?.origin
  ? window.location.origin
  : 'http://localhost:8080';

function normalizeSiteUrl(value?: string) {
  if (!value) return DEFAULT_SITE_URL;

  try {
    const normalized = new URL(value).origin;
    return normalized.replace(/\/$/, '');
  } catch {
    return DEFAULT_SITE_URL;
  }
}

export const siteUrl = normalizeSiteUrl(import.meta.env.VITE_SITE_URL);

export function absoluteSiteUrl(path = '/') {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${siteUrl}${normalizedPath}`;
}
