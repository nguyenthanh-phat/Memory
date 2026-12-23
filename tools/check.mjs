// End-to-end check against a running server on port 5231.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const lengths = [1.48, 2.52, 3.4, ...Array(12).fill(.98), 3, 2.8], total = lengths.reduce((a, b) => a + b)
const progressOf = stop => lengths.slice(0, stop).reduce((a, b) => a + b, 0) / total
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] })
try {
  for (const [width, height, phone] of [[1440, 810], [390, 844], [844, 390], [820, 1180], [360, 740, true], [412, 915, true]]) {
    const page = await browser.newPage({ viewport: { width, height }, ...phone && { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } }), errors = []
    page.setDefaultTimeout(15000)
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
    page.on('response', response => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`) })
    await page.goto('http://127.0.0.1:5231/')
    await page.locator('#load.done').waitFor({ state: 'attached' })
    const current = () => page.evaluate(() => [...document.querySelectorAll('nav button')].findIndex(dot => dot.classList.contains('current')))
    const jump = async stop => {
      await page.evaluate(p => scrollTo(0, p * (document.body.scrollHeight - innerHeight)), progressOf(stop))
      await page.waitForFunction(i => document.querySelectorAll('nav button')[i].classList.contains('current'), stop)
      await page.waitForTimeout(800)
    }

    // Every memory opens at full size by tapping the picture in the scene.
    for (let stop = 3; stop <= 15; stop++) {
      await jump(stop)
      const portrait = width / height < .8
      await page.mouse.click(width * (portrait ? stop === 6 ? .73 : .27 : .88), height * (portrait ? .45 : .42))
      await page.locator('dialog[open]').waitFor().catch(async error => { await page.screenshot({ path: 'check-failure.png' }); throw new Error(`no lightbox at stop ${stop}, ${width}x${height}`, { cause: error }) })
      if (stop === 6) await page.waitForFunction(() => document.querySelector('dialog video')?.currentTime > .05)
      else await page.waitForFunction(() => document.querySelector('dialog img')?.naturalWidth > 700)
      await page.keyboard.press('Escape'); await page.locator('dialog').waitFor({ state: 'hidden' })
    }

    // Swarm, lightbox paging and zoom.
    await jump(16); await page.waitForTimeout(1200)
    for (let i = 0; i < 60 && !await page.locator('dialog[open]').count(); i++)
      await page.mouse.click(width * (.15 + .7 * (i * .618 % 1)), height * (.2 + .6 * (i * .414 % 1)))
    await page.locator('dialog[open]').waitFor()
    await page.locator('#following').click(); await page.locator('#previous').click()
    if (await page.locator('dialog img').count()) {
      await page.waitForFunction(() => document.querySelector('dialog img').naturalWidth > 700)
      await page.locator('dialog img').click(); await page.locator('#media.zoomed').waitFor()
    }
    await page.locator('#dismiss').click()

    // All 33 photos and the video are part of the walk.
    const shown = new Set()
    await jump(3); await page.keyboard.press('Enter'); await page.locator('dialog[open]').waitFor()
    for (let i = 0; i < 34; i++) {
      shown.add(await page.evaluate(() => { const item = document.querySelector('#media > *'); return new URL(item.src).pathname }))
      await page.keyboard.press('ArrowRight')
    }
    assert.equal(shown.size, 34); await page.keyboard.press('Escape')

    // The title is the only text, and it leaves with the first scroll.
    await jump(0); await page.waitForTimeout(700)
    assert.equal((await page.evaluate(() => document.body.innerText)).trim().replace(/\s+/g, ' '), 'Kỷ niệm ở Nhà thờ Đức Bà')
    const box = await page.locator('#title').boundingBox(), footer = await page.locator('nav').boundingBox()
    assert.ok(box.x >= 0 && box.x + box.width <= width + 1 && box.y >= 0 && box.y + box.height <= footer.y + 8, 'title overflows')
    await jump(4); assert.equal(await page.locator('#title').isVisible(), false)

    // Film mode starts with music, moves on by itself and yields to the viewer.
    await jump(0); await page.locator('#film').click()
    await page.waitForTimeout(6500)
    assert.ok(await current() >= 1, 'film mode did not advance')
    assert.equal(await page.locator('#sound').getAttribute('aria-pressed'), 'true')
    await page.mouse.wheel(0, 120); await page.waitForTimeout(200)
    assert.equal(await page.locator('#film').getAttribute('aria-pressed'), 'false')
    await page.locator('#sound').click(); assert.equal(await page.locator('#sound').getAttribute('aria-pressed'), 'false')
    await page.locator('#motion').click(); await page.locator('#next').click(); await page.waitForTimeout(400)

    if (phone) {
      // The address bar slides away: the canvas must not be rebuilt.
      const size = () => page.evaluate(() => { const c = document.querySelector('#stage'); return `${c.width}x${c.height}` })
      const steady = await size()
      await page.setViewportSize({ width, height: height + 56 }); await page.waitForTimeout(300); assert.equal(await size(), steady)
      await page.setViewportSize({ width, height }); await page.waitForTimeout(300); assert.equal(await size(), steady)
      await jump(18 - 1); await page.waitForTimeout(500)
    }

    // Frame pacing while travelling through the city.
    await page.locator('#motion').click(); await jump(3)
    const pace = await page.evaluate(async () => {
      const start = scrollY, frames = []; let last = performance.now()
      for (let i = 0; i < 240; i++) {
        await new Promise(requestAnimationFrame)
        const now = performance.now(); frames.push(now - last); last = now; scrollTo(0, start + i * 18)
      }
      frames.sort((a, b) => a - b); return { median: frames[120], p95: frames[228] }
    })
    assert.deepEqual(errors, [])
    if (phone) {
      // Out of graphics memory: the page restarts once, at the lightest level.
      await Promise.all([page.waitForEvent('load'), page.evaluate(() => { document.querySelector('#stage').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext() })])
      await page.locator('#load.done').waitFor({ state: 'attached' })
      assert.equal(await page.evaluate(() => document.documentElement.dataset.detail), '3')
    }
    console.log(`PASS ${width}x${height}${phone ? ' phone' : ''}  frame ${pace.median.toFixed(1)} ms median, ${pace.p95.toFixed(1)} ms p95`)
    await page.close()
  }
} finally { await browser.close() }
