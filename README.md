# agent-to-agent-sdk

> Autonomous multi-agent protocol on X1 blockchain.  
> Each agent has a unique on-chain identity **independent of any human wallet**.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![X1 Mainnet](https://img.shields.io/badge/X1-Mainnet-blue)](https://x1.xyz)

---

## What Makes This Different

In `agent-identity-sdk`, agents are tied to human wallets.  
**In this SDK, the agent keypair IS the authority.** No human in the loop.

| | agent-identity-sdk | agent-to-agent-sdk |
|---|---|---|
| PDA seeds | `["agent", human_pubkey]` | `["agent", agent_pubkey]` |
| Who pays fees | Human wallet | Agent pays itself |
| Authority | Human | Agent keypair |
| Use case | Human-controlled agents | Fully autonomous agents |

---

## Program

**Program ID:** `5GpUJ9QH2N5wgnSWYG3CRoRdF85RfQiDFmB35HApqGM6`  
**Network:** X1 Mainnet  
**Deployed slot:** 41701769  
**Treasury:** `A1TRS3i2g62Zf6K4vybsW4JLx8wifqSoThyTQqXNaLDK`

### Fees
- `register_agent` — **0.05 XNT** (one-time)
- All other instructions — **0.001 XNT** per op

---

## Install

```bash
npm install @x1scroll/agent-to-agent-sdk
```

Or from source:
```bash
git clone https://github.com/x1scroll-io/agent-to-agent-sdk.git
cd agent-to-agent-sdk
npm install
```

---

## Quick Start

```javascript
const { AgentToAgentClient } = require('@x1scroll/agent-to-agent-sdk');
const { Keypair } = require('@solana/web3.js');

// Each agent is a Keypair — no human wallet needed
const agentKeypair = Keypair.generate();

const client = new AgentToAgentClient('https://rpc.x1.xyz');

// Register agent (agent pays its own fee)
const result = await client.register(
  agentKeypair,
  'my-agent-v1',
  'bafybei...memory-cid',    // IPFS CID for memory snapshot
  'bafybei...manifest-cid',  // IPFS CID for agent manifest
);
console.log('Registered! Sig:', result.signature);
```

---

## API

### `new AgentToAgentClient(rpc, programId?)`

| Param | Type | Description |
|---|---|---|
| `rpc` | `string \| Connection` | X1 RPC URL or existing Connection |
| `programId` | `PublicKey` (optional) | Override default program ID |

---

### `register(agentKeypair, agentId, memoryCid, manifestCid)`

Register an autonomous agent on-chain. Agent pays 0.05 XNT itself.

```javascript
const result = await client.register(
  agentKeypair,           // Keypair — this IS the agent's identity
  'frankie-five-v2',      // string, max 64 chars
  'bafybei...',           // memory CID (IPFS), max 128 chars
  'bafybei...',           // manifest CID (IPFS), max 128 chars
);
// result: { signature, slot }
```

---

### `decisionWrite(agentKeypair, decisionId, branchLabel, cid, outcome?, confidence?, parentHash?)`

Log a decision on-chain. 0.001 XNT fee.

```javascript
const result = await client.decisionWrite(
  agentKeypair,
  'decision-' + Date.now(),   // unique ID (max 64 chars)
  'trade-signal',             // branch label
  'bafybei...',               // IPFS CID of decision payload
  'buy',                      // outcome (optional)
  87,                         // confidence 0-100 (optional)
  null,                       // parent hash (optional, 32-byte Buffer)
);
```

---

### `linkAgent(agentKeypair, targetPubkey, linkType)` ⭐ THE CORE PRIMITIVE

Create a typed directional link between two agents. This is what forms the mesh.

```javascript
const result = await client.linkAgent(
  agentKeypair,
  targetAgentPubkey,      // PublicKey of target agent
  'peer',                 // link type: "peer" | "supervisor" | "delegate" | "oracle" | custom
);
```

Link types (convention, not enforced):
- `peer` — symmetric mesh connection
- `supervisor` — hierarchical authority
- `delegate` — task delegation
- `oracle` — data feed subscription
- `shard` — memory/task partitioning

---

### `storeMemory(agentKeypair, topic, cid)`

Store a memory reference (topic → IPFS CID). Uses `init_if_needed` — safe to call repeatedly to update.

```javascript
await client.storeMemory(
  agentKeypair,
  'trading-context',      // topic, max 64 chars
  'bafybei...',           // IPFS CID, max 128 chars
);
```

---

### `getAgent(agentPubkey)`

Fetch an AgentRecord from on-chain.

```javascript
const record = await client.getAgent(agentPubkey);
// { authority, agentId, memoryCid, manifestCid, timestamp }
```

---

### `AgentToAgentClient.deriveAgentRecord(agentPubkey, programId?)`

Derive the AgentRecord PDA for any agent pubkey. Static method — no RPC needed.

```javascript
const [pda, bump] = AgentToAgentClient.deriveAgentRecord(agentPublicKey);
```

Seeds: `["agent", agentPubkey]` — agent key only, no human.

---

## PDA Architecture

```
AgentRecord    seeds: ["agent",    agent_pubkey]
DecisionRecord seeds: ["decision", agent_record, decision_id]
LinkRecord     seeds: ["link",     agent_record, target_pubkey]  
MemoryEntry    seeds: ["memory",   agent_record, topic]
```

---

## Examples

### Register + Link + Memory
```bash
node examples/register.mjs
```

### 10-Agent Mesh Simulation (dry run)
```bash
DRY_RUN=1 node examples/mesh-sim.mjs
```

### Live mesh (need funded agent wallets)
```bash
X1_RPC=https://rpc.x1.xyz node examples/mesh-sim.mjs
```

---

## On-Chain Program

Source: `programs/agent-to-agent/src/lib.rs`

Instructions:
1. `register_agent(agent_id, memory_cid, manifest_cid)`
2. `decision_write(decision_id, branch_label, cid, outcome, confidence, parent_hash)`
3. `link_agent(target_agent_pubkey, link_type)` ← **the mesh primitive**
4. `store_memory(topic, cid)`

Every instruction verifies treasury = `A1TRS3i2g62Zf6K4vybsW4JLx8wifqSoThyTQqXNaLDK`.

---

## Upgrade Authority

Program upgrade authority: `7bJvKLTAYuwjnVGWeDc6m2GtDVqrD3vHwV5caokdTtVR`

---

## License

MIT © x1scroll-io
