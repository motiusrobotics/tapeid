/* ── core/describe.ts ────────────────────────────────────────────────────────
   Rules as short readable lines, in English or Chinese, for the website and
   for reading a rule back to someone before they tape it out.
   --------------------------------------------------------------------------- */
import type { Cond, Rule, Spec } from "./spec.js";

export type Lang = "en" | "zh";

function cond(name: string, c: Cond, lang: Lang): string {
  if (typeof c === "boolean") c = c ? 1 : 0;
  if (typeof c === "number") return `${name} = ${c}`;
  if (Array.isArray(c)) return c[0] === c[1] ? `${name} = ${c[0]}` : `${name} ${lang === "zh" ? "在" : "is"} ${c[0]}–${c[1]}`;
  return `${name} ${lang === "zh" ? "是" : "is one of"} ${c.oneOf.join(lang === "zh" ? "、" : ", ")}`;
}

const assign = (then: Record<string, number | boolean>) =>
  Object.entries(then).map(([k, v]) => `${k} = ${typeof v === "boolean" ? (v ? 1 : 0) : v}`).join(", ");

export function describeRule(r: Rule, lang: Lang): string {
  const parts = Object.entries(r.when ?? {}).map(([k, c]) => cond(k, c, lang));
  if (r.if) parts.push(r.if);
  const when = parts.length ? parts.join(lang === "zh" ? " 并且 " : " and ") : lang === "zh" ? "任何情况" : "always";
  const then = assign(r.then) || (lang === "zh" ? "保持默认" : "keep the defaults");
  return lang === "zh" ? `如果 ${when} → ${then}` : `If ${when} → ${then}`;
}

export function describeSpec(s: Spec, lang: Lang): string[] {
  const lines: string[] = [];
  for (const [k, f] of Object.entries(s.formulas ?? {})) lines.push(`${k} = ${f}`);
  for (const r of s.rules ?? []) lines.push(describeRule(r, lang));
  if (s.otherwise && Object.keys(s.otherwise).length) lines.push(`${lang === "zh" ? "其他情况" : "Otherwise"} → ${assign(s.otherwise)}`);
  return lines;
}
