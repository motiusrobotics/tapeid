/* ── chain.ts ───────────────────────────────────────────────────────────────
   TapeOut on X Layer: reading circuits, asking them questions, and preparing
   (never signing) the two transactions a certificate needs.

   Functions used: tapeout(bytes, nIn, nOut) payable, TAPEOUT_FEE, eval(id,
   inputs) (a free read), netlist(id), transistors() on the processor; mint(id,
   amount) payable, mintPrice, protocolFee on its transistor contract (token 0
   is NAND). One NAND is burned per gate when a circuit is taped out. These were
   exercised on X Layer by TapeFly. On X Layer, NAND is priced and charged in
   BEM by the transistor contract; the wallet approves BEM, then mint is called
   with no native value.

   TapeID never holds keys: the transactions come back as data for the owner's
   wallet to sign.
   --------------------------------------------------------------------------- */
import {
  createPublicClient,
  decodeEventLog,
  encodeFunctionData,
  http,
  isAddress,
  parseAbiItem,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import { bsc, bscTestnet, xLayer } from "viem/chains";
import type { Netlist } from "./netlist.js";
import { decodeAnswer, evalInputBytes, netlistBytes } from "./tapeout.js";

export const PROCESSOR_ABI = [
  { type: "function", name: "tapeout", stateMutability: "payable", inputs: [{ name: "nl", type: "bytes" }, { name: "nIn", type: "uint32" }, { name: "nOut", type: "uint32" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "TAPEOUT_FEE", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "eval", stateMutability: "view", inputs: [{ name: "id", type: "uint256" }, { name: "inputs", type: "bytes" }], outputs: [{ type: "bytes" }] },
  { type: "function", name: "netlist", stateMutability: "view", inputs: [{ name: "id", type: "uint256" }], outputs: [{ type: "bytes" }] },
  { type: "function", name: "ownerOf", stateMutability: "view", inputs: [{ name: "id", type: "uint256" }], outputs: [{ type: "address" }] },
  { type: "function", name: "transistors", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
  { type: "function", name: "transferFrom", stateMutability: "nonpayable", inputs: [{ name: "from", type: "address" }, { name: "to", type: "address" }, { name: "tokenId", type: "uint256" }], outputs: [] }
] as const;

export const TRANSISTORS_ABI = [
  { type: "function", name: "mint", stateMutability: "payable", inputs: [{ name: "id", type: "uint256" }, { name: "amount", type: "uint256" }], outputs: [] },
  { type: "function", name: "mintPrice", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "protocolFee", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "account", type: "address" }, { name: "id", type: "uint256" }], outputs: [{ type: "uint256" }] }
] as const;

export const ERC20_ABI = [
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "account", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "allowance", stateMutability: "view", inputs: [{ name: "owner", type: "address" }, { name: "spender", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "approve", stateMutability: "nonpayable", inputs: [{ name: "spender", type: "address" }, { name: "amount", type: "uint256" }], outputs: [{ type: "bool" }] },
] as const;

export const NAND_ID = 0n;
/** The X Layer NAND payment token. It has 8 decimals. */
export const X_LAYER_BEM = "0x60e62efa9405d6873c5deabd4e6cc91c25363952" as Address;

const TRANSFER_EVENT = parseAbiItem("event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)");

export interface UnsignedTx {
  chainId: number;
  to: Address;
  data: Hex;
  /** Wei, as a decimal string. */
  value: string;
  note: string;
}

export interface TapeoutReaderOptions {
  chainId: number;
  rpcUrl?: string;
}

function addr(value: string, what: string): Address {
  if (!isAddress(value)) throw new Error(`${what} "${value}" is not an address`);
  return value as Address;
}

export interface TapeoutReader {
  readonly chainId: number;
  /** The bytes a processor stores for a circuit. */
  circuitBytes(processor: string, id: bigint | string): Promise<Hex>;
  /** Asks the circuit on chain. One multicall per 256 questions. */
  evalWords(processor: string, id: bigint | string, words: number[], nIn: number, nOut: number): Promise<number[]>;
  ownerOf(processor: string, id: bigint | string): Promise<Address | null>;
  transistorsOf(processor: string): Promise<Address>;
  prices(processor: string): Promise<{ transistors: Address; mintPriceWei: bigint; protocolFeeWei: bigint; tapeoutFeeWei: bigint }>;
  nandBalance(transistors: string, owner: string): Promise<bigint>;
  erc20Balance?(token: string, owner: string): Promise<bigint>;
  erc20Allowance?(token: string, owner: string, spender: string): Promise<bigint>;
  /** The circuit id a confirmed tape-out minted, read from its receipt. */
  circuitIdFromTx(processor: string, txHash: Hex): Promise<bigint | null>;
}

export function createTapeoutReader(options: TapeoutReaderOptions): TapeoutReader {
  const known = [bsc, bscTestnet, xLayer].find((c) => c.id === options.chainId);
  const chain = known
    ? { ...known, ...(options.rpcUrl ? { rpcUrls: { default: { http: [options.rpcUrl] } } } : {}) }
    : {
        id: options.chainId,
        name: `chain-${options.chainId}`,
        nativeCurrency:
          options.chainId === 196
            ? { name: "OKB", symbol: "OKB", decimals: 18 }
            : { name: "BNB", symbol: "BNB", decimals: 18 },
        rpcUrls: { default: { http: [options.rpcUrl ?? ""] } },
      };
  // Reads are few; only `eval` sampling batches, and it falls back to single
  // calls where no Multicall3 contract exists (a local node).
  const client = createPublicClient({ chain, transport: http(options.rpcUrl) }) as PublicClient;
  // Multicall3 is used only where its contract really exists (checked once).
  let multicallWorks: boolean | null = known ? null : false;
  const multicallReady = async (): Promise<boolean> => {
    if (multicallWorks !== null) return multicallWorks;
    const at = known?.contracts?.multicall3?.address;
    multicallWorks = at ? ((await client.getCode({ address: at }).catch(() => undefined)) ?? "0x") !== "0x" : false;
    return multicallWorks;
  };

  const reader: TapeoutReader = {
    chainId: options.chainId,

    async circuitBytes(processor, id) {
      const bytes = (await client.readContract({ address: addr(processor, "processor"), abi: PROCESSOR_ABI, functionName: "netlist", args: [BigInt(id)] })) as Hex;
      if (!bytes || bytes === "0x") throw new Error(`circuit ${id} has no stored bytes on that processor`);
      return bytes;
    },

    async evalWords(processor, id, words, nIn, nOut) {
      const p = addr(processor, "processor");
      const answers: number[] = [];
      const one = async (w: number) =>
        decodeAnswer(
          (await client.readContract({ address: p, abi: PROCESSOR_ABI, functionName: "eval", args: [BigInt(id), evalInputBytes(w, nIn)] })) as string,
          nOut,
        );
      for (let start = 0; start < words.length; start += 256) {
        const batch = words.slice(start, start + 256);
        if (await multicallReady()) {
          try {
            const results = await client.multicall({
              allowFailure: true,
              contracts: batch.map((w) => ({ address: p, abi: PROCESSOR_ABI, functionName: "eval" as const, args: [BigInt(id), evalInputBytes(w, nIn)] })),
            });
            results.forEach((r, i) => {
              if (r.status !== "success") throw new Error(`eval failed on input ${batch[i]}: ${String(r.error).split("\n")[0]}`);
              answers.push(decodeAnswer(r.result as string, nOut));
            });
            continue;
          } catch (error) {
            if (String(error).includes("eval failed")) throw error;
            multicallWorks = false;
          }
        }
        for (const w of batch) answers.push(await one(w));
      }
      return answers;
    },

    async ownerOf(processor, id) {
      try {
        return (await client.readContract({ address: addr(processor, "processor"), abi: PROCESSOR_ABI, functionName: "ownerOf", args: [BigInt(id)] })) as Address;
      } catch {
        return null;
      }
    },

    async transistorsOf(processor) {
      return (await client.readContract({ address: addr(processor, "processor"), abi: PROCESSOR_ABI, functionName: "transistors" })) as Address;
    },

    async prices(processor) {
      const p = addr(processor, "processor");
      const transistors = await reader.transistorsOf(p);
      const [mintPriceWei, protocolFeeWei, tapeoutFeeWei] = await Promise.all([
        client.readContract({ address: transistors, abi: TRANSISTORS_ABI, functionName: "mintPrice" }) as Promise<bigint>,
        client.readContract({ address: transistors, abi: TRANSISTORS_ABI, functionName: "protocolFee" }).catch(() => 0n) as Promise<bigint>,
        client.readContract({ address: p, abi: PROCESSOR_ABI, functionName: "TAPEOUT_FEE" }).catch(() => 0n) as Promise<bigint>,
      ]);
      return { transistors, mintPriceWei, protocolFeeWei, tapeoutFeeWei };
    },

    async nandBalance(transistors, owner) {
      return (await client.readContract({ address: addr(transistors, "transistors"), abi: TRANSISTORS_ABI, functionName: "balanceOf", args: [addr(owner, "owner"), NAND_ID] })) as bigint;
    },

    async erc20Balance(token, owner) {
      return (await client.readContract({
        address: addr(token, "token"),
        abi: ERC20_ABI,
        functionName: "balanceOf",
        args: [addr(owner, "owner")],
      })) as bigint;
    },

    async erc20Allowance(token, owner, spender) {
      return (await client.readContract({
        address: addr(token, "token"),
        abi: ERC20_ABI,
        functionName: "allowance",
        args: [addr(owner, "owner"), addr(spender, "spender")],
      })) as bigint;
    },

    async circuitIdFromTx(processor, txHash) {
      const receipt = await client.getTransactionReceipt({ hash: txHash });
      if (receipt.status !== "success") return null;
      const p = processor.toLowerCase();
      for (const log of receipt.logs) {
        if (log.address.toLowerCase() !== p || log.topics.length !== 4) continue;
        try {
          const event = decodeEventLog({ abi: [TRANSFER_EVENT], data: log.data, topics: log.topics });
          if (event.args.from === "0x0000000000000000000000000000000000000000") return event.args.tokenId;
        } catch {
          // not a Transfer
        }
      }
      return null;
    },
  };
  return reader;
}

/**
 * Buy NAND on a processor's transistor contract.
 *
 * X Layer transistor contracts charge BEM through `transferFrom`, so the
 * transaction itself carries no native value. Callers must approve
 * `paymentToken` to the transistor contract first.
 */
export function mintNandTx(input: {
  chainId: number;
  transistors: string;
  amount: number;
  mintPriceWei: bigint;
  protocolFeeWei: bigint;
  paymentToken?: string;
}): UnsignedTx & { nandNeeded: number; paymentToken?: Address; paymentAmountWei: string } {
  if (!Number.isInteger(input.amount) || input.amount <= 0) throw new Error("amount must be a positive whole number");
  const paymentAmountWei = BigInt(input.amount) * input.mintPriceWei + input.protocolFeeWei;
  const paymentToken = input.paymentToken ? addr(input.paymentToken, "payment token") : undefined;
  return {
    chainId: input.chainId,
    to: addr(input.transistors, "transistors"),
    data: encodeFunctionData({ abi: TRANSISTORS_ABI, functionName: "mint", args: [NAND_ID, BigInt(input.amount)] }),
    value: paymentToken ? "0" : paymentAmountWei.toString(),
    paymentToken,
    paymentAmountWei: paymentAmountWei.toString(),
    nandNeeded: input.amount,
    note: paymentToken
      ? `Buys ${input.amount} NAND with ${paymentAmountWei.toString()} base units of the configured ERC-20. Approve that token to the transistor contract first.`
      : `Buys ${input.amount} NAND with native currency. Sign with your own wallet; simulate first.`,
  };
}

/** Approve exactly the token amount a NAND purchase will pull. */
export function approveTokenTx(input: {
  chainId: number;
  token: string;
  spender: string;
  amountWei: bigint;
}): UnsignedTx {
  return {
    chainId: input.chainId,
    to: addr(input.token, "token"),
    data: encodeFunctionData({
      abi: ERC20_ABI,
      functionName: "approve",
      args: [addr(input.spender, "spender"), input.amountWei],
    }),
    value: "0",
    note: `Approves exactly ${input.amountWei.toString()} base units for the NAND purchase.`,
  };
}

/** Tape out a circuit: burns one NAND per gate, pays the tape-out fee. */
export function tapeoutTx(input: { chainId: number; processor: string; netlist: Netlist; tapeoutFeeWei: bigint }): UnsignedTx & { nandNeeded: number } {
  const n = input.netlist;
  return {
    chainId: input.chainId,
    to: addr(input.processor, "processor"),
    data: encodeFunctionData({ abi: PROCESSOR_ABI, functionName: "tapeout", args: [netlistBytes(n), n.nIn, n.nOut] }),
    value: input.tapeoutFeeWei.toString(),
    nandNeeded: n.gates.length,
    note: `Tapes out ${n.gates.length} gates and burns ${n.gates.length} NAND from the signing wallet. The circuit NFT goes to that wallet.`,
  };
}

/**
 * Hand a circuit NFT to someone else (a gift). Assumes the processor's circuits
 * are standard ERC-721 tokens; test one transfer before gifting in bulk.
 */
export function transferCircuitTx(input: { chainId: number; processor: string; from: string; to: string; circuitId: bigint | string }): UnsignedTx {
  return {
    chainId: input.chainId,
    to: addr(input.processor, "processor"),
    data: encodeFunctionData({ abi: PROCESSOR_ABI, functionName: "transferFrom", args: [addr(input.from, "from"), addr(input.to, "to"), BigInt(input.circuitId)] }),
    value: "0",
    note: `Gives circuit #${input.circuitId} to ${input.to}. The certificate check follows the NFT, so it becomes theirs.`,
  };
}
