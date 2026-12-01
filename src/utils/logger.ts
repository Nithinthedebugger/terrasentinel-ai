/**
 * Structured non-sensitive logger. Suppresses verbose debug logs in production.
 */

type LogLevel = 'info' | 'warn' | 'error';

function isDevEnvironment(): boolean {
  if (typeof process !== 'undefined' && process.env && process.env.NODE_ENV === 'production') {
    return false;
  }
  if (typeof process !== 'undefined' && process.env && process.env.NODE_ENV === 'test') {
    return false;
  }
  return true;
}

export function logEvent(
  level: LogLevel,
  scope: string,
  message: string,
  meta?: Record<string, string | number | boolean | null>
): void {
  if (level === 'info' && !isDevEnvironment()) {
    return;
  }
  const entry = {
    ts: new Date().toISOString(),
    level,
    scope,
    message,
    ...(meta ? { meta } : {}),
  };
  if (level === 'error') {
    console.error(JSON.stringify(entry));
  } else if (level === 'warn') {
    console.warn(JSON.stringify(entry));
  } else {
    console.info(JSON.stringify(entry));
  }
}
