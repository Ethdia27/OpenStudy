import { z } from 'zod';

const configSchema = z.object({
  databaseUrl: z.string().min(1, 'is required'),
  host: z.string().default('127.0.0.1'),
  port: z.coerce.number().int().min(0).max(65535).default(3000),
  logLevel: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  rateLimitMax: z.coerce.number().int().positive().default(300),
  corsOrigins: z
    .string()
    .default('')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),
  trustedProxies: z.coerce.number().int().min(0).default(0),
});
export type Config = z.output<typeof configSchema>;

const VARIABLES: Record<keyof Config, string> = {
  databaseUrl: 'DATABASE_URL',
  host: 'HOST',
  port: 'PORT',
  logLevel: 'LOG_LEVEL',
  rateLimitMax: 'RATE_LIMIT_MAX',
  corsOrigins: 'CORS_ORIGINS',
  trustedProxies: 'TRUSTED_PROXIES',
};

/** Reads settings from the environment. Errors name variables but never show values. */
export function loadConfig(environment: NodeJS.ProcessEnv): Config {
  const values = Object.fromEntries(
    Object.entries(VARIABLES).map(([key, name]) => [key, environment[name] || undefined]),
  );
  const result = configSchema.safeParse(values);
  if (!result.success) {
    const problems = result.error.issues.map(
      (issue) => `${VARIABLES[issue.path[0] as keyof Config]} ${issue.message}`,
    );
    throw new Error(`Invalid configuration. ${problems.join('; ')}`);
  }
  return result.data;
}
