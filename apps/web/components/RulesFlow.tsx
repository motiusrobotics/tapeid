'use client';

import { useEffect, useMemo, useState } from 'react';
import { RULES_UNITS_USD, RULES_MAX_BUDGET_STEPS, validateRulesCertificate, type RulesCertificate } from '@tapeid/core/browser';
import { formatUnits, type Address, type Hex } from 'viem';
import {
  ApiError,
  fetchName,
  fetchRulesCircuit,
  prepareRulesTransactions,
  type PublicConfig,
  type RulesCircuitData,
} from '@/lib/api';
import { savePendingRules } from '@/lib/cardDraft';
import { circuitIdFromLogs } from '@/lib/rules';
import { WalletError } from '@/lib/wallet';
import { useWallet } from './WalletProvider';

type Phase = 'form' | 'preparing' | 'sending' | 'done' | 'failed';

function okb(wei: bigint): string {
  const whole = wei / 10n ** 18n;
  const frac = (wei % 10n ** 18n).toString().padStart(18, '0').slice(0, 5).replace(/0+$/, '');
  return `${whole}${frac ? `.${frac}` : ''} OKB`;
}

export function RulesFlow({ config, initialName }: { config: PublicConfig; initialName: string }) {
  const wallet = useWallet();
  const [info, setInfo] = useState<RulesCircuitData | null>(null);
  const [infoError, setInfoError] = useState<string | null>(null);
  const [name, setName] = useState(initialName);
  const [owner, setOwner] = useState<string | null>(null);
  const [budget, setBudget] = useState('100');
  const [unit, setUnit] = useState<number>(10);
  const [payees, setPayees] = useState('');
  const [phase, setPhase] = useState<Phase>('form');
  const [progress, setProgress] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [manualId, setManualId] = useState('');
  const [certificate, setCertificate] = useState<RulesCertificate | null>(null);

  useEffect(() => {
    fetchRulesCircuit()
      .then((payload) => setInfo(payload.data))
      .catch(() => setInfoError('The rule service could not be reached just now. Refresh in a moment.'));
  }, []);

  const label = name.trim().toLowerCase().split('.')[0] ?? '';

  useEffect(() => {
    setOwner(null);
    if (!label) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      fetchName(label)
        .then((payload) => !cancelled && setOwner(payload.data.owner ?? null))
        .catch(() => !cancelled && setOwner(null));
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [label]);

  const processor = info?.tapeout?.processor ?? null;
  const terms = useMemo(
    () =>
      validateRulesCertificate({
        template: 'agent-spend',
        chainId: info?.tapeout?.chainId ?? config.chain.chainId,
        processor: processor ?? '0x0000000000000000000000000000000000000000',
        circuitId: '0',
        unitUsd: unit,
        dailyBudgetUsd: Number(budget),
        payees: payees
          .split(/[\s,]+/)
          .map((entry) => entry.trim())
          .filter(Boolean),
      }),
    [info, config.chain.chainId, processor, unit, budget, payees],
  );

  const cost = useMemo(() => {
    const prices = info?.tapeout?.prices;
    if (!prices || !info) return null;
    return {
      nandBem:
        BigInt(info.circuit.gates) * BigInt(prices.mintPriceWei) +
        BigInt(prices.protocolFeeWei),
      tapeoutOkb: BigInt(prices.tapeoutFeeWei),
    };
  }, [info]);

  const isOwner = Boolean(owner && wallet.address && owner.toLowerCase() === wallet.address.toLowerCase());

  function finish(circuitId: string) {
    if (!terms.certificate) return;
    const cert = { ...terms.certificate, circuitId };
    savePendingRules(label, cert);
    setCertificate(cert);
    setPhase('done');
  }

  async function run() {
    setError(null);
    setProgress([]);
    if (!terms.ok || !processor) return;
    try {
      const account = (wallet.address ?? (await wallet.connectWallet())) as Address;
      setPhase('preparing');
      const prepared = await prepareRulesTransactions(account);
      setPhase('sending');
      let circuitId: string | null = null;
      for (const tx of prepared.data.transactions) {
        const what =
          tx.step === 'approve-nand-token'
            ? 'Approving BEM for the NAND purchase'
            : tx.step === 'buy-nand'
              ? 'Buying NAND'
              : 'Taping out the circuit';
        setProgress((prev) => [...prev, `${what}: confirm in your wallet…`]);
        const hash = await wallet.sendPrepared({ chainId: tx.chainId, to: tx.to as Address, data: tx.data as Hex, value: tx.value });
        setProgress((prev) => [...prev, `${what}: sent ${hash.slice(0, 10)}…, waiting for the block…`]);
        const receipt = await wallet.waitForReceipt(hash);
        if (receipt.status !== 'success') throw new WalletError('REVERTED', `${what} failed on chain. Nothing after it was sent.`);
        setProgress((prev) => [...prev, `${what}: done.`]);
        if (tx.step === 'tapeout') circuitId = circuitIdFromLogs(processor, receipt.logs);
      }
      if (circuitId) finish(circuitId);
      else {
        setPhase('failed');
        setError('The tape-out went through, but its circuit id could not be read from the receipt. Find it on the explorer and enter it below.');
      }
    } catch (cause) {
      setPhase('failed');
      setError(cause instanceof WalletError || cause instanceof ApiError ? cause.message : 'It did not go through. Try again.');
    }
  }

  if (infoError) return <div className="notice notice-info">{infoError}</div>;
  if (!info) return <p className="body-2">Reading the circuit…</p>;

  if (phase === 'done' && certificate) {
    return (
      <div className="panel">
        <div className="notice notice-ok">
          Circuit #{certificate.circuitId} is on chain and belongs to your wallet. One step left: publish it on
          the card of <span className="mono">{label}.{config.rootName}</span>.
        </div>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <a className="btn btn-primary" href={`/name/${encodeURIComponent(label)}`}>
            Open the card and publish
          </a>
          {info.bonus?.open ? (
            <a className="btn" href={`/claim?certificate=${encodeURIComponent(certificate.circuitId)}`}>
              Claim your free {info.bonus.units}-letter name
            </a>
          ) : null}
        </div>
        {info.bonus?.open ? (
          <p className="record-sample-label" style={{ color: 'var(--ink-3)' }}>
            Genesis offer: this certificate is worth one {info.bonus.units}-character name, free —{' '}
            {Math.max(0, info.bonus.cap - info.bonus.given).toLocaleString('en-US')} of{' '}
            {info.bonus.cap.toLocaleString('en-US')} left.
          </p>
        ) : null}
        <p className="record-sample-label" style={{ color: 'var(--ink-3)' }}>
          The card editor picks the certificate up automatically in this browser tab. Its value, in case you
          publish from elsewhere:
        </p>
        <pre className="mono-break">{JSON.stringify(certificate, null, 2)}</pre>
      </div>
    );
  }

  return (
    <>
      <div className="panel">
        <h2 className="faq-q" style={{ fontSize: 18 }}>
          The rule
        </h2>
        <p className="body-2" style={{ fontSize: 16 }}>
          {info.circuit.sentence.en}
        </p>
        <dl className="kv">
          <dt>Circuit</dt>
          <dd>
            {info.circuit.gates} NAND gates, {info.circuit.depth} deep, checked on all {info.circuit.cases.toLocaleString('en-US')} cases
          </dd>
          <dt>Cost</dt>
          <dd>
            {cost !== null
              ? `${formatUnits(cost.nandBem, 8)} BEM for ${info.circuit.gates} NAND plus ${okb(cost.tapeoutOkb)} and gas`
              : 'shown once the TapeID processor is live'}
          </dd>
          <dt>Chain</dt>
          <dd>X Layer — the circuit becomes an NFT in the wallet that tapes it out</dd>
          {info.bonus?.open || info.bonus ? (
            <>
              <dt>Genesis offer</dt>
              <dd>
                One free {info.bonus.units}-character name with each certificate, for the first{' '}
                {info.bonus.cap.toLocaleString('en-US')} ({info.bonus.given.toLocaleString('en-US')} given)
              </dd>
            </>
          ) : null}
        </dl>
      </div>

      <div className="panel">
        <h2 className="faq-q" style={{ fontSize: 18 }}>
          Your numbers
        </h2>
        <label className="search-label" htmlFor="rules-name">
          Name
        </label>
        <input id="rules-name" className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="atlas" />
        {label && owner === null ? <p className="record-sample-label">This name is not registered yet.</p> : null}

        <div className="field-row">
          <div>
            <label className="search-label" htmlFor="rules-budget">
              Daily budget (USD)
            </label>
            <input id="rules-budget" className="field" inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value)} />
          </div>
          <div>
            <label className="search-label" htmlFor="rules-unit">
              Counted in steps of
            </label>
            <select id="rules-unit" className="field" value={unit} onChange={(e) => setUnit(Number(e.target.value))}>
              {RULES_UNITS_USD.map((value) => (
                <option key={value} value={value}>
                  ${value} (budget up to ${value * RULES_MAX_BUDGET_STEPS})
                </option>
              ))}
            </select>
          </div>
        </div>

        <label className="search-label" htmlFor="rules-payees">
          Payees the agent may pay without asking (addresses, one per line)
        </label>
        <textarea id="rules-payees" className="field" rows={3} value={payees} onChange={(e) => setPayees(e.target.value)} placeholder="0x…" />

        {!terms.ok ? (
          <div className="notice notice-warn">
            {terms.errors
              .filter((message) => !message.startsWith('rules.processor'))
              .map((message) => message.replace(/^rules\./, ''))
              .join('; ')}
          </div>
        ) : null}

        {!processor ? (
          <div className="notice notice-info">
            Rule certificates open once the TapeID processor is live on TapeOut. You can try your numbers here
            in the meantime.
          </div>
        ) : !wallet.address ? (
          <button type="button" className="btn btn-primary" onClick={() => wallet.connectWallet().catch(() => {})}>
            Connect the wallet that owns the name
          </button>
        ) : !isOwner ? (
          <div className="notice notice-info">
            The connected wallet does not own <span className="mono">{label || '…'}</span>. Tape out from the
            owner&rsquo;s wallet, so the certificate check can match the circuit to the name.
          </div>
        ) : (
          <button
            type="button"
            className="btn btn-primary"
            disabled={!terms.ok || phase === 'preparing' || phase === 'sending'}
            onClick={run}
          >
            {phase === 'preparing' ? 'Preparing…' : phase === 'sending' ? 'Waiting for your wallet…' : 'Buy NAND and tape out'}
          </button>
        )}

        {progress.length ? (
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14 }}>
            {progress.map((line, index) => (
              <li key={index}>{line}</li>
            ))}
          </ul>
        ) : null}
        {error ? <div className="notice notice-error">{error}</div> : null}

        {phase === 'failed' && error?.includes('circuit id') ? (
          <div className="field-row">
            <input className="field" value={manualId} onChange={(e) => setManualId(e.target.value)} placeholder="circuit id" />
            <button type="button" className="btn" disabled={!/^[0-9]+$/.test(manualId)} onClick={() => finish(manualId)}>
              Use this id
            </button>
          </div>
        ) : null}
      </div>
    </>
  );
}
