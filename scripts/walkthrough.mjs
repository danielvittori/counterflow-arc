// Records the live, wallet-free walkthrough against the local production preview.
import { chromium, expect } from '@playwright/test'
import { mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
const origin = 'http://127.0.0.1:5019'
const dir = '.local/walkthrough'
mkdirSync(dir, { recursive: true })
const scenes = [
  [
    'Swap dollars for euros on Arc.',
    'Compare USDC and EURC quotes, try the swap and check the result onchain.',
  ],
  [
    'Which pool pays more?',
    'Counterflow checks two Uniswap v4 pools at the same block. Watch the winning pool change from 1 to 100 USDC.',
  ],
  [
    'How close is it to FX?',
    'Circle pricing puts the quote in dollars per euro. Compare that rate with the Variational Omni mark.',
  ],
  [
    'Try it before signing.',
    'Simulate the swap on Arc and check the minimum output. You can do this without a wallet.',
  ],
  [
    'Follow a real swap.',
    'One USDC bought 0.934084 EURC. Check the direct call to Counterflow and both token transfers.',
  ],
  [
    'Scan the receipt.',
    'The QR code opens the original transaction in Arc Explorer. Anyone can verify the exchange.',
  ],
]
const font = (name) =>
  '/assets/' + readdirSync('dist/assets').find((f) => f.startsWith(name) && f.endsWith('woff2'))
const html = `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:Display;src:url("${font('manrope-latin-wght')}");font-weight:200 800}
@font-face{font-family:Text;src:url("${font('inter-latin-wght')}");font-weight:100 900}
@font-face{font-family:Mono;src:url("${font('ibm-plex-mono-latin-500')}")}
body{margin:0;color:#ffefdb;font:500 27px Text,sans-serif;background:radial-gradient(ellipse at 75% 100%,#1b3853,transparent 71%),#071627;height:1080px;overflow:hidden}
header,footer{position:absolute;display:flex;align-items:center;gap:15px;left:70px}
header{top:102px;font:800 44px Display;letter-spacing:-.055em}
header img{width:63px}
footer{bottom:111px;width:442px;display:grid;grid-template-columns:repeat(6,1fr);gap:10px;}
footer i{background:#355068;height:5px;border-radius:4px;transition:background .38s}
footer i.on{background:#ff7643}
section{position:absolute;top:50%;transform:translateY(-50%);left:70px;width:462px;}
h1{font:800 74px/1.065 Display;margin:25px 0 34px;letter-spacing:-.06em;text-wrap:balance;}
p{font:450 27px/1.48 Text;color:#bdd2e2;margin:0;text-wrap:pretty;}
small{font:500 20px Mono;letter-spacing:.065em;color:#ff9367;}
main{position:absolute;right:62px;top:100px;border-radius:36px;width:1280px;height:880px;overflow:hidden;box-shadow:0 40px 70px -12px #02091490,0 0 0 2px #b3c9df30;transition:opacity .55s;}
iframe{border:none;display:block;width:100%;height:100%;transition:transform .65s ease;}
#ticket{position:absolute;width:1280px;top:180px;right:62px;opacity:0;transform:translateY(14px);transition:all .55s;border-radius:14px;box-shadow:0 24px 70px #0006;}
body.final main{opacity:0}
body.final #ticket{opacity:1;transform:none;}
</style>
<header><img src="/mark-night.svg">Counterflow</header>
<section><small></small><h1></h1><p></p></section>
<footer>${'<i></i>'.repeat(scenes.length)}</footer>
<main><iframe src="/?network=mainnet&theme=day"></iframe></main><img id="ticket">`
const browser = await chromium.launch()
const size = { width: 1920, height: 1080 }
const ctx = await browser.newContext({ viewport: size, recordVideo: { dir, size } })
const page = await ctx.newPage()
const movie = page.video()
const pause = (n) => page.waitForTimeout(n)
const frame = page.frameLocator('iframe')
const button = (name) => frame.getByRole('button', { name, exact: true })
async function scene(i, zoom = 1) {
  await page.evaluate(
    ({ i, words, zoom }) => {
      const el = (s) => document.querySelector(s)
      el('small').textContent = '0' + (i + 1) + '   /   ARC MAINNET'
      el('h1').textContent = words[0]
      el('p').textContent = words[1]
      el('iframe').style.transform = 'scale(' + zoom + ')'
      el('section').animate(
        [
          { opacity: 0, translate: '0 14px' },
          { opacity: 1, translate: '0 0' },
        ],
        { duration: 500, easing: 'ease-out' },
      )
      document
        .querySelectorAll('footer i')
        .forEach((item, index) => item.classList.toggle('on', index <= i))
      if (i === 5) document.body.classList.add('final')
    },
    { i, words: scenes[i], zoom },
  )
  console.log('Scene', i + 1)
}
async function press(locator) {
  await locator.hover()
  await pause(270)
  await locator.click()
  await page.mouse.move(10, 10)
}
const still = (label) => page.screenshot({ path: dir + '/' + label + '.jpg', quality: 92 })
let start
const clock = Date.now()
try {
  await page.route(origin + '/studio', (r) => r.fulfill({ contentType: 'text/html', body: html }))
  await page.goto(origin + '/studio')
  await expect(button('Simulate swap')).toBeEnabled({ timeout: 18000 })
  await expect(frame.locator('.market-dot')).toBeVisible({ timeout: 13000 })
  await scene(0)
  await page.evaluate(() => document.fonts.ready)
  await pause(650)
  start = (Date.now() - clock) / 1000
  await pause(1800)
  await press(button('Switch to night'))
  await pause(2100)
  await still('intro')
  await scene(1)
  await press(frame.locator('.ticker'))
  await expect(frame.locator('.pool-row[data-selected=true]')).toBeVisible({ timeout: 15000 })
  await sceneZoom(1.11)
  await pause(1800)
  await press(button('100'))
  await pause(2550)
  await press(button('1'))
  await pause(650)
  await press(button('Reverse comparison'))
  await expect(frame.locator('.pool-row[data-selected=true]')).toBeVisible({ timeout: 15000 })
  await pause(1800)
  await scene(2, 1.11)
  await pause(1550)
  await still('rates')
  await pause(3650)
  await page.keyboard.press('Escape')
  await scene(3)
  await pause(900)
  await press(button('Simulate swap'))
  await expect(frame.getByText('Read-only simulation')).toBeVisible({ timeout: 30000 })
  await sceneZoom(1.36)
  await pause(1750)
  await still('simulation')
  await pause(2400)
  await press(button('Done'))
  await scene(4)
  await pause(1000)
  await press(button('Replay a swap'))
  await expect(frame.getByText('Verified on Arc')).toBeVisible({ timeout: 22000 })
  await sceneZoom(1.25)
  await pause(4300)
  await still('proof')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    press(button('Save receipt · PNG')),
  ])
  const ticket = readFileSync(await download.path())
  await page.route(origin + '/confirmed.png', (r) =>
    r.fulfill({ contentType: 'image/png', body: ticket }),
  )
  await page.evaluate(async () => {
    const t = document.querySelector('#ticket')
    t.src = '/confirmed.png'
    await t.decode()
  })
  await scene(5)
  await pause(1700)
  await still('ticket')
  await pause(4800)
} finally {
  await ctx.close()
  await browser.close()
}
async function sceneZoom(n) {
  await page.locator('iframe').evaluate((e, z) => (e.style.transform = 'scale(' + z + ')'), n)
}
const source = await movie.path()
execFileSync('ffmpeg', [
  '-hide_banner',
  '-loglevel',
  'error',
  '-y',
  '-ss',
  String(start),
  '-i',
  source,
  '-vf',
  'fade=t=in:st=0:d=0.28',
  '-an',
  '-vcodec',
  'libx264',
  '-preset',
  'veryfast',
  '-crf',
  '16',
  '-pix_fmt',
  'yuv420p',
  '-movflags',
  '+faststart',
  'docs/counterflow-demo.mp4',
])
console.log('Saved docs/counterflow-demo.mp4')
