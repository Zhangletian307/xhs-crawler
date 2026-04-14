const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const COOKIE_PATH = process.env.COOKIE_PATH || '/tmp/xhs-state.json';
const OUTPUT_DIR = process.env.OUTPUT_DIR || './';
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

  console.log('Opening xiaohongshu feed...');
  await page.goto('https://www.xiaohongshu.com', { waitUntil: 'networkidle' });
  await sleep(4000);

  // Scroll to load content
  console.log('Scrolling feed...');
  for (let i = 0; i < 6; i++) {
    await page.evaluate(() => window.scrollBy(0, 900 + Math.random() * 300));
    await sleep(2000 + Math.random() * 1500);
  }
  await sleep(3000);

  // Extract posts
  const rawNotes = await page.evaluate(() => {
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

  console.log(`Found ${rawNotes.length} posts`);

  // Deduplicate by note id
  const noteMap = new Map();
  for (const note of rawNotes) {
    const match = note.href.match(/\/explore\/([a-f0-9]+)/);
    const id = match ? match[1] : note.href;
    if (!noteMap.has(id)) {
      noteMap.set(id, { ...note, urls: [note.href] });
    } else {
      noteMap.get(id).urls.push(note.href);
    }
  }
  const feedNotes = Array.from(noteMap.values()).map(n => ({
    href: n.urls.find(u => u.includes('xsec_token')) || n.urls[0],
    title: n.title,
    author: n.author,
    likes: n.likes
  }));

  // Filter relevant
  const keywords = ['AI', 'AIGC', '导演', '影视', '电影', '美学', '智能体', 'Agent', '创客', '剪辑', '达芬奇', '摄影', '设计', 'Vibe', '短片', '预告片', '视频', '渲染', '调色', '后期', '剧本', '创意', '视觉', '制片'];
  const relevantNotes = feedNotes.filter(note => {
    const text = `${note.title} ${note.author}`.toLowerCase();
    return keywords.some(kw => text.includes(kw.toLowerCase()));
  });

  console.log(`Filtered ${relevantNotes.length} relevant posts`);

  const ts = Date.now();
  fs.writeFileSync(
    path.join(OUTPUT_DIR, `xhs_feed_${ts}.json`),
    JSON.stringify({ timestamp: new Date().toISOString(), all: feedNotes, relevant: relevantNotes }, null, 2)
  );

  // Visit top relevant notes
  const toVisit = relevantNotes.slice(0, 8);
  for (let idx = 0; idx < toVisit.length; idx++) {
    const note = toVisit[idx];
    const likeNum = parseLikes(note.likes);
    if (likeNum < 1000) {
      console.log(`Skipping low-like post: ${note.title.slice(0, 40)} (${note.likes})`);
      continue;
    }

    console.log(`\n[${idx + 1}/${toVisit.length}] Clicking: ${note.title.slice(0, 40)}...`);
    try {
      const locator = page.locator('text=' + note.title).first();
      if (await locator.count() > 0) {
        await locator.click();
        console.log('  Clicked from feed');
      } else {
        await page.goto(note.href, { waitUntil: 'networkidle' });
        console.log('  Navigated via goto');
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

      const safeTitle = (detail.title || note.title).replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, '_').slice(0, 25);
      await page.screenshot({ path: path.join(OUTPUT_DIR, `xhs_feed_detail_${ts}_${idx + 1}_${safeTitle}.png`), fullPage: false });
      fs.writeFileSync(
        path.join(OUTPUT_DIR, `xhs_feed_detail_${ts}_${idx + 1}_${safeTitle}.json`),
        JSON.stringify({ source: note, detail }, null, 2)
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

  console.log('\nFeed crawl complete!');
  await browser.close();
})();
