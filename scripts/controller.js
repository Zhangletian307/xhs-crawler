const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const COOKIE_PATH = process.env.COOKIE_PATH || '/tmp/xhs-state.json';
const OUTPUT_DIR = process.env.OUTPUT_DIR || './';
const EXECUTABLE_PATH = process.env.EXECUTABLE_PATH || '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge';
const COMMAND_FILE = process.env.COMMAND_FILE || path.join(process.cwd(), 'xhs_command.json');
const RESULT_FILE = process.env.RESULT_FILE || path.join(process.cwd(), 'xhs_result.json');

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function writeResult(result) {
  fs.writeFileSync(RESULT_FILE, JSON.stringify(result, null, 2));
}

(async () => {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  console.log('Launching visible browser controller...');

  const launchOpts = {
    executablePath: EXECUTABLE_PATH,
    headless: false,
    slowMo: 50
  };

  const browser = await chromium.launch(launchOpts);
  const contextOpts = { viewport: { width: 1440, height: 900 } };
  if (fs.existsSync(COOKIE_PATH)) {
    contextOpts.storageState = COOKIE_PATH;
  }
  const context = await browser.newContext(contextOpts);
  const page = await context.newPage();

  await page.goto('https://www.xiaohongshu.com', { waitUntil: 'networkidle' });
  console.log('Home page loaded. Waiting for commands via', COMMAND_FILE);

  let lastCommand = '';

  while (true) {
    await sleep(1000);

    if (!fs.existsSync(COMMAND_FILE)) continue;
    const content = fs.readFileSync(COMMAND_FILE, 'utf-8').trim();
    if (!content || content === lastCommand) continue;

    let cmd;
    try {
      cmd = JSON.parse(content);
    } catch (e) {
      console.log('Invalid command JSON:', e.message);
      continue;
    }

    lastCommand = content;
    console.log('Received command:', cmd.action);

    const result = { action: cmd.action, timestamp: new Date().toISOString(), success: true, data: null, error: null };

    try {
      switch (cmd.action) {
        case 'scroll': {
          const distance = cmd.distance || 800;
          await page.evaluate(d => window.scrollBy(0, d), distance);
          await sleep(1000);
          result.data = { scrolled: distance };
          break;
        }

        case 'screenshot': {
          const filename = cmd.filename || `xhs_controller_${Date.now()}.png`;
          const filepath = path.join(OUTPUT_DIR, filename);
          await page.screenshot({ path: filepath, fullPage: cmd.fullPage || false });
          result.data = { filename, filepath };
          break;
        }

        case 'extract_posts': {
          const posts = await page.evaluate(() => {
            const results = [];
            const seen = new Set();
            const links = document.querySelectorAll('a[href*="/explore/"]');
            links.forEach(link => {
              const href = link.href;
              if (!href || seen.has(href)) return;
              const card = link.closest('section') || link.closest('div[class*="note"]') || link.closest('div') || link;
              let title = '';
              const titleSelectors = ['.title span', '.title', '[class*="title"]', 'span[class*="desc"]', 'div[class*="desc"]'];
              for (const sel of titleSelectors) {
                const el = card.querySelector(sel);
                if (el && el.innerText.trim()) { title = el.innerText.trim(); break; }
              }
              let likes = '';
              const allSpans = card.querySelectorAll('span');
              for (const span of allSpans) {
                const text = span.innerText.trim();
                if (/^\d+\.?\d*[kKwW万]?$/.test(text) && text.length <= 8) { likes = text; break; }
              }
              let author = '';
              const authorSelectors = ['.author span', '.author', '[class*="author"]', '[class*="nickname"]'];
              for (const sel of authorSelectors) {
                const el = card.querySelector(sel);
                if (el && el.innerText.trim()) { author = el.innerText.trim(); break; }
              }
              if (title || author) {
                seen.add(href);
                results.push({ href, title, author, likes });
              }
            });
            return results;
          });
          result.data = { count: posts.length, posts };
          break;
        }

        case 'click_by_text': {
          if (!cmd.text) {
            result.success = false;
            result.error = 'Missing "text" parameter';
            break;
          }
          const locator = page.locator('text=' + cmd.text).first();
          const count = await locator.count();
          if (count > 0) {
            await locator.click();
            await sleep(3000);
            result.data = { clicked: true, text: cmd.text };
          } else {
            result.success = false;
            result.error = `Text "${cmd.text}" not found`;
          }
          break;
        }

        case 'back': {
          await page.keyboard.press('Escape');
          await sleep(1000);
          result.data = { back: true };
          break;
        }

        case 'extract_detail': {
          const detail = await page.evaluate(() => {
            const getText = (sels) => {
              for (const s of sels) {
                const el = document.querySelector(s);
                if (el && el.innerText.trim()) return el.innerText.trim();
              }
              return '';
            };
            return {
              title: getText(['#detail-title', '.title', 'h1', '[class*="title"]']),
              content: getText(['#detail-desc', '.desc', '.content', '[class*="desc"]']),
              author: getText(['.author-name', '[class*="author"] [class*="name"]', '[class*="nickname"]'])
            };
          });
          result.data = detail;
          break;
        }

        case 'goto': {
          if (!cmd.url) {
            result.success = false;
            result.error = 'Missing "url" parameter';
            break;
          }
          await page.goto(cmd.url, { waitUntil: 'networkidle' });
          await sleep(2000);
          result.data = { url: cmd.url };
          break;
        }

        case 'evaluate': {
          if (!cmd.script) {
            result.success = false;
            result.error = 'Missing "script" parameter';
            break;
          }
          const evalResult = await page.evaluate(new Function(cmd.script));
          result.data = { result: evalResult };
          break;
        }

        case 'exit': {
          writeResult(result);
          console.log('Exiting controller...');
          await browser.close();
          process.exit(0);
        }

        default:
          result.success = false;
          result.error = `Unknown action: ${cmd.action}`;
      }
    } catch (err) {
      result.success = false;
      result.error = err.message;
    }

    writeResult(result);
    console.log('Result:', result.success ? 'success' : 'failed', result.data ? JSON.stringify(result.data).slice(0, 100) : '');
  }
})();
