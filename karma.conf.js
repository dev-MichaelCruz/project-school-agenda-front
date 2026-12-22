// Configuração customizada do Karma usada apenas pelo script "test:ci".
// Roda em Chrome headless (sem janela) e gera relatórios junit + coverage.
process.env.CHROME_BIN =
  process.env.CHROME_BIN || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

module.exports = function (config) {
  config.set({
    basePath: '',
    frameworks: ['jasmine'],
    plugins: [
      require('karma-jasmine'),
      require('karma-chrome-launcher'),
      require('karma-junit-reporter'),
      require('karma-coverage'),
    ],
    reporters: ['progress', 'junit', 'coverage'],
    browsers: ['ChromeHeadlessNoSandbox'],
    customLaunchers: {
      ChromeHeadlessNoSandbox: {
        base: 'ChromeHeadless',
        flags: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
      },
    },
    junitReporter: {
      outputDir: 'coverage',
      outputFile: 'junit.xml',
      useBrowserName: false,
    },
    coverageReporter: {
      dir: 'coverage',
      reporters: [{ type: 'html' }, { type: 'lcov' }, { type: 'text-summary' }],
    },
    singleRun: true,
  });
};