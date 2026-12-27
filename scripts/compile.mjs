import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import solc from 'solc'

const source = 'contracts/Counterflow.sol'
const content = readFileSync(source, 'utf8').replace(/\r\n/g, '\n')
const input = {
  language: 'Solidity',
  sources: { [source]: { content } },
  settings: {
    optimizer: { enabled: true, runs: 200 },
    evmVersion: 'cancun',
    outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object'] } },
  },
}
const result = JSON.parse(solc.compile(JSON.stringify(input)))
for (const issue of result.errors ?? []) console.error(issue.formattedMessage)
if (result.errors?.some((e) => e.severity === 'error')) process.exit(1)
const { abi, evm } = result.contracts[source].Counterflow
const version = solc.version().split('.Emscripten')[0]
function save(file, text) {
  if (!existsSync(file) || readFileSync(file, 'utf8') !== text) writeFileSync(file, text)
}
mkdirSync('generated', { recursive: true })
mkdirSync('public/verify', { recursive: true })
const json = JSON.stringify(input, null, 2)
save('generated/input.json', json)
save(
  'generated/Counterflow.json',
  JSON.stringify({
    abi,
    version,
    bytecode: '0x' + evm.bytecode.object,
    runtime: '0x' + evm.deployedBytecode.object,
  }),
)
save('public/verify/Counterflow.standard.json', json)
save('public/verify/Counterflow.sol', content)
console.log(
  'Counterflow  ·  solc',
  version,
  ' · ',
  evm.deployedBytecode.object.length / 2,
  'runtime bytes',
)
