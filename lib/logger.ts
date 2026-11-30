type LogLevel = 'info' | 'warn' | 'error'

function emit(level: LogLevel, scope: string, message: string, data?: Record<string, unknown>) {
  const line = `[${new Date().toISOString()}] [${level.toUpperCase()}] [${scope}] ${message}`
  if (level === 'error') data ? console.error(line, data) : console.error(line)
  else if (level === 'warn') data ? console.warn(line, data) : console.warn(line)
  else data ? console.log(line, data) : console.log(line)
}

export const logger = {
  info: (scope: string, message: string, data?: Record<string, unknown>) => emit('info', scope, message, data),
  warn: (scope: string, message: string, data?: Record<string, unknown>) => emit('warn', scope, message, data),
  error: (scope: string, message: string, data?: Record<string, unknown>) => emit('error', scope, message, data),
}
