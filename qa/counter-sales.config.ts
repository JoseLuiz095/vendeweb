import config from './modules.config';
export default { ...config, testMatch: 'counter-sales.spec.ts',
  use: { ...config.use, baseURL: 'http://127.0.0.1:5198', channel: undefined,
    launchOptions: { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined } },
  webServer: { ...config.webServer, command: 'npm --prefix .. run dev -- --configLoader runner --host 127.0.0.1 --port 5198', url: 'http://127.0.0.1:5198' },
};
