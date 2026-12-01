import config from './modules.config';
export default {...config,testMatch:'printing3d-import.spec.ts',use:{...config.use,channel:undefined,launchOptions:process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}:undefined},webServer:{...config.webServer,env:{VITE_TURNSTILE_SITE_KEY:'local-test-sitekey',VITE_EXPERIMENTAL_SLICER:'false'}}};
