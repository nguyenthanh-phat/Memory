// Capture stops as one contact sheet.
// node tools/shoot.mjs <out-dir> <WxH> <columns> <stop,stop,...>
import { chromium } from 'playwright'
import fs from 'node:fs'

const [, , out, size, columns, list] = process.argv
const [width, height] = size.split('x').map(Number)
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
try {
  const page = await browser.newPage({ viewport: { width, height } })
  page.on('pageerror', error => console.log('PAGE', error.message))
  page.on('console', message => { if (['error', 'warning'].includes(message.type())) console.log(message.type(), message.text().slice(0, 1500)) })
  await page.goto('http://127.0.0.1:5231/')
  await page.waitForFunction(() => document.querySelector('#load').matches('.done,.failed'), null, { timeout: 60000 })
  const lengths = [1.48, 2.52, 3.4, ...Array(13).fill(.98), 3, 2.8], total = lengths.reduce((a, b) => a + b)
  const shots = []
  for (const stop of list.split(',').map(Number)) {
    const i = Math.min(Math.floor(stop), lengths.length - 1)
    const progress = (lengths.slice(0, i).reduce((a, b) => a + b, 0) + (stop - i) * lengths[i]) / total
    await page.evaluate(p => scrollTo(0, p * (document.body.scrollHeight - innerHeight)), progress)
    await page.waitForTimeout(1500)
    const file = `${out}/${width}-${stop}.jpg`
    await page.screenshot({ path: file, quality: 86 }); shots.push([stop, file])
  }
  const n = Number(columns), cell = Math.round(1920 / n), tall = Math.round(cell * height / width)
  const sheet = await browser.newPage({ viewport: { width: cell * n, height: tall * Math.ceil(shots.length / n) } })
  await sheet.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${n},1fr)">` + shots.map(([stop, file]) =>
    `<div style="position:relative;height:${tall}px"><img style="width:100%;height:100%" src="data:image/jpeg;base64,${fs.readFileSync(file).toString('base64')}"><b style="position:absolute;top:2px;left:4px;font:16px Arial;color:#ff0">${stop}</b></div>`).join(''))
  await sheet.waitForTimeout(300)
  await sheet.screenshot({ path: `${out}/sheet-${width}.jpg`, quality: 85 })
} finally { await browser.close() }
