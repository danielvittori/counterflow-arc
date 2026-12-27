import qrcode from 'qrcode-generator'
import type { SwapProof } from './proof.ts'

const ink = '#102f4b'
const paper = '#fffaf0'
const vermilion = '#f95321'
const title = '"Manrope Variable", sans-serif'
const body = '"Inter Variable", sans-serif'
const mono = '"IBM Plex Mono", monospace'
const scale = 2
type Pen = CanvasRenderingContext2D

async function artwork(path: string) {
  const image = new Image()
  image.src = path
  await image.decode()
  return image
}

function rule(c: Pen, x: number, y: number, endX: number, endY: number, width = 2) {
  c.lineWidth = width
  c.beginPath()
  c.moveTo(x, y)
  c.lineTo(endX, endY)
  c.stroke()
}

function stamp(c: Pen, x: number, y: number) {
  c.save()
  c.translate(x, y)
  c.rotate(-Math.PI / 18)
  c.fillStyle = c.strokeStyle = vermilion
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  for (const [radius, weight] of [
    [121, 5],
    [112, 2],
    [79, 2],
  ]) {
    c.beginPath()
    c.arc(0, 0, radius, 0, Math.PI * 2)
    c.lineWidth = weight
    c.stroke()
  }
  c.font = '500 19px ' + mono
  for (const [i, line] of ['COUNTERFLOW', 'ARC MAINNET'].entries()) {
    const side = i === 0 ? 1 : -1
    for (let j = 0; j < line.length; j++) {
      c.save()
      c.rotate((j - (line.length - 1) / 2) * side * 0.19)
      c.fillText(line[j], 0, -side * 95)
      c.restore()
    }
    c.save()
    c.translate(0, side * 54)
    c.beginPath()
    for (let j = 0; j < 8; j++) {
      const angle = (j * Math.PI) / 4
      const radius = j % 2 ? 5 : 16
      c.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius)
    }
    c.fill()
    c.restore()
  }
  c.fillStyle = paper
  c.fillRect(-134, -34, 268, 68)
  c.lineWidth = 4
  c.strokeRect(-132, -30, 264, 60)
  c.fillStyle = vermilion
  c.font = '800 35px ' + title
  c.letterSpacing = '1px'
  c.fillText('CONFIRMED', 0, 0, 242)
  c.restore()
}

function verificationCode(c: Pen, hash: string, cx: number, cy: number) {
  const qr = qrcode(0, 'Q')
  qr.addData('https://explorer.arc.io/tx/' + hash, 'Byte')
  qr.make()
  const count = qr.getModuleCount()
  // Align each module to whole PNG pixels and leave five modules clear on every side.
  const unit = Math.floor((300 * scale) / (count + 10))
  const left = Math.round(cx * scale - (count * unit) / 2)
  const top = Math.round(cy * scale - (count * unit) / 2)
  c.save()
  c.resetTransform()
  c.fillStyle = paper
  c.fillRect(left - 5 * unit, top - 5 * unit, (count + 10) * unit, (count + 10) * unit)
  c.fillStyle = ink
  for (let y = 0; y < count; y++) {
    for (let x = 0; x < count; x++) {
      if (qr.isDark(y, x)) c.fillRect(left + x * unit, top + y * unit, unit, unit)
    }
  }
  c.restore()
}

export async function saveTicket(proof: SwapProof): Promise<void> {
  const { row, amountIn, amountOut, minOut } = proof
  const output = row.input === 'USDC' ? 'EURC' : 'USDC'
  const [sea, mark] = await Promise.all([
    artwork('/tide.webp'),
    artwork('/mark.svg'),
    document.fonts.load('800 44px ' + title),
    document.fonts.load('650 26px ' + body),
    document.fonts.load('500 22px ' + mono),
  ])
  const canvas = document.createElement('canvas')
  canvas.width = 1600 * scale
  canvas.height = 900 * scale
  const c = canvas.getContext('2d', { alpha: false })
  if (!c) throw Error('Could not prepare the receipt.')
  c.scale(scale, scale)
  c.fillStyle = paper
  c.fillRect(0, 0, 1600, 900)
  c.strokeStyle = c.fillStyle = ink
  c.lineWidth = 4
  c.strokeRect(26, 26, 1548, 848)
  c.lineWidth = 1.5
  c.strokeRect(35, 35, 1530, 830)

  const split = 1190
  const stub = (split + 1565) / 2
  c.drawImage(sea, 0, 110, 1672, 710, 36, 136, split - 36, 490)
  for (const y of [136, 626, 749]) rule(c, 35, y, split, y)
  rule(c, split, 136, 1565, 136)
  c.setLineDash([6, 8])
  rule(c, split, 35, split, 865, 3)
  c.setLineDash([])

  const label = (value: string, x: number, y: number, align: CanvasTextAlign = 'left') => {
    c.save()
    c.textAlign = align
    c.font = '500 20px ' + mono
    c.letterSpacing = '2px'
    c.fillText(value, x, y)
    c.restore()
  }
  c.drawImage(mark, 72, 60, 58, 52)
  c.font = '800 44px ' + title
  c.fillText('Counterflow', 144, 102)
  label('SWAP RECEIPT', 882, 94, 'right')
  rule(c, 908, 65, 908, 107)
  c.fillStyle = vermilion
  label('NO. ' + row.hash.slice(2, 10).toUpperCase(), 1154, 94, 'right')
  c.fillStyle = ink

  c.textAlign = 'center'
  c.font = '800 76px ' + title
  const widest = Math.max(c.measureText(amountIn).width, c.measureText(amountOut).width)
  const size = Math.min(76, (76 * 230) / widest)
  for (const [x, caption, amount, symbol] of [
    [450, 'PAID', amountIn, row.input],
    [776, 'RECEIVED', amountOut, output],
  ] as const) {
    label(caption, x, 223, 'center')
    c.font = '800 ' + size + 'px ' + title
    c.fillText(amount, x, 298 + size * 0.35, 230)
    c.font = '650 32px ' + body
    c.fillText(symbol, x, 377)
  }
  c.save()
  c.strokeStyle = vermilion
  c.lineCap = c.lineJoin = 'round'
  rule(c, 589, 299, 637, 299, 6)
  c.beginPath()
  c.moveTo(622, 284)
  c.lineTo(637, 299)
  c.lineTo(622, 314)
  c.stroke()
  c.restore()

  c.textAlign = 'left'
  for (const [x, caption, value, width] of [
    [74, 'BLOCK', row.block.toLocaleString('en-US'), 218],
    [350, 'MINIMUM OUTPUT', minOut + ' ' + output, 332],
    [736, 'NETWORK FEE', row.gas + ' USDC', 418],
  ] as const) {
    label(caption, x, 669)
    c.font = '650 30px ' + body
    c.fillText(value, x, 716, width)
  }
  for (const x of [318, 704]) rule(c, x, 650, x, 725, 1)
  label('TRANSACTION HASH', 74, 791)
  c.font = '500 26px ' + mono
  c.fillText(row.hash, 74, 835, 1078)

  c.textAlign = 'center'
  c.font = '800 35px ' + title
  c.fillText('Arc Mainnet', stub, 99)
  stamp(c, stub, 291)
  verificationCode(c, row.hash, stub, 585)
  c.font = '650 28px ' + body
  c.fillText('Scan to verify', stub, 768)
  c.font = '500 21px ' + mono
  c.fillText('explorer.arc.io', stub, 810)

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw Error('Could not encode the receipt.')
  const link = document.createElement('a')
  link.download = 'counterflow-' + row.hash.slice(2, 14) + '.png'
  link.href = URL.createObjectURL(blob)
  document.body.append(link)
  try {
    link.click()
  } finally {
    link.remove()
    setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  }
}
