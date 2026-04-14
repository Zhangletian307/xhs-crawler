const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const COOKIE_PATH = process.env.COOKIE_PATH || '/tmp/xhs-state.json';
const OUTPUT_DIR = process.env.OUTPUT_DIR || './';
const KEYWORD = process.env.KEYWORD || 'tapnow';
const EXECUTABLE_PATH = process.env.EXECUTABLE_PATH || '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge';

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function parseLikes(text) {
  if (!text) return 0;
  text = text.trim().replace(/,/g, '');
  if (text.includes('万') || text.includes('w') || text.includes('W')) {
    const num = parseFloat(text.replace(/[万wW]/g, ''));
    return isNaN(num) ? 0 : num * 10000;
  }
  const num = parseFloat(text);
  return isNaN(num) ? 0 : num;
}

(async () => {
  if (!fs.existsSync(COOKIE_PATH)) {
    console.error(`Cookie not found at ${COOKIE_PATH}. Run login.js first.`);
    process.exit(1);
  }

  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const browser = await chromium.launch({
    executablePath: EXECUTABLE_PATH,
    headless: true,
    slowMo: 50
  });

  const context = await browser.newContext({
    storageState: COOKIE_PATH,
    viewport: { width: 1440, height: 900 }
  });
  const page = await context.newPage();

  console.log(`Searching for keyword: ${KEYWORD}`);
  await page.goto(`https://www.xiaohongshu.com/search_result?keyword=${encodeURIComponent(KEYWORD)}`, { waitUntil: 'networkidle' });
  await sleep(4000);

  const ts = Date.now();
  await page.screenshot({ path: path.join(OUTPUT_DIR, `xhs_search_${KEYWORD}_${ts}.png`), fullPage: false });
  console.log('Search screenshot saved');

  // Extract posts
  const rawPosts = await page.evaluate(() => {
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

  console.log(`Found ${rawPosts.length} posts`);

  // Deduplicate
  const postMap = new Map();
  for (const post of rawPosts) {
    const match = post.href.match(/\/explore\/([a-f0-9]+)/);
    const id = match ? match[1] : post.href;
    if (!postMap.has(id)) {
      postMap.set(id, { ...post, urls: [post.href] });
    } else {
      postMap.get(id).urls.push(post.href);
    }
  }
  const allPosts = Array.from(postMap.values()).map(p => ({
    href: p.urls.find(u => u.includes('xsec_token')) || p.urls[0],
    title: p.title,
    author: p.author,
    likes: p.likes
  }));

  // Filter relevant
  const keywords = [KEYWORD.toLowerCase(), 'agent', '分镜', '视频', '导演', '电影', '案例', '剪辑', 'aigc'];
  const relevantPosts = allPosts.filter(p => {
    const text = `${p.title} ${p.author}`.toLowerCase();
    const likeNum = parseLikes(p.likes);
    const isOfficial = text.includes(KEYWORD.toLowerCase());
    const hasKeyword = keywords.some(k => text.includes(k));
    return (isOfficial && likeNum >= 80) || (hasKeyword && likeNum >= 500);
  });

  console.log(`Filtered ${relevantPosts.length} relevant posts`);

  fs.writeFileSync(
    path.join(OUTPUT_DIR, `xhs_search_${KEYWORD}_${ts}.json`),
    JSON.stringify({ timestamp: new Date().toISOString(), keyword: KEYWORD, all: allPosts, relevant: relevantPosts }, null, 2)
  );

  // Visit top relevant posts
  const targets = relevantPosts.slice(0, 6);
  for (let idx = 0; idx < targets.length; idx++) {
    const post = targets[idx];
    console.log(`\n[${idx + 1}/${targets.length}] Clicking: ${post.title.slice(0, 40)}...`);

    try {
      const locator = page.locator('text=' + post.title).first();
      const count = await locator.count();
      if (count > 0) {
        await locator.click();
        console.log('  -> Clicked');
      } else {
        await page.goto(post.href, { waitUntil: 'networkidle' });
        console.log('  -> Navigated via goto');
      }
      await sleep(5000);

      const pageText = await page.evaluate(() => document.body.innerText.slice(0, 200));
      if (pageText.includes('当前笔记暂时无法浏览')) {
        console.log('  ⚠️ Blocked');
        await page.keyboard.press('Escape');
        await sleep(2000);
        continue;
      }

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

      const safeTitle = (detail.title || post.title).replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, '_').slice(0, 25);
      await page.screenshot({ path: path.join(OUTPUT_DIR, `xhs_search_${KEYWORD}_detail_${ts}_${idx + 1}_${safeTitle}.png`), fullPage: false });
      fs.writeFileSync(
        path.join(OUTPUT_DIR, `xhs_search_${KEYWORD}_detail_${ts}_${idx + 1}_${safeTitle}.json`),
        JSON.stringify({ source: post, detail }, null, 2)
      );
      console.log(`  ✅ Saved: ${detail.title.slice(0, 50)}`);

      await page.keyboard.press('Escape');
      await sleep(2500);
    } catch (err) {
      console.log(`  ❌ Error: ${err.message}`);
      await page.keyboard.press('Escape');
      await sleep(2000);
    }
  }

  console.log('\nSearch crawl complete!');
  await browser.close();
})();
