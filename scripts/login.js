const { chromium } = require('playwright');
const fs = require('fs');

const COOKIE_PATH = process.env.COOKIE_PATH || '/tmp/xhs-state.json';
const EXECUTABLE_PATH = process.env.EXECUTABLE_PATH || '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge';

(async () => {
  console.log('Launching visible browser for login...');
  const browser = await chromium.launch({
    executablePath: EXECUTABLE_PATH,
    headless: false,
    slowMo: 50
  });

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 }
  });

  const page = await context.newPage();
  await page.goto('https://www.xiaohongshu.com', { waitUntil: 'networkidle' });

  console.log('\n========================================');
  console.log('请在小红书网页上扫码登录');
  console.log('登录成功后，请关闭浏览器窗口');
  console.log('或按 Ctrl+C 结束脚本');
  console.log('========================================\n');

  // Wait for manual login
  await page.waitForTimeout(30000);

  // Save state
  await context.storageState({ path: COOKIE_PATH });
  console.log(`Cookie saved to ${COOKIE_PATH}`);

  await browser.close();
})();
