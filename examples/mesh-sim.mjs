/**
 * mesh-sim.mjs — 10-agent mesh simulation
 *
 * Simulates a multi-agent mesh where:
 *   - 10 agents register themselves on X1
 *   - Each agent links to 3 random peers
 *   - Each agent stores a memory reference
 *   - Agent 0 writes a decision
 *
 * This demonstrates the core A2A primitive: agent-to-agent cross-linking
 * where identity is fully autonomous (no human wallet in any seed).
 *
 * Usage:
 *   X1_RPC=https://rpc.x1.xyz node examples/mesh-sim.mjs
 *
 * NOTE: Each agent needs XNT balance for fees.
 *       In simulation mode (DRY_RUN=1), skips on-chain calls.
 */

import { Keypair, Connection, PublicKey, LAMPORTS_PER_SOL } from '@solana/web3.js';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { AgentToAgentClient } = require('../src/index.js');

const RPC       = process.env.X1_RPC        || 'https://rpc.x1.xyz';
const PROGRAM   = process.env.AGENT_TO_AGENT_PROGRAM_ID || '5GpUJ9QH2N5wgnSWYG3CRoRdF85RfQiDFmB35HApqGM6';
const DRY_RUN   = process.env.DRY_RUN === '1';
const N_AGENTS  = 10;
const LINKS_PER = 3;

const programId = new PublicKey(PROGRAM);
const client    = new AgentToAgentClient(RPC, programId);
const conn      = new Connection(RPC, 'confirmed');

console.log(`\n${'═'.repeat(60)}`);
console.log('  X1 Agent-to-Agent Mesh Simulation');
console.log(`  ${N_AGENTS} agents × ${LINKS_PER} links each`);
console.log(`  Program: ${PROGRAM}`);
console.log(`  Mode: ${DRY_RUN ? 'DRY RUN (no on-chain calls)' : 'LIVE'}`);
console.log(`${'═'.repeat(60)}\n`);

// Generate agent keypairs
const agents = Array.from({ length: N_AGENTS }, (_, i) => {
  const kp = Keypair.generate();
  const [pda] = AgentToAgentClient.deriveAgentRecord(kp.publicKey, programId);
  return { index: i, keypair: kp, pda, id: `agent-mesh-${i}` };
});

console.log('Generated agents:');
agents.forEach(a => {
  console.log(`  [${a.index}] ${a.keypair.publicKey.toBase58().slice(0, 16)}... → PDA: ${a.pda.toBase58().slice(0, 16)}...`);
});

// Build mesh topology (each agent links to LINKS_PER random others)
const links = [];
for (const agent of agents) {
  const peers = agents
    .filter(a => a.index !== agent.index)
    .sort(() => Math.random() - 0.5)
    .slice(0, LINKS_PER);
  for (const peer of peers) {
    links.push({ from: agent, to: peer, type: 'peer' });
  }
}

console.log(`\nMesh topology: ${links.length} directed links`);

if (DRY_RUN) {
  console.log('\n[DRY RUN] Simulating mesh operations...\n');

  // Simulate registration
  console.log('Phase 1: Register agents');
  for (const agent of agents) {
    console.log(`  ✓ Registered ${agent.id} (${agent.keypair.publicKey.toBase58().slice(0,16)}...)`);
  }

  // Simulate linking
  console.log('\nPhase 2: Link agents (mesh formation)');
  for (const link of links) {
    console.log(`  ✓ ${link.from.id} --[${link.type}]--> ${link.to.id}`);
  }

  // Simulate memory storage
  console.log('\nPhase 3: Store memory references');
  for (const agent of agents) {
    console.log(`  ✓ ${agent.id}: stored memory[context] = bafybei...`);
  }

  // Simulate decision write
  console.log('\nPhase 4: Decision write (agent-0)');
  console.log(`  ✓ agent-mesh-0: decision[trade-signal] confidence=87%`);

  console.log('\n✅ Mesh simulation complete (dry run)');
  console.log('\nTo run live, ensure each agent has XNT balance and set DRY_RUN=0');
  process.exit(0);
}

// ─── LIVE mode ───────────────────────────────────────────────────────────────

async function checkBalance(keypair) {
  const bal = await conn.getBalance(keypair.publicKey);
  return bal / LAMPORTS_PER_SOL;
}

// Phase 1: Register all agents
console.log('\nPhase 1: Registering agents...');
const registered = [];
for (const agent of agents) {
  const bal = await checkBalance(agent.keypair);
  if (bal < 0.1) {
    console.log(`  ⚠ ${agent.id}: insufficient balance (${bal} XNT) — skipping`);
    continue;
  }
  try {
    const result = await client.register(
      agent.keypair,
      agent.id,
      'bafybeihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku',
      'bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi',
    );
    console.log(`  ✅ ${agent.id} registered — slot ${result.slot}`);
    registered.push(agent);
  } catch (err) {
    console.log(`  ❌ ${agent.id} failed: ${err.message}`);
  }
}

if (registered.length < 2) {
  console.log('\n⚠ Not enough agents registered to form mesh. Top up XNT and retry.');
  process.exit(1);
}

// Phase 2: Link agents
console.log('\nPhase 2: Forming mesh links...');
for (const link of links) {
  if (!registered.find(a => a.index === link.from.index)) continue;
  if (!registered.find(a => a.index === link.to.index)) continue;
  try {
    const result = await client.linkAgent(
      link.from.keypair,
      link.to.keypair.publicKey,
      link.type,
    );
    console.log(`  ✅ ${link.from.id} --[${link.type}]--> ${link.to.id} — slot ${result.slot}`);
  } catch (err) {
    console.log(`  ❌ link failed: ${err.message}`);
  }
}

// Phase 3: Store memory
console.log('\nPhase 3: Storing memory...');
for (const agent of registered.slice(0, 3)) {
  try {
    const result = await client.storeMemory(
      agent.keypair,
      'mesh-context',
      'bafybeihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku',
    );
    console.log(`  ✅ ${agent.id}: memory stored — slot ${result.slot}`);
  } catch (err) {
    console.log(`  ❌ ${agent.id} memory failed: ${err.message}`);
  }
}

// Phase 4: Decision write on agent-0
console.log('\nPhase 4: Writing decision (agent-0)...');
if (registered[0]) {
  try {
    const result = await client.decisionWrite(
      registered[0].keypair,
      'decision-' + Date.now(),
      'trade-signal',
      'bafybeihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku',
      'buy',
      87,
      null,
    );
    console.log(`  ✅ Decision written — slot ${result.slot}`);
  } catch (err) {
    console.log(`  ❌ Decision write failed: ${err.message}`);
  }
}

console.log('\n✅ Mesh simulation complete!');
console.log(`${registered.length}/${N_AGENTS} agents registered, mesh formed.`);
