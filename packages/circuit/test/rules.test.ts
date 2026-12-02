import { describe, expect, it } from "vitest";
import { encodeFunctionData, type Hex } from "viem";
import { evalWord } from "../src/netlist.js";
import { amountSteps, judgeTransfers, leftSteps, runSpend, spendCircuit, type RecordTransfer } from "../src/rules.js";
import { checkCertificate, sampleWords } from "../src/certify.js";
import { mintNandTx, tapeoutTx, TRANSISTORS_ABI, type TapeoutReader } from "../src/chain.js";

const PAYEE = "0x1111111111111111111111111111111111111111";
const STRANGER = "0x2222222222222222222222222222222222222222";
const PROCESSOR = "0x6Ac12D578e29D340f178E18eB2C297C7915E011C";
const OWNER = "0x3f665386b41fa15c5cccee983050a236e6a10108";

describe("the spending-guard circuit", () => {
  it("is small, proven, and the same bytes every time", () => {
    const c = spendCircuit();
    expect(c.checked).toBe(true);
    expect(c.netlist.nIn).toBe(10);
    expect(c.netlist.nOut).toBe(2);
    expect(c.stats.gates).toBeLessThanOrEqual(48);
    expect(c.bytes.length).toBe(2 + c.stats.gates * 14);
  });

  it("follows the rule on all 1,024 inputs", () => {
    for (let amount = 0; amount < 16; amount++)
      for (let left = 0; left < 16; left++)
        for (const known of [0, 1] as const)
          for (const human of [0, 1] as const) {
            const got = runSpend({ amount, left_today: left, payee_known: known, human_ok: human });
            const want = amount > left ? "over" : known || human ? "ok" : "ask";
            expect(got.verdict).toBe(want);
          }
  });
});

describe("money to steps", () => {
  it("rounds payments up and what is left down", () => {
    expect(amountSteps(0.01, 10)).toBe(1);
    expect(amountSteps(10, 10)).toBe(1);
    expect(amountSteps(10.01, 10)).toBe(2);
    expect(amountSteps(9999, 10)).toBe(15);
    expect(leftSteps(19.99, 10)).toBe(1);
    expect(leftSteps(-5, 10)).toBe(0);
    expect(leftSteps(0.1 + 0.2, 0.1)).toBe(3);
  });
});

describe("judging a wallet's transfers", () => {
  const day = Date.UTC(2026, 9, 27) / 1000;
  const t = (i: number, to: string, usd: number, at: number): RecordTransfer => ({ txHash: `0x${i.toString(16).padStart(64, "0")}`, logIndex: 0, to, usd, timestamp: at });
  const terms = { unitUsd: 10, dailyBudgetUsd: 100, payees: [PAYEE.toUpperCase().replace("0X", "0x")] };

  it("passes known payees inside the budget, asks about strangers, and flags spending past the budget", () => {
    const record = judgeTransfers(
      [
        t(1, PAYEE, 30, day + 60),
        t(2, STRANGER, 20, day + 120),
        t(3, PAYEE, 40, day + 180),
        t(4, PAYEE, 20, day + 240), // 90 spent before, 10 left: 20 is over
        t(5, PAYEE, 20, day + 86400 + 60), // next UTC day: budget is back
      ],
      terms,
    );
    expect(record.entries.map((e) => e.answer.verdict)).toEqual(["ok", "ask", "ok", "over", "ok"]);
    expect(record.entries[3].spentBeforeUsd).toBe(90);
    expect(record.entries[3].inputs).toEqual({ amount: 2, left_today: 1, payee_known: 1, human_ok: 0 });
    expect(record.summary).toMatchObject({ total: 5, ok: 3, ask: 1, over: 1 });
  });

  it("sorts by time before judging, so input order does not matter", () => {
    const a = judgeTransfers([t(2, PAYEE, 90, day + 2), t(1, PAYEE, 20, day + 1)], terms);
    expect(a.entries.map((e) => e.txHash.slice(-1))).toEqual(["1", "2"]);
    expect(a.entries.map((e) => e.answer.verdict)).toEqual(["ok", "over"]);
  });

  it("is empty for a wallet with no transfers", () => {
    expect(judgeTransfers([], terms).summary).toEqual({ total: 0, ok: 0, ask: 0, over: 0, firstAt: null, lastAt: null });
  });
});

function fakeReader(overrides: Partial<{ bytes: Hex; owner: string; flip: number }> = {}): TapeoutReader {
  const c = spendCircuit();
  return {
    chainId: 56,
    async circuitBytes() { return overrides.bytes ?? c.bytes; },
    async evalWords(_p, _id, words) { return words.map((w) => (w === overrides.flip ? evalWord(c.netlist, w) ^ 1 : evalWord(c.netlist, w))); },
    async ownerOf() { return (overrides.owner ?? OWNER) as Hex; },
    async transistorsOf() { return PAYEE; },
    async prices() { return { transistors: PAYEE, mintPriceWei: 0n, protocolFeeWei: 0n, tapeoutFeeWei: 0n }; },
    async nandBalance() { return 0n; },
    async circuitIdFromTx() { return 7n; },
  };
}

describe("checking a certificate on chain", () => {
  it("accepts the spending-guard circuit owned by the name's owner", async () => {
    const check = await checkCertificate(fakeReader(), { processor: PROCESSOR, circuitId: "7", expectedOwner: OWNER.toUpperCase().replace("0X", "0x") });
    expect(check).toMatchObject({ ok: true, bytesMatch: true, answersMatch: true, ownerMatches: true, answersChecked: 64 });
  });

  it("refuses other bytes, a wrong answer, or another owner", async () => {
    expect((await checkCertificate(fakeReader({ bytes: "0x00000000000000" }), { processor: PROCESSOR, circuitId: "7" })).ok).toBe(false);
    const flip = sampleWords()[5];
    expect((await checkCertificate(fakeReader({ flip }), { processor: PROCESSOR, circuitId: "7" })).problems[0]).toContain(`input ${flip}`);
    const other = await checkCertificate(fakeReader({ owner: STRANGER }), { processor: PROCESSOR, circuitId: "7", expectedOwner: OWNER });
    expect(other.ownerMatches).toBe(false);
    expect(other.ok).toBe(false);
  });
});

describe("unsigned transactions", () => {
  it("buys NAND for amount × price plus one protocol fee", () => {
    const tx = mintNandTx({ chainId: 56, transistors: PAYEE, amount: 50, mintPriceWei: 10n ** 15n, protocolFeeWei: 10n ** 14n });
    expect(tx.value).toBe("50100000000000000"); // 0.0501 BNB, as paid for TapeFly's 50 NAND
    expect(tx.data).toBe(encodeFunctionData({ abi: TRANSISTORS_ABI, functionName: "mint", args: [0n, 50n] }));
  });

  it("tapes out the spending circuit and says how many NAND it burns", () => {
    const c = spendCircuit();
    const tx = tapeoutTx({ chainId: 56, processor: PROCESSOR, netlist: c.netlist, tapeoutFeeWei: 2n * 10n ** 14n });
    expect(tx.nandNeeded).toBe(c.stats.gates);
    expect(tx.value).toBe("200000000000000");
    expect(tx.data.startsWith("0x")).toBe(true);
  });
});
