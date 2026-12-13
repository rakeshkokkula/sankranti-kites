// Share image: node og.mjs [url] -> ../public/og.jpg (1200x630)
import { chromium } from 'playwright-core'
import path from 'node:path'
const url = process.argv[2] || 'http://localhost:5194/'
const exe = path.join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1248/chrome-win64/chrome.exe')
const browser = await chromium.launch({ executablePath: exe, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('page error:', e.message))
await page.goto(url, { waitUntil: 'networkidle' })
await page.addStyleTag({ content: '#controls,#shake,#hint,#home{display:none!important}' })
await page.waitForTimeout(3000)
// bring the 404 kite part-way home so it's in frame, with a gust for petals
await page.evaluate(() => { window.__kites.state.progress = 0.55; for (let i = 0; i < 6; i++) setTimeout(() => window.__kites.gust(0.9, i % 2 ? 1 : -1), i * 200) })
await page.waitForTimeout(2600)
await page.screenshot({ path: '../public/og.jpg', type: 'jpeg', quality: 88 })
await browser.close()
console.log('saved og.jpg')
