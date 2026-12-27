// Server only. No forwarded parameters, wallet addresses or user-supplied URLs.
const usdc = '0x3600000000000000000000000000000000000000'
const omni = 'https://omni-client-api.prod.ap-northeast-1.variational.io/metadata/v2/stats'

async function read(url, key, request) {
  const response = await request(url, {
    headers: key ? { Authorization: 'Bearer ' + key } : {},
    redirect: 'error',
    signal: AbortSignal.timeout(5500),
  })
  if (!response.ok) throw Error('Rate provider unavailable')
  return response.json()
}
function price(value) {
  const p = Number(value)
  if (!Number.isFinite(p) || p <= 0) throw Error('Invalid price')
  return p
}
async function circle(key, request, test) {
  const chain = test ? 'Arc_Testnet' : 'Arc'
  const eurc = test
    ? '0x89b50855aa3be2f677cd6303cec089b5f319d72a'
    : '0xbef5f6d51cb62b58e6a8f77868681825c6fe21c1'
  const rates =
    'https://api.circle.com/v1/stablecoinKits/rates?chain=' + chain + '&addresses=' + usdc + ',' + eurc
  if (key && (test ? key.startsWith('LIVE_API_KEY:') : key.startsWith('TEST_API_KEY:')))
    throw Error('Incorrect key environment')
  const data = (await read(rates, key, request)).rates[chain]
  const fetchedAt = Math.min(data[usdc].fetchedAt, data[eurc].fetchedAt)
  if (!Number.isFinite(fetchedAt) || Math.abs(Date.now() - fetchedAt) > 900000)
    throw Error('Expired rates')
  return { USDC: price(data[usdc].priceUSD), EURC: price(data[eurc].priceUSD), fetchedAt }
}

export async function getMarket(key, request = fetch, test = true) {
  const [a, b] = await Promise.allSettled([
    circle(key, request, test),
    read(omni, null, request).then((r) =>
      price(r.listings.find((x) => x.ticker === 'EURUSD-SWAP')?.mark_price),
    ),
  ])
  return {
    circle: a.status === 'fulfilled' ? a.value : null,
    access: a.status === 'fulfilled' ? (key ? 'key' : 'public') : key ? 'key-error' : 'unavailable',
    omni: b.status === 'fulfilled' ? b.value : null,
    checkedAt: Date.now(),
  }
}
const cache = new Map()
export default async function market(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'GET') {
    res.statusCode = 405
    return res.end('{}')
  }
  const test = new URL(req.url, 'http://localhost').searchParams.get('chain') !== 'mainnet'
  if (!cache.has(test) || Date.now() > cache.get(test).expires) {
    const key = (test ? process.env.CIRCLE_API_KEY : process.env.CIRCLE_MAINNET_API_KEY)?.trim() || null
    cache.set(test, { expires: Date.now() + 30000, request: getMarket(key, fetch, test) })
  }
  const payload = await cache.get(test).request
  res.end(JSON.stringify(payload))
}
