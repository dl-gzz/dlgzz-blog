import { readFileSync } from 'node:fs';

export function resolveDatabaseSsl(connectionString: string) {
  const explicit = (process.env.DATABASE_SSL || '').trim().toLowerCase();
  const mode = explicit || new URL(connectionString).searchParams.get('sslmode');
  const caPath = process.env.DATABASE_SSL_CA_PATH?.trim();
  if (caPath) {
    return { ca: readFileSync(caPath, 'utf8'), rejectUnauthorized: true };
  }
  if (mode === 'verify-full') return 'verify-full' as const;
  if (mode === 'false' || mode === 'disable' || mode === 'off') return false;
  if (mode === 'true' || mode === 'require' || mode === 'on') return 'require' as const;
  // Preserve an existing pooler's connection policy until its chain can be
  // checked from the deployment host. Production operators should use verify-full.
  if (
    connectionString.includes('supabase.com') ||
    connectionString.includes('neon.tech') ||
    connectionString.includes('pooler.') ||
    process.env.NODE_ENV === 'production'
  ) return 'require' as const;
  return false;
}
