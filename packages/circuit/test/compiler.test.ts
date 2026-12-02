// Ported from TapeForge (tests/core.test.ts): the compiler TapeID builds rule certificates with.
import { test } from "vitest";
import assert from "node:assert/strict";
import { parseExpr, evalExpr } from "../src/expr.js";
import { compileSpec, SpecError, pack, unpack } from "../src/spec.js";
import { forge, checkAgainst, explain, tableOf } from "../src/forge.js";
import { parseNetlistBytes, netlistBytes, minInputs, evalInputBytes, decodeAnswer } from "../src/tapeout.js";
import { evalWord } from "../src/netlist.js";
import { TEMPLATES } from "../src/templates.js";

test("formulas follow the usual precedence and stay integers", () => {
  const e = (s: string, env: Record<string, number> = {}) => evalExpr(parseExpr(s), env);
  assert.equal(e("1 + 2 * 3"), 7);
  assert.equal(e("(1 + 2) * 3"), 9);
  assert.equal(e("a > 2 && b || c", { a: 3, b: 0, c: 1 }), 1);
  assert.equal(e("x ? 5 : y ? 6 : 7", { x: 0, y: 1 }), 6);
  assert.equal(e("7 / 2"), 3);
  assert.equal(e("7 / 0"), 0);
  assert.equal(e("min(3, 1, 2) + max(4, 9) + count(1, 0, 5) + abs(-4)"), 1 + 9 + 2 + 4);
  assert.equal(e("0x0f & 0b101"), 5);
  assert.equal(e("!0 + ~0"), 0);
  assert.throws(() => parseExpr("a +"));
  assert.throws(() => parseExpr("eval(1)"));
  assert.throws(() => parseExpr("a; b"));
});

test("a rule with mistakes is refused with every problem listed", () => {
  try {
    compileSpec({ name: "x", inputs: [{ name: "a", bits: 2 }], outputs: [{ name: "y", bits: 1 }], rules: [{ when: { a: 5, z: 1 }, if: "q > 1", then: { y: 3 } }] });
    assert.fail("should throw");
  } catch (e) {
    assert.ok(e instanceof SpecError);
    assert.equal(e.problems.length, 4);
  }
  assert.throws(() => compileSpec({ name: "big", inputs: [{ name: "a", bits: 9 }, { name: "b", bits: 8 }], outputs: [{ name: "y", bits: 1 }] }), SpecError);
});

test("first matching rule wins; unnamed outputs take otherwise", () => {
  const c = compileSpec({
    name: "t", inputs: [{ name: "a", bits: 2 }, { name: "b", bits: 1 }], outputs: [{ name: "x", bits: 2 }, { name: "y", bits: 1 }],
    rules: [{ when: { a: [2, 3] }, then: { x: 3 } }, { when: { b: 1 }, then: { x: 1, y: 1 } }],
    otherwise: { x: 0, y: 0 }
  });
  const at = (a: number, b: number) => unpack(c.spec.outputs, c.table[pack(c.spec.inputs, { a, b })]);
  assert.deepEqual(at(3, 1), { x: 3, y: 0 });
  assert.deepEqual(at(1, 1), { x: 1, y: 1 });
  assert.deepEqual(at(0, 0), { x: 0, y: 0 });
});

test("every template becomes a circuit proven on every input, and decompiles to the same rule", () => {
  for (const t of TEMPLATES) {
    const f = forge(t.spec);
    const c = compileSpec(t.spec);
    const tab = tableOf(f.netlist);
    for (let w = 0; w < tab.length; w++) assert.equal(tab[w], c.table[w], `${t.id} case ${w}`);
    assert.deepEqual(f.warnings, [], t.id);
    const e = explain(f.netlist, { inputs: t.spec.inputs, outputs: t.spec.outputs });
    assert.deepEqual(e.unusedInputs, [], `${t.id} uses every input`);
    if (e.spec) assert.ok(checkAgainst(forge(e.spec).netlist, t.spec).ok, `${t.id} round trip`);
  }
});

test("the same rule always gives the same bytes", () => {
  const t = TEMPLATES.find((x) => x.id === "credit-tier")!;
  assert.equal(forge(t.spec).bytes, forge(JSON.parse(JSON.stringify(t.spec))).bytes);
});

test("check finds a circuit that doesn't do what it claims, and explain finds what it ignores", () => {
  const claim = { name: "and", inputs: [{ name: "a", bits: 1 }, { name: "b", bits: 1 }], outputs: [{ name: "y", bits: 1 }], formulas: { y: "a && b" } };
  const actual = forge({ ...claim, formulas: { y: "a" } });
  const r = checkAgainst(actual.netlist, claim);
  assert.equal(r.ok, false);
  assert.equal(r.wrong, 1);
  assert.deepEqual(r.examples[0].case, { a: 1, b: 0 });
  assert.deepEqual(explain(actual.netlist, { inputs: claim.inputs, outputs: claim.outputs }).unusedInputs, ["b"]);
});

test("bytes go out and come back unchanged", () => {
  const f = forge(TEMPLATES[0].spec);
  const back = parseNetlistBytes(netlistBytes(f.netlist), f.netlist.nIn, f.netlist.nOut);
  assert.deepEqual(back.gates, f.netlist.gates);
  assert.ok(minInputs(f.bytes) <= f.netlist.nIn);
  assert.throws(() => parseNetlistBytes("0x0100000200000300", 2, 1));
  assert.throws(() => parseNetlistBytes(f.bytes, 1, 1));
});

test("eval input and answer packing", () => {
  assert.equal(evalInputBytes(0x1234, 13), "0x3412");
  assert.equal(decodeAnswer("0x05", 3), 5);
  assert.equal(decodeAnswer("0x010001", 3), 5);
  assert.equal(decodeAnswer("0x3412", 13), 0x1234 & 0x1fff);
});

test("a 16-bit rule compiles and checks", () => {
  const f = forge({ name: "wide", inputs: [{ name: "a", bits: 8 }, { name: "b", bits: 8 }], outputs: [{ name: "gt", bits: 1 }], formulas: { gt: "a > b" } });
  assert.equal(evalWord(f.netlist, pack(f.spec.inputs, { a: 200, b: 100 })), 1);
  assert.equal(evalWord(f.netlist, pack(f.spec.inputs, { a: 100, b: 200 })), 0);
});
