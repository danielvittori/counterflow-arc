# Counterflow

Swap USDC and EURC on Arc. Approve an exact amount on the token contract and then sign a separate swap directly with Counterflow. Try **Simulate swap** without a wallet. Each network uses its own verified router. The default network is Testnet.

[Open Mainnet](https://counterflow-arc.vercel.app/?network=mainnet) · [Try Testnet](https://counterflow-arc.vercel.app/) · [Replay a real swap](https://counterflow-arc.vercel.app/?network=mainnet&replay=0x14ce277e141390b6c06c14a2c40043fe9d9c463687c337ffa9540f3df71302fe)

[![Counterflow on Arc Mainnet](docs/night.png)](https://counterflow-arc.vercel.app/?network=mainnet)

## A one-minute demo

[Watch the walkthrough](docs/counterflow-demo.mp4) or open the [live Mainnet view](https://counterflow-arc.vercel.app/?network=mainnet). All three steps work without a wallet.

1. Click **Compare** beneath the swap. Choose 1, then 100, or reverse the pair. Larger amounts can show a warning if the best rate drops more than 1% relative to the single-token quote. One read asks Uniswap v4 for every size on both pools at the same block. Each point shows the best output per input token at the indicated size. The comparison also shows the difference between the two payouts and the implied USD per EUR against the Variational Omni mark. The comparison does not change the order.
2. Click **Simulate swap** to run a read-only approval and swap. Inspect the minimum and the simulated output. These are estimates for current conditions.
3. Open **Replay a swap** or go straight to the [first direct swap](https://counterflow-arc.vercel.app/?network=mainnet&replay=0x14ce277e141390b6c06c14a2c40043fe9d9c463687c337ffa9540f3df71302fe). The browser reads the public Mainnet transaction and its receipt. It checks the destination, runtime, call data, minimum output, swap event and both token transfers. Choose **Save receipt** for a [printable PNG](docs/counterflow-receipt.png) with a QR code pointing to Arc Explorer. Anyone with the transaction hash can see the public wallet address in the explorer.

**Check another swap** accepts a hash from a direct swap on the published Mainnet router. A passed check applies to that transaction. The checker relies on Arc's public RPC. It cannot certify contract safety.

[Moonlight](docs/night.png) · [Rate comparison](docs/rates.png) · [Replay](docs/replay.png) · [Illustration and motion](docs/art-direction.md)

## Arc Mainnet deployment

The [deployment](https://explorer.arc.io/tx/0x1ea1bb1cda33364c71a4246f4698119d723481f5079513d2c4fb97eca364681a) at block 38,561,184 created `0xD72527099590782dF705283997f060EdA008cfAf` and cost 0.022257 USDC in network fees. [Arc Explorer](https://explorer.arc.io/address/0xD72527099590782dF705283997f060EdA008cfAf?tab=contract) and [Sourcify](https://repo.sourcify.dev/5042/0xD72527099590782dF705283997f060EdA008cfAf) confirmed an exact match on 2026-12-27. The [deployment record](deployments/mainnet.json) applies only to chain 5042.

The [first direct swap](https://explorer.arc.io/tx/0x14ce277e141390b6c06c14a2c40043fe9d9c463687c337ffa9540f3df71302fe) at block 38,562,690 exchanged 1 USDC for 0.934084 EURC. The transaction destination was Counterflow. Open **Contract → Transactions** to see direct swaps in the explorer.

Open [Mainnet swap](https://counterflow-arc.vercel.app/?network=mainnet) to use the published contract. The initial input is 1 USDC. The app checks the deployed bytecode before use and asks for a wallet signature only after review. The contract has not been independently audited.

## Arc Testnet deployment

The [deployment](https://explorer.testnet.arc.io/tx/0x23c65c87b251da8ee05b7565c7dd905f8281caab2ce3e7bbe898ad77d0869022) at block 79,527,700 created `0x3eba4651D5FF29d48BeA6D593f1D07715bE54765`. The source was verified on 2026-12-27 in [Arc Explorer](https://explorer.testnet.arc.io/address/0x3eba4651D5FF29d48BeA6D593f1D07715bE54765?tab=contract) and [Sourcify](https://repo.sourcify.dev/5042002/0x3eba4651D5FF29d48BeA6D593f1D07715bE54765). The [deployment record](deployments/testnet.json) applies only to chain 5042002.

The first two confirmed swaps exchanged [1 USDC for 0.112726 EURC](https://explorer.testnet.arc.io/tx/0xe58b438712d1c56dc6f72d330e5ed999e18e45d7d72e0c272cae28ea4980cd31) and [5 USDC for 0.553729 EURC](https://explorer.testnet.arc.io/tx/0x91f94523c12557c5b699d9a814a89680ea4710ebd380427a4cdb079775524b1a). Both outputs matched the transfers and exceeded the signed minimums. These are historical test pool prices. The reverse route was also tested with a read-only call.

![Counterflow on Arc Testnet](docs/desktop.png)

[Mobile](docs/phone.png) · [Deployment screen](docs/deploy.png) · [Contract](contracts/Counterflow.sol) · [Artwork](docs/art-direction.md)

## Local setup

Use Node.js 24 and npm. The site defaults to Arc Testnet. Both the development server and the preview server include the market reference endpoint.

```sh
npm ci
npm run build
npm run preview -- --port 5019 --strictPort
```

Open [the exchange](http://127.0.0.1:5019/) or [the testnet deployment page](http://127.0.0.1:5019/?deploy=testnet). For local development use `npm run dev` and the URL printed by Vite. Browser storage is separate for each origin.

## Optional wallet deployment

For a separate deployment, use the new router page for [Testnet](http://127.0.0.1:5019/?deploy=testnet&new=1) or [Mainnet](http://127.0.0.1:5019/?deploy=mainnet&new=1) in a browser with no local deployment or environment override. Both networks are ready to swap without deploying again.

1. Get test USDC from the [Circle Faucet](https://faucet.circle.com/) on Arc Testnet. Connect a direct-signing EVM wallet. The account pays only network fees to deploy.
2. Select **Review deployment**. Verify the wallet, the chain ID 5042002 and the estimated network fee. Confirm **Deploy on Arc Testnet** and sign in the wallet.
3. Save the creation transaction hash. The receipt is saved locally. If the page reloads, **Activity** can recover the pending transaction. On a new device, choose **Restore with transaction hash** on the deployment page.
4. Open **Swap**, reconnect if needed and try a small amount. Check both the output and minimum before signing. Testnet tokens have no monetary value. The price in the test pool can differ sharply from USD reference prices.
5. A local deployment takes precedence over the published Testnet address. Set `VITE_COUNTERFLOW_TESTNET_ADDRESS` and rebuild to override both. The app checks the runtime before use.

The review shows an estimated fee and the requested maximum in USDC. The app sends the Arc RPC gas price as the per-gas cap, the RPC priority fee and a gas limit with a 20% margin. Check the final fee in the wallet as it can override these settings. A higher maximum or priority fee during the second check requires another review.

[Mainnet](http://127.0.0.1:5019/?network=mainnet) and [Mainnet deployment](http://127.0.0.1:5019/?deploy=mainnet) use chain 5042, real assets and a separate address setting, `VITE_COUNTERFLOW_ADDRESS`. The contract has not been independently audited. Network fees can apply even if a swap reverts.

## Market data

Keep both API keys in the ignored `.env.local` file or the deployment host's server environment. Restart the local server after changing keys. Use [Circle Console](https://console.circle.com/) restricted API keys with **Swap Kit → Read**. Only use the full testnet key in `CIRCLE_API_KEY` and the mainnet key in `CIRCLE_MAINNET_API_KEY`. Never use the VITE_ prefix for secrets. These keys are only used by [the server](api/market.mjs) for Circle USD estimates. Without keys the endpoint uses Circle's public quota. A configured key error is visible on the deployment page.

[Circle token rates](https://docs.arc.io/app-kit/tutorials/swap/get-token-rates) supply USD estimates for each asset. The [Variational Omni feed](https://docs.variational.io/technical-documentation/api) supplies the EURUSD-SWAP mark. It can be unchanged when markets are closed. There is no trading, deposit, fee rebate or automated hedging on Omni. The design study in research describes a possible later version.

## Execution

Quotes come from a direct v4 Quoter call on the selected Arc network. The router uses the 500/10 fee and tick spacing pool on Testnet. Mainnet also quotes 180/2 and selects the higher output. Each pool uses the [USDC and EURC ERC-20 interfaces](https://docs.arc.io/arc/references/contract-addresses) and a zero hooks address. Both tokens use six decimals. Gas accounting uses 18 decimals.

1. **Review approval** shows the input token contract, Counterflow as the spender and the exact allowance. Approve only that amount. This sends a transaction to USDC or EURC. If the wallet already has that exact allowance for this router, the app goes to the swap review. A new approval replaces a different spending limit.
2. **Review swap** gets a new quote after approval and checks the allowance again. **Confirm swap** calls `Counterflow.swap` directly. Both transactions have separate network fees and receipts. If the second transaction is cancelled or reverts, the approval remains in effect. Reconnect and use the same amount to resume without another approval.
3. **Activity** shows both receipts. New swaps target the router in [Arc Mainnet Transactions](https://explorer.arc.io/address/0xD72527099590782dF705283997f060EdA008cfAf?tab=txs). Earlier swaps sent through [Arc Multicall3From](https://docs.arc.io/arc/concepts/batched-transactions) remain in [Logs](https://explorer.arc.io/address/0xD72527099590782dF705283997f060EdA008cfAf?tab=logs). The app still uses read-only batches for balances and pool quotes.

The contract binds its PoolManager callback to the active order, rejects partial fills, and enforces a deadline and the user's minimum output. The PoolManager takes the input and delivers the output to the same signer. Counterflow has no owner, app fee, upgrade mechanism or withdrawal function. Do not send funds directly to the router.

Simulation uses two separate `eth_call` requests. The second call uses a temporary balance and exact allowance for a demo address. It assumes Circle's allowance mapping at slot 10 and EURC balance mapping at slot 9. Before deployment the call also supplies the compiled router runtime at a placeholder address. A change to the token storage layout can cause simulation to fail. Wallet transactions use live state without overrides.

## Verify another deployment

Keep the original [source](contracts/Counterflow.sol) and the standard JSON downloaded at deployment. The build uses solc 0.8.30+commit.73712a01, Cancun, optimizer 200, no constructor arguments. The script compares the creation transaction, address and runtime with a fresh compilation. The first command is read-only. Only the commands with `--submit` publish source code. Add `--mainnet` for a mainnet deployment.

```sh
npm run verify -- <creation-transaction-hash>
npm run verify -- <creation-transaction-hash> --submit
npm run verify -- <creation-transaction-hash> --submit --sourcify
npm run verify -- <creation-transaction-hash> --status
```

For manual verification select Solidity Standard JSON on the appropriate Arc Explorer and use `generated/input.json` with `contracts/Counterflow.sol:Counterflow`. Do not reuse a Circle key for explorer verification.

## Checks

```sh
npm test
npm run test:arc
npm run test:arc -- --mainnet
npm run build
npx playwright install chromium
npm run test:e2e
```

Local EVM tests use Shanghai to match Ganache. The RPC checks simulate the Cancun deployment without broadcasting. On both networks they check the published creation transaction, runtime, currencies and pool manager, then simulate both swap directions against that deployment. Browser tests mock wallet signatures and receipts. No private key is required.

To exercise the live read-only walkthrough in PowerShell, run `$env:CF_LIVE='1'` followed by `npm run test:e2e -- e2e/showcase.spec.mjs`. The test saves screenshots and a verified receipt in its Playwright output directory. With FFmpeg on the path and the preview running on port 5019, `node scripts/walkthrough.mjs` records a fresh silent demo using a clean browser and writes `docs/counterflow-demo.mp4`.
