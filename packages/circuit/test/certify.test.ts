import { describe, expect, it } from 'vitest';
import type { Address } from 'viem';
import { checkTemplateCircuit } from '../src/certify.js';
import { forge } from '../src/forge.js';
import { evalWord } from '../src/netlist.js';
import { templateById } from '../src/templates.js';
import type { TapeoutReader } from '../src/chain.js';

const OWNER = '0x1111111111111111111111111111111111111111' as Address;

function reader(templateId: string, owner = OWNER): TapeoutReader {
  const template = templateById(templateId)!;
  const circuit = forge(template.spec, 'gates');
  return {
    chainId: 56,
    async circuitBytes() {
      return circuit.bytes;
    },
    async evalWords(_processor, _id, words) {
      return words.map((word) => evalWord(circuit.netlist, word));
    },
    async ownerOf() {
      return owner;
    },
    async transistorsOf() {
      return '0x2222222222222222222222222222222222222222';
    },
    async prices() {
      return {
        transistors: '0x2222222222222222222222222222222222222222',
        mintPriceWei: 1n,
        protocolFeeWei: 1n,
        tapeoutFeeWei: 1n,
      };
    },
    async nandBalance() {
      return 0n;
    },
    async circuitIdFromTx() {
      return 1n;
    },
  };
}

describe('checkTemplateCircuit', () => {
  it('proves any known template and its owner', async () => {
    const result = await checkTemplateCircuit(reader('predation'), {
      processor: '0x3333333333333333333333333333333333333333',
      circuitId: '9',
      template: 'predation',
      expectedOwner: OWNER,
    });
    expect(result.ok).toBe(true);
    expect(result.answersChecked).toBe(64);
    expect(result.ownerMatches).toBe(true);
  });

  it('refuses a circuit owned by another wallet', async () => {
    const result = await checkTemplateCircuit(
      reader('predation', '0x9999999999999999999999999999999999999999'),
      {
        processor: '0x3333333333333333333333333333333333333333',
        circuitId: '9',
        template: 'predation',
        expectedOwner: OWNER,
      },
    );
    expect(result.ok).toBe(false);
    expect(result.ownerMatches).toBe(false);
  });

  it('refuses an unknown template', async () => {
    const result = await checkTemplateCircuit(reader('predation'), {
      processor: '0x3333333333333333333333333333333333333333',
      circuitId: '9',
      template: 'missing',
    });
    expect(result.ok).toBe(false);
    expect(result.problems[0]).toContain('unknown template');
  });
});
