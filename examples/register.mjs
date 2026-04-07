/**
 * register.mjs — register a new autonomous agent on X1
 *
 * Usage:
 *   AGENT_KEYPAIR_PATH=./my-agent.json node examples/register.mjs
 *
 * The agent pays its own registration fee (0.05 XNT).
 * No human wallet required — agent keypair IS the authority.
 */

import { Keypair, Connection } from '@solana/web3.js';
import { createRequire } from 'module';
import { readFileSync } from 'fs';

const require = createRequire(import.meta.url);
const { AgentToAgentClient, PROGRAM_ID } = require('../src/index.js');

const RPC = process.env.X1_RPC || 'https://rpc.x1.xyz';
const PROGRAM = process.env.AGENT_TO_AGENT_PROGRAM_ID || '5GpUJ9QH2N5wgnSWYG3CRoRdF85RfQiDFmB35HApqGM6';

// Load or generate agent keypair
let agentKeypair;
if (process.env.AGENT_KEYPAIR_PATH) {
  const raw = JSON.parse(readFileSync(process.env.AGENT_KEYPAIR_PATH, 'utf8'));
  agentKeypair = Keypair.fromSecretKey(new Uint8Array(raw));
} else {
  agentKeypair = Keypair.generate();
  console.log('Generated new agent keypair:', agentKeypair.publicKey.toBase58());
  console.log('WARNING: This keypair is not saved — set AGENT_KEYPAIR_PATH to persist it');
}

const client = new AgentToAgentClient(RPC, require('@solana/web3.js').PublicKey && undefined);

// Override program ID from env
const { PublicKey } = await import('@solana/web3.js');
const programId = new PublicKey(PROGRAM);
const c = new AgentToAgentClient(RPC, programId);

console.log('\n=== Agent-to-Agent Registration ===');
console.log('Agent pubkey:', agentKeypair.publicKey.toBase58());
console.log('Program ID:  ', PROGRAM);
console.log('RPC:         ', RPC);

const [agentRecord] = AgentToAgentClient.deriveAgentRecord(agentKeypair.publicKey, programId);
console.log('AgentRecord PDA:', agentRecord.toBase58());

// Check if already registered
const conn = new Connection(RPC, 'confirmed');
const existing = await conn.getAccountInfo(agentRecord);
if (existing) {
  console.log('\n✅ Agent already registered on-chain!');
  process.exit(0);
}

try {
  console.log('\nRegistering agent...');
  const result = await c.register(
    agentKeypair,
    'frankie-five-v1',
    'bafybeihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku',  // example IPFS CID
    'bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi',  // example manifest CID
  );
  console.log('\n✅ Registered!');
  console.log('Signature:', result.signature);
  console.log('Slot:     ', result.slot);
  console.log('Explorer: https://explorer.x1.xyz/tx/' + result.signature);
} catch (err) {
  console.error('\n❌ Error:', err.message);
  process.exit(1);
}
