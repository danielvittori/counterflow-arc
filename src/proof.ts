import { ARC, confirmed, pools, published, router, rpc, units, type RecordTx } from './protocol.ts'

export const exampleHash = '0x14ce277e141390b6c06c14a2c40043fe9d9c463687c337ffa9540f3df71302fe'

export type SwapProof = {
  row: RecordTx
  pool: number
  minOut: string
  amountIn: string
  amountOut: string
}

export async function inspectSwap(hash: string): Promise<SwapProof> {
  hash = hash.trim().toLowerCase()
  if (!/^0x[0-9a-f]{64}$/.test(hash)) throw Error('Enter a 66-character swap transaction hash.')
  if (ARC !== 5042 || published?.chainId !== ARC) throw Error('Open Arc Mainnet to inspect a swap.')

  try {
    if (Number(await rpc('eth_chainId')) !== ARC) throw Error('Could not confirm Arc Mainnet.')
    // Let the receipt identify the sender. Never use a local deployment or wallet address.
    const row = await confirmed(
      { kind: 'swap', hash, from: '', contract: published.contract, created: Date.now() },
      { directOnly: true },
    )
    if (!row) throw Error('No confirmed receipt on Arc Mainnet. Check the hash or try again later.')
    if (!row.data || row.block < published.block) throw Error('Invalid Counterflow transaction.')

    // confirmed has matched these exact bytes to the swap event and both token transfers.
    const [, index, amount, minOut] = router.decodeFunctionData('swap', row.data)
    const pool = Number(index)
    if (!pools[pool] || amount <= 0n || amount >= 1n << 127n || minOut <= 0n)
      throw Error('Invalid swap pool or amount.')
    return { row, pool, minOut: units(minOut), amountIn: row.paid, amountOut: row.received }
  } catch (error) {
    if (error instanceof Error && ('shortMessage' in error || error instanceof SyntaxError))
      throw Error('Could not decode the swap or its receipt.')
    if (error instanceof TypeError || (error instanceof Error && error.name === 'TimeoutError'))
      throw Error('Could not read the transaction from Arc. Try again shortly.')
    throw error
  }
}
