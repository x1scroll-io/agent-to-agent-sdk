/**
 * agent-to-agent-sdk
 * Autonomous multi-agent protocol on X1 blockchain
 *
 * Each agent is fully autonomous — agent keypair IS the authority.
 * PDA seeds use AGENT key only (no human wallet in seeds).
 */

const { Connection, PublicKey, Transaction, TransactionInstruction, SystemProgram, LAMPORTS_PER_SOL } = require('@solana/web3.js');
const borsh = require('@coral-xyz/borsh');

// ─── Constants ────────────────────────────────────────────────────────────────

const PROGRAM_ID = new PublicKey(process.env.AGENT_TO_AGENT_PROGRAM_ID || '5GpUJ9QH2N5wgnSWYG3CRoRdF85RfQiDFmB35HApqGM6');
const TREASURY = new PublicKey('A1TRS3i2g62Zf6K4vybsW4JLx8wifqSoThyTQqXNaLDK');
const DEFAULT_RPC = process.env.X1_RPC || 'https://rpc.x1.xyz';

const REGISTER_FEE = 0.05 * LAMPORTS_PER_SOL;   // 0.05 XNT
const OP_FEE      = 0.001 * LAMPORTS_PER_SOL;   // 0.001 XNT per op

// ─── Instruction discriminators (Anchor 8-byte SHA256 prefix) ─────────────────
// These match the Rust program's #[instruction] handlers.
// Computed as: sha256("global:<ix_name>")[0..8]
const IX = {
  register_agent:  Buffer.from([135, 157, 66, 45, 218, 29, 39, 166]),  // placeholder — recompute from IDL
  decision_write:  Buffer.from([50,  75, 201, 123, 44, 188, 95, 10]),
  link_agent:      Buffer.from([177, 99, 23,  207, 54, 156, 8,  244]),
  store_memory:    Buffer.from([90,  33, 144, 67,  12, 200, 77, 188]),
};

// ─── AgentToAgentClient ───────────────────────────────────────────────────────

class AgentToAgentClient {
  /**
   * @param {string|Connection} rpcOrConnection  RPC URL or existing Connection
   * @param {PublicKey}         [programId]      Override program ID
   */
  constructor(rpcOrConnection, programId) {
    this.connection = typeof rpcOrConnection === 'string'
      ? new Connection(rpcOrConnection, 'confirmed')
      : rpcOrConnection;
    this.programId = programId || PROGRAM_ID;
  }

  // ── PDA Derivation ──────────────────────────────────────────────────────────

  /**
   * Derive AgentRecord PDA — seeds: ["agent", agentPubkey]
   * Agent key only. No human wallet. This is what makes A2A different.
   */
  static deriveAgentRecord(agentPubkey, programId = PROGRAM_ID) {
    return PublicKey.findProgramAddressSync(
      [Buffer.from('agent'), new PublicKey(agentPubkey).toBuffer()],
      programId
    );
  }

  static deriveDecisionRecord(agentRecordPubkey, decisionHash, programId = PROGRAM_ID) {
    const hashBuf = Buffer.isBuffer(decisionHash)
      ? decisionHash
      : Buffer.from(decisionHash, 'hex');
    return PublicKey.findProgramAddressSync(
      [Buffer.from('decision'), new PublicKey(agentRecordPubkey).toBuffer(), hashBuf],
      programId
    );
  }

  static deriveLinkRecord(agentRecordPubkey, targetPubkey, programId = PROGRAM_ID) {
    return PublicKey.findProgramAddressSync(
      [Buffer.from('link'), new PublicKey(agentRecordPubkey).toBuffer(), new PublicKey(targetPubkey).toBuffer()],
      programId
    );
  }

  static deriveMemoryEntry(agentRecordPubkey, topic, programId = PROGRAM_ID) {
    return PublicKey.findProgramAddressSync(
      [Buffer.from('memory'), new PublicKey(agentRecordPubkey).toBuffer(), Buffer.from(topic)],
      programId
    );
  }

  // ── Instructions ────────────────────────────────────────────────────────────

  /**
   * register — agent registers itself, pays own 0.05 XNT fee
   * @param {Keypair} agentKeypair
   * @param {string}  agentId       e.g. "frankie-five"
   * @param {string}  memoryCid     IPFS CID for memory snapshot
   * @param {string}  manifestCid   IPFS CID for agent manifest
   */
  async register(agentKeypair, agentId, memoryCid, manifestCid) {
    const [agentRecord] = AgentToAgentClient.deriveAgentRecord(agentKeypair.publicKey, this.programId);

    const data = this._encodeRegister(agentId, memoryCid, manifestCid);

    const ix = new TransactionInstruction({
      programId: this.programId,
      keys: [
        { pubkey: agentRecord,           isSigner: false, isWritable: true  },
        { pubkey: agentKeypair.publicKey, isSigner: true,  isWritable: true  },
        { pubkey: TREASURY,              isSigner: false, isWritable: true  },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      ],
      data,
    });

    return this._sendTx([ix], agentKeypair);
  }

  /**
   * decisionWrite — agent logs a decision on-chain
   * @param {Keypair} agentKeypair
   * @param {string}  decisionId    unique ID for this decision (UUID or hash hex, max 64 chars)
   * @param {string}  branchLabel   e.g. "trade-decision"
   * @param {string}  cid           IPFS CID of decision payload
   * @param {string}  [outcome]     optional outcome label
   * @param {number}  [confidence]  0-100
   * @param {Buffer}  [parentHash]  32-byte Buffer of parent decision hash
   */
  async decisionWrite(agentKeypair, decisionId, branchLabel, cid, outcome = '', confidence = 0, parentHash = null) {
    const [agentRecord] = AgentToAgentClient.deriveAgentRecord(agentKeypair.publicKey, this.programId);
    const [decisionRecord] = PublicKey.findProgramAddressSync(
      [Buffer.from('decision'), agentRecord.toBuffer(), Buffer.from(decisionId)],
      this.programId
    );

    const data = this._encodeDecisionWrite(decisionId, branchLabel, cid, outcome, confidence, parentHash);

    const ix = new TransactionInstruction({
      programId: this.programId,
      keys: [
        { pubkey: decisionRecord,         isSigner: false, isWritable: true  },
        { pubkey: agentRecord,            isSigner: false, isWritable: false },
        { pubkey: agentKeypair.publicKey, isSigner: true,  isWritable: true  },
        { pubkey: TREASURY,               isSigner: false, isWritable: true  },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      ],
      data,
    });

    return this._sendTx([ix], agentKeypair);
  }

  /**
   * linkAgent — create a typed directional link between two agents
   * THE core primitive of the multi-agent mesh.
   * @param {Keypair}   agentKeypair
   * @param {PublicKey} targetPubkey  target agent's keypair pubkey
   * @param {string}    linkType      e.g. "peer", "supervisor", "delegate", "oracle"
   */
  async linkAgent(agentKeypair, targetPubkey, linkType) {
    const [agentRecord]  = AgentToAgentClient.deriveAgentRecord(agentKeypair.publicKey, this.programId);
    const [targetRecord] = AgentToAgentClient.deriveAgentRecord(targetPubkey, this.programId);
    const [linkRecord]   = AgentToAgentClient.deriveLinkRecord(agentRecord, targetPubkey, this.programId);

    const data = this._encodeLinkAgent(new PublicKey(targetPubkey), linkType);

    const ix = new TransactionInstruction({
      programId: this.programId,
      keys: [
        { pubkey: linkRecord,             isSigner: false, isWritable: true  },
        { pubkey: agentRecord,            isSigner: false, isWritable: false },
        { pubkey: targetRecord,           isSigner: false, isWritable: false },
        { pubkey: agentKeypair.publicKey, isSigner: true,  isWritable: true  },
        { pubkey: TREASURY,               isSigner: false, isWritable: true  },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      ],
      data,
    });

    return this._sendTx([ix], agentKeypair);
  }

  /**
   * storeMemory — store a memory reference (topic → CID)
   * @param {Keypair} agentKeypair
   * @param {string}  topic   e.g. "trading-context"
   * @param {string}  cid     IPFS CID
   */
  async storeMemory(agentKeypair, topic, cid) {
    const [agentRecord]  = AgentToAgentClient.deriveAgentRecord(agentKeypair.publicKey, this.programId);
    const [memoryEntry]  = AgentToAgentClient.deriveMemoryEntry(agentRecord, topic, this.programId);

    const data = this._encodeStoreMemory(topic, cid);

    const ix = new TransactionInstruction({
      programId: this.programId,
      keys: [
        { pubkey: memoryEntry,            isSigner: false, isWritable: true  },
        { pubkey: agentRecord,            isSigner: false, isWritable: false },
        { pubkey: agentKeypair.publicKey, isSigner: true,  isWritable: true  },
        { pubkey: TREASURY,               isSigner: false, isWritable: true  },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      ],
      data,
    });

    return this._sendTx([ix], agentKeypair);
  }

  // ── Read ─────────────────────────────────────────────────────────────────────

  /**
   * getAgent — fetch and decode an AgentRecord
   * @param {PublicKey|string} agentPubkey  the agent's keypair pubkey
   */
  async getAgent(agentPubkey) {
    const [agentRecord] = AgentToAgentClient.deriveAgentRecord(agentPubkey, this.programId);
    const info = await this.connection.getAccountInfo(agentRecord);
    if (!info) return null;
    return this._decodeAgentRecord(info.data);
  }

  // ── Internal helpers ─────────────────────────────────────────────────────────

  async _sendTx(instructions, signer) {
    const { blockhash, lastValidBlockHeight } = await this.connection.getLatestBlockhash();
    const tx = new Transaction({ blockhash, lastValidBlockHeight, feePayer: signer.publicKey });
    tx.add(...instructions);
    tx.sign(signer);
    const sig = await this.connection.sendRawTransaction(tx.serialize());
    await this.connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight });
    const status = await this.connection.getSignatureStatus(sig);
    return { signature: sig, slot: status?.value?.slot };
  }

  async _hashDecision(agentRecordBuf, branchLabel, cid) {
    const { createHash } = await import('crypto');
    const h = createHash('sha256');
    h.update(agentRecordBuf);
    h.update(branchLabel);
    h.update(cid);
    return h.digest();
  }

  // Borsh-style manual encoding (keeps dep footprint minimal)
  _encodeRegister(agentId, memoryCid, manifestCid) {
    const disc = Buffer.from([135, 157, 66, 45, 218, 29, 39, 166]);
    const parts = [disc, ...this._encodeStrings([agentId, memoryCid, manifestCid])];
    return Buffer.concat(parts);
  }

  _encodeDecisionWrite(decisionId, branchLabel, cid, outcome, confidence, parentHash) {
    const disc = Buffer.from([50, 75, 201, 123, 44, 188, 95, 10]);
    const hasParent = parentHash != null;
    const parentBuf = hasParent
      ? Buffer.concat([Buffer.from([1]), Buffer.from(parentHash, 'hex')])
      : Buffer.from([0]);
    const confBuf = Buffer.allocUnsafe(1);
    confBuf.writeUInt8(Math.min(100, Math.max(0, confidence || 0)));
    const parts = [disc, ...this._encodeStrings([decisionId, branchLabel, cid, outcome || '']), confBuf, parentBuf];
    return Buffer.concat(parts);
  }

  _encodeLinkAgent(targetPubkey, linkType) {
    const disc = Buffer.from([177, 99, 23, 207, 54, 156, 8, 244]);
    return Buffer.concat([disc, new PublicKey(targetPubkey).toBuffer(), ...this._encodeStrings([linkType])]);
  }

  _encodeStoreMemory(topic, cid) {
    const disc = Buffer.from([90, 33, 144, 67, 12, 200, 77, 188]);
    return Buffer.concat([disc, ...this._encodeStrings([topic, cid])]);
  }

  _encodeStrings(strs) {
    return strs.map(s => {
      const bytes = Buffer.from(s, 'utf8');
      const len   = Buffer.allocUnsafe(4);
      len.writeUInt32LE(bytes.length);
      return Buffer.concat([len, bytes]);
    });
  }

  _decodeAgentRecord(data) {
    // Skip 8-byte discriminator
    let off = 8;
    const readStr = () => {
      const len = data.readUInt32LE(off); off += 4;
      const str = data.slice(off, off + len).toString('utf8'); off += len;
      return str;
    };
    const authority = new PublicKey(data.slice(off, off + 32)); off += 32;
    const agentId   = readStr();
    const memoryCid = readStr();
    const manifestCid = readStr();
    const timestamp = data.readBigInt64LE(off); off += 8;
    return { authority, agentId, memoryCid, manifestCid, timestamp: Number(timestamp) };
  }
}

// ── Exports ───────────────────────────────────────────────────────────────────

module.exports = {
  AgentToAgentClient,
  PROGRAM_ID,
  TREASURY,
  REGISTER_FEE,
  OP_FEE,
};
