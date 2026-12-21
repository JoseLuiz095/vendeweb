module.exports = {
  ci: {
    collect: {
      url: ['http://127.0.0.1:4185/admin/login', 'http://127.0.0.1:4185/cadastro?plan=DEMO'],
      numberOfRuns: 3,
      chromePath: process.env.QA_CHROME_PATH,
      settings: {
        onlyCategories: ['performance'],
        chromeFlags: '--no-sandbox --disable-dev-shm-usage',
        blockedUrlPatterns: ['*challenges.cloudflare.com*', '*localqa.supabase.co*'],
      },
    },
    assert: {
      assertions: {
        'cumulative-layout-shift': ['error', { maxNumericValue: 0.1, aggregationMethod: 'median' }],
        'total-byte-weight': ['error', { maxNumericValue: 2_000_000, aggregationMethod: 'median' }],
        'largest-contentful-paint': ['warn', { maxNumericValue: 2500, aggregationMethod: 'median' }],
      },
    },
    upload: { target: 'filesystem', outputDir: 'qa/test-results/lighthouse' },
  },
};
