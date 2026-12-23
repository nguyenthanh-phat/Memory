// Mouse-wheel smoothness: real wheel notches, frame times over the whole page.
// node tools/wheel.mjs [url] [low]   ("low" asks Chrome for the integrated GPU)
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5231/', low = process.argv[3] === 'low'
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', low ? '--force_low_power_gpu' : '--force_high_performance_gpu'] })
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1.25 })
  await page.goto(url)
  await page.waitForFunction(() => { const load = document.querySelector('#load'); return load.classList.contains('done') || load.style.opacity === '0' }, null, { timeout: 90000 })
  await page.waitForTimeout(1500)
  console.log(await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2'), info = gl.getExtension('WEBGL_debug_renderer_info')
    return gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)
  }))
  await page.evaluate(() => {
    window.frames = []; let last = performance.now()
    const tick = now => { window.frames.push([now - last, scrollY / (document.body.scrollHeight - innerHeight)]); last = now; requestAnimationFrame(tick) }
    requestAnimationFrame(tick)
  })
  await page.mouse.move(800, 450)
  for (let i = 0; i < 400; i++) {
    await page.mouse.wheel(0, 100); await page.waitForTimeout(70)
    if (await page.evaluate(() => scrollY > document.body.scrollHeight - innerHeight - 5)) break
  }
  const frames = await page.evaluate(() => window.frames)
  const sorted = frames.map(f => f[0]).sort((a, b) => a - b), at = q => sorted[Math.floor(sorted.length * q)].toFixed(1)
  console.log(`frames ${frames.length}  median ${at(.5)}  p95 ${at(.95)}  p99 ${at(.99)}  worst ${sorted.at(-1).toFixed(0)} ms  over 34 ms: ${sorted.filter(t => t > 34).length}`)
  console.log('detail', await page.evaluate(() => document.documentElement.dataset.detail)); console.log('hitches at', frames.filter(f => f[0] > 34).slice(0, 25).map(f => `${(f[1] * 100).toFixed(0)}%:${f[0].toFixed(0)}`).join(' '))
} finally { await browser.close() }
