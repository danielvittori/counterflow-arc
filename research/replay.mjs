// Offline inventory replay. Node.js, no packages, no keys or trades.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const csv = readFileSync(new URL('./arc-swaps.csv', import.meta.url), 'utf8')
const events = csv.trim().split(/\r?\n/).slice(1)
const transactions = new Map(), seen = new Set()
let previous = -1
for (const row of events) {
  const [stamp, block, index, hash, pool, usdc, eurc] = row.split(',')
  const key = block + '/' + index
  const time = Date.parse(stamp) / 1000
  assert(time >= previous && !seen.has(key) && [0,1].includes(+pool))
  assert(Number.isSafeInteger(+eurc) && Number.isSafeInteger(+usdc))
  seen.add(key)
  previous = time
  const trade = transactions.get(hash) ?? { time, hash, eur: 0, usd: 0 }
  assert.equal(trade.time, time)
  trade.eur += +eurc
  trade.usd += +usdc
  transactions.set(hash, trade)
}
const trades = [...transactions.values()].filter(t => t.eur !== 0)
const sum = numbers => numbers.reduce((a,b) => a+b, 0)
const gross = sum(trades.map(t => Math.abs(t.eur)))
const units = n => +(n/1e6).toFixed(6)
const median = data => {
  const a = [...data].sort((a,b) => a-b)
  return (a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2
}

// Each window starts at a UTC interval boundary. External fills are never assumed.
function replay(input, seconds, shift=0) {
  const bins = new Map()
  for (const trade of input) {
    const bucket = Math.floor((trade.time-shift)/seconds)
    if (!bins.has(bucket)) bins.set(bucket, { buy: 0, sell: 0, members: [] })
    const window = bins.get(bucket)
    window[trade.eur > 0 ? 'buy' : 'sell'] += Math.abs(trade.eur)
    window.members.push(trade)
  }
  let net = 0, crossed = 0, windowsWithMatch = 0
  const refunds = []
  for (const {buy,sell,members} of bins.values()) {
    const matched = Math.min(buy,sell)
    if (matched) windowsWithMatch++
    crossed += matched * 2
    net += Math.abs(buy-sell)
    for (const {eur,usd} of members) {
      // Hypothetical fee of 10 bp on the USDC leg. At most half is refundable.
      const covered = matched / (eur>0 ? buy : sell)
      refunds.push(Math.floor(Math.abs(usd) * 0.0005 * covered))
    }
  }
  assert.equal(net+crossed, sum(input.map(r=>Math.abs(r.eur))))
  return { seconds, active:bins.size, windowsWithMatch, grossEUR:units(net+crossed),
    residualEUR:units(net), offsetPct:+(100*crossed/(net+crossed)).toFixed(2),
    atLeast1cent:refunds.filter(r=>r>=10000).length,
    atLeast10cents:refunds.filter(r=>r>=100000).length, totalRefundUSDC:units(sum(refunds)) }
}
console.log({ events:events.length, transactions:transactions.size,
  nonzero:trades.length, grossEUR:units(gross), medianEUR:units(median(trades.map(t=>Math.abs(t.eur)))) })
console.table([5,30,60,300,900,3600].map(sec=>replay(trades,sec)))
const offsets = Array.from({length:300},(_,i)=>replay(trades,300,i).offsetPct)
console.log('5-minute alignment sensitivity, %',{min:Math.min(...offsets),max:Math.max(...offsets),median:median(offsets)})
const dateOf = t => new Date(t.time*1000).toISOString().slice(0,10)
console.table([...new Set(trades.map(dateOf))].map(day=>({
  day, ...replay(trades.filter(t=>dateOf(t)===day),300)
})))
const start = Date.parse('2026-12-23T12:50:00Z')/1000
const sample = trades.filter(t=>t.time>=start && t.time<start+300)
assert.equal(sample.length,7)
assert.equal(sum(sample.map(t=>t.eur)),504078916)
const demand = sum(sample.map(t=>Math.max(0, t.eur)))
const supply = sum(sample.map(t=>Math.max(0, -t.eur)))
console.log('Example', {buyEUR:units(demand),sellEUR:units(supply),
  firstRefundUSDC:units(Math.floor(Math.abs(sample[0].usd) * 0.0005 * supply/demand))})
console.table(sample.map(t=>({UTC:new Date(t.time*1000).toISOString(), EURC:units(t.eur), USDC:units(t.usd)})))
console.log('Excluding 12:45-12:55 UTC on Dec 23',replay(trades.filter(t=>t.time<start-300 || t.time>=start+300),300))
