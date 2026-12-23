// Budget Android check: 360x800 at DPR 2, touch, slowed CPU, weak GPU.
// node tools/phone.mjs [url] [intel|cpu]   ("cpu" draws without any GPU, a worst case)
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5231/', software = process.argv[3] === 'cpu'
const browser = await chromium.launch({ channel: 'chrome', args: software ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--force_low_power_gpu'] })
try {
  const context = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 11; SM-A125F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' })
  const page = await context.newPage(), session = await context.newCDPSession(page)
  if (!software) await session.send('Emulation.setCPUThrottlingRate', { rate: 6 })
  await session.send('Network.enable')
  let bytes = 0; session.on('Network.loadingFinished', event => { bytes += event.encodedDataLength })
  page.on('pageerror', error => console.log('PAGE', error.message)); page.on('console', m => { if (m.type() === 'error') console.log('ERR', m.text().slice(0, 600)) })
  const from = Date.now(); await page.goto(url)
  await page.locator('#load.done').waitFor({ state: 'attached', timeout: 240000 })
  console.log(`ready ${((Date.now() - from) / 1000).toFixed(1)} s, ${(bytes / 1e6).toFixed(1)} MB, detail ${await page.evaluate(() => document.documentElement.dataset.detail)}`)
  await page.waitForTimeout(1500)
  const result = await page.evaluate(async seconds => {
    const range = document.body.scrollHeight - innerHeight, buckets = new Map(), all = []
    const start = performance.now(); let last = start
    while (performance.now() - start < seconds * 1000) {
      await new Promise(requestAnimationFrame)
      const now = performance.now(), progress = (now - start) / seconds / 1000
      all.push(now - last); const key = Math.floor(progress * 10); buckets.set(key, [...buckets.get(key) ?? [], now - last]); last = now
      scrollTo(0, progress * range)
    }
    const median = list => list.sort((a, b) => a - b)[list.length >> 1]
    return { parts: [...buckets.values()].map(list => Math.round(1000 / (list.reduce((a, b) => a + b, 0) / list.length))), frames: all.length, worst: Math.round(Math.max(...all.slice(2))), slow: all.filter(t => t > 50).length, median: median(all) }
  }, software ? 40 : 30)
  console.log(`median ${result.median.toFixed(1)} ms, worst ${result.worst} ms, frames over 50 ms: ${result.slow} of ${result.frames}`)
  console.log('average fps along the journey:', result.parts.join(' '))
  console.log('detail at the end', await page.evaluate(() => document.documentElement.dataset.detail))
} finally { await browser.close() }
