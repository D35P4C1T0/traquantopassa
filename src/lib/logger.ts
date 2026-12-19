function logger(level: 'info' | 'warn' | 'error') {
	return (message: string, ...args: unknown[]) =>
		console[level](`${new Date().toISOString()} [${level.toUpperCase()}] ${message}`, ...args);
}
export const info = logger('info');
export const warn = logger('warn');
export const error = logger('error');
