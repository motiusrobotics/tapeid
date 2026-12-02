/* ── certify.ts ─────────────────────────────────────────────────────────────
   Checking a rule certificate against the chain.

   1. The bytes the processor stores for the circuit must equal the bytes of
      the spending-guard circuit, byte for byte. Same bytes, same rule.
   2. The live circuit is asked a fixed set of questions with the free `eval`
      read, and each answer must match the local circuit.
   3. The circuit NFT's owner is reported, so a reader can see it belongs to
      the name's owner.
   --------------------------------------------------------------------------- */
import type { Address } from "viem";
import type { TapeoutReader } from "./chain.js";
import { evalWord } from "./netlist.js";
import { spendCircuit } from "./rules.js";
import { forge } from "./forge.js";
import { templateById } from "./templates.js";

export interface CertificateCheck {
  bytesMatch: boolean;
  /** How many of the questions asked came back with the local answer. */
  answersChecked: number;
  answersMatch: boolean;
  circuitOwner: Address | null;
  /** Null when no expected owner was given or the processor has no ownerOf. */
  ownerMatches: boolean | null;
  ok: boolean;
  problems: string[];
}

/** 64 fixed questions spread over all 1,024 cases, edges included. */
export function sampleWords(): number[] {
  const words = new Set<number>([0, 1023]);
  for (let i = 0; words.size < 64; i++) words.add((i * 331 + 17) % 1024);
  return [...words].sort((a, b) => a - b);
}

export async function checkCertificate(
  reader: TapeoutReader,
  input: { processor: string; circuitId: string; expectedOwner?: string },
): Promise<CertificateCheck> {
  const circuit = spendCircuit();
  const problems: string[] = [];

  let bytesMatch = false;
  try {
    const stored = await reader.circuitBytes(input.processor, input.circuitId);
    bytesMatch = stored.toLowerCase() === circuit.bytes.toLowerCase();
    if (!bytesMatch) problems.push("the circuit on chain is not the spending-guard circuit");
  } catch (error) {
    problems.push(`could not read the circuit: ${error instanceof Error ? error.message : String(error)}`);
  }

  let answersChecked = 0;
  let answersMatch = false;
  if (bytesMatch) {
    try {
      const words = sampleWords();
      const answers = await reader.evalWords(input.processor, input.circuitId, words, circuit.netlist.nIn, circuit.netlist.nOut);
      answersChecked = answers.length;
      const wrong = words.findIndex((w, i) => answers[i] !== evalWord(circuit.netlist, w));
      answersMatch = wrong === -1;
      if (!answersMatch) problems.push(`the circuit answered input ${words[wrong]} differently on chain`);
    } catch (error) {
      problems.push(`could not ask the circuit: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const circuitOwner = await reader.ownerOf(input.processor, input.circuitId);
  const ownerMatches =
    input.expectedOwner && circuitOwner ? circuitOwner.toLowerCase() === input.expectedOwner.toLowerCase() : null;
  if (ownerMatches === false) problems.push("the circuit belongs to a different wallet than the name");

  return { bytesMatch, answersChecked, answersMatch, circuitOwner, ownerMatches, ok: bytesMatch && answersMatch && ownerMatches !== false, problems };
}

/**
 * Verify any known template, not only the spending guard. The bytes must match
 * the compiled template exactly, representative inputs must agree, and the
 * circuit NFT must belong to the expected owner when one is supplied.
 */
export async function checkTemplateCircuit(
  reader: TapeoutReader,
  input: { processor: string; circuitId: string; template: string; expectedOwner?: string },
): Promise<CertificateCheck> {
  const template = templateById(input.template);
  if (!template) {
    return {
      bytesMatch: false,
      answersChecked: 0,
      answersMatch: false,
      circuitOwner: null,
      ownerMatches: null,
      ok: false,
      problems: [`unknown template ${input.template}`],
    };
  }
  const circuit = forge(template.spec, 'gates');
  const problems: string[] = [];
  let bytesMatch = false;
  try {
    const stored = await reader.circuitBytes(input.processor, input.circuitId);
    bytesMatch = stored.toLowerCase() === circuit.bytes.toLowerCase();
    if (!bytesMatch) problems.push(`the circuit on chain is not template ${input.template}`);
  } catch (error) {
    problems.push(`could not read the circuit: ${error instanceof Error ? error.message : String(error)}`);
  }

  let answersChecked = 0;
  let answersMatch = false;
  if (bytesMatch) {
    try {
      const maxWord = 2 ** circuit.netlist.nIn - 1;
      const words = Array.from({ length: 64 }, (_, index) =>
        Math.round((index * maxWord) / 63),
      );
      const answers = await reader.evalWords(
        input.processor,
        input.circuitId,
        words,
        circuit.netlist.nIn,
        circuit.netlist.nOut,
      );
      answersChecked = answers.length;
      const wrong = words.findIndex((word, index) => answers[index] !== evalWord(circuit.netlist, word));
      answersMatch = wrong === -1;
      if (!answersMatch) problems.push(`the circuit answered input ${words[wrong]} differently on chain`);
    } catch (error) {
      problems.push(`could not ask the circuit: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const circuitOwner = await reader.ownerOf(input.processor, input.circuitId);
  const ownerMatches =
    input.expectedOwner && circuitOwner
      ? circuitOwner.toLowerCase() === input.expectedOwner.toLowerCase()
      : null;
  if (ownerMatches === false) problems.push('the circuit belongs to a different wallet than the name');
  return {
    bytesMatch,
    answersChecked,
    answersMatch,
    circuitOwner,
    ownerMatches,
    ok: bytesMatch && answersMatch && ownerMatches !== false,
    problems,
  };
}
