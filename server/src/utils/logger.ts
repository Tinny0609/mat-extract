/**
 * 统一日志工具
 * - 所有服务层应通过此工具输出日志，而非直接使用 console
 * - 可通过 LOG_LEVEL 环境变量控制输出级别: debug | info | warn | error
 */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_ORDER: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

const currentLevel: LogLevel = (process.env.LOG_LEVEL?.toLowerCase() as LogLevel) || 'info';

function shouldLog(level: LogLevel): boolean {
  return LEVEL_ORDER[level] >= LEVEL_ORDER[currentLevel];
}

function formatMessage(level: string, message: string, args: unknown[]): string {
  const timestamp = new Date().toISOString();
  return `[${timestamp}] [${level.toUpperCase()}] ${message}${args.length > 0 ? ' ' + args.map(a => (a instanceof Error ? a.stack || a.message : JSON.stringify(a))).join(' ') : ''}`;
}

export const logger = {
  debug(message: string, ...args: unknown[]) {
    if (shouldLog('debug')) {
      console.log(formatMessage('debug', message, args));
    }
  },

  info(message: string, ...args: unknown[]) {
    if (shouldLog('info')) {
      console.log(formatMessage('info', message, args));
    }
  },

  warn(message: string, ...args: unknown[]) {
    if (shouldLog('warn')) {
      console.warn(formatMessage('warn', message, args));
    }
  },

  error(message: string, ...args: unknown[]) {
    if (shouldLog('error')) {
      console.error(formatMessage('error', message, args));
    }
  },
};

export default logger;
