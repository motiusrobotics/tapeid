'use client';

import { useEffect, useMemo, useState } from 'react';
import type { Address, Hex } from 'viem';
import { encodeFunctionData, formatUnits, parseUnits } from 'viem';
import { namehash, type TapeIDPackage } from '@tapeid/core/browser';
import {
  ApiError,
  fetchName,
  fetchOwnedNames,
  fetchPackageListings,
  type OwnedName,
  type PackageMarketListing,
  type PublicConfig,
} from '@/lib/api';
import { WalletError, hasWallet } from '@/lib/wallet';
import { localized, type Locale } from '@/lib/locale';
import { useWallet } from './WalletProvider';

const MARKET_ABI = [
  {
    type: 'function',
    name: 'listPackage',
    stateMutability: 'payable',
    inputs: [
      { name: 'nameRegistry', type: 'address' },
      { name: 'nameTokenId', type: 'uint256' },
      { name: 'paymentToken', type: 'address' },
      { name: 'price', type: 'uint256' },
      { name: 'expiresAt', type: 'uint64' },
      {
        name: 'circuits',
        type: 'tuple[]',
        components: [
          { name: 'processor', type: 'address' },
          { name: 'circuitId', type: 'uint256' },
        ],
      },
    ],
    outputs: [{ name: 'listingId', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'buyPackage',
    stateMutability: 'payable',
    inputs: [{ name: 'listingId', type: 'uint256' }],
    outputs: [],
  },
] as const;

const APPROVAL_ABI = [
  {
    type: 'function',
    name: 'setApprovalForAll',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'operator', type: 'address' },
      { name: 'approved', type: 'bool' },
    ],
    outputs: [],
  },
] as const;

type Busy = 'listing' | 'buying' | null;

export function PackageMarket({ config, locale }: { config: PublicConfig; locale: Locale }) {
  const wallet = useWallet();
  const tr = (en: string, zh: string) => localized(locale, en, zh);
  const [listings, setListings] = useState<PackageMarketListing[]>([]);
  const [owned, setOwned] = useState<OwnedName[]>([]);
  const [selectedName, setSelectedName] = useState('');
  const [packageView, setPackageView] = useState<TapeIDPackage | null>(null);
  const [price, setPrice] = useState('25');
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const payment = config.payment;
  const market = config.packageMarket;

  async function refresh() {
    try {
      setListings((await fetchPackageListings()).data.listings);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : tr('The market could not be read.', '无法读取市场。'));
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  useEffect(() => {
    if (!wallet.address) {
      setOwned([]);
      setSelectedName('');
      return;
    }
    fetchOwnedNames(wallet.address)
      .then((payload) => setOwned(payload.data.names))
      .catch(() => setOwned([]));
  }, [wallet.address]);

  useEffect(() => {
    if (!selectedName) {
      setPackageView(null);
      return;
    }
    fetchName(selectedName)
      .then((payload) => setPackageView(payload.data.package ?? null))
      .catch(() => setPackageView(null));
  }, [selectedName]);

  const paymentDecimals = payment?.tokenDecimals ?? 18;
  const listable = Boolean(
    market && payment && config.l2Registry && packageView?.circuits.length && selectedName,
  );

  async function ensureMarketApproval(tokenContract: string) {
    if (!market) return;
    const hash = await wallet.sendPrepared({
      chainId: config.chain.chainId,
      to: tokenContract as Address,
      data: encodeFunctionData({
        abi: APPROVAL_ABI,
        functionName: 'setApprovalForAll',
        args: [market as Address, true],
      }),
      value: '0',
    });
    const receipt = await wallet.waitForReceipt(hash);
    if (receipt.status !== 'success') {
      throw new WalletError('REVERTED', tr('One of the package approvals failed. Nothing was listed.', '身份包授权失败，没有上架任何资产。'));
    }
  }

  async function createListing() {
    if (!market || !payment || !packageView || !selectedName) return;
    setBusy('listing');
    setError(null);
    setNotice(null);
    try {
      const owner =
        wallet.address ??
        (hasWallet() ? await wallet.connectWallet() : await wallet.loginWithX());
      if (!owner) throw new WalletError('NO_WALLET', tr('Connect the wallet that owns the package.', '请连接拥有该身份包的钱包。'));
      await wallet.switchTo(config.chain.chainId);

      await ensureMarketApproval(config.l2Registry!);
      for (const processor of new Set(packageView.circuits.map((circuit) => circuit.processor))) {
        await ensureMarketApproval(processor);
      }

      const expiresAt = Math.floor(Date.now() / 1000) + 7 * 24 * 60 * 60;
      const data = encodeFunctionData({
        abi: MARKET_ABI,
        functionName: 'listPackage',
        args: [
          config.l2Registry as Address,
          BigInt(namehash(selectedName)),
          payment.token as Address,
          parseUnits(price, payment.tokenDecimals),
          BigInt(expiresAt),
          packageView.circuits.map((circuit) => ({
            processor: circuit.processor as Address,
            circuitId: BigInt(circuit.circuitId),
          })),
        ],
      });
      const hash = await wallet.sendPrepared({
        chainId: config.chain.chainId,
        to: market as Address,
        data,
        value: '0',
      });
      const receipt = await wallet.waitForReceipt(hash);
      if (receipt.status !== 'success') {
        throw new WalletError('REVERTED', tr('The package was not listed.', '身份包未能上架。'));
      }
      setNotice(tr('The complete package is listed. The name and circuits move together.', '整个身份包已上架。名字和电路会一起转让。'));
      await refresh();
    } catch (cause) {
      setError(
        cause instanceof ApiError || cause instanceof WalletError
          ? cause.message
          : tr('The package could not be listed.', '身份包无法上架。'),
      );
    } finally {
      setBusy(null);
    }
  }

  async function buy(listing: PackageMarketListing) {
    if (!market || !payment) return;
    setBusy('buying');
    setError(null);
    setNotice(null);
    try {
      const buyer =
        wallet.address ??
        (hasWallet() ? await wallet.connectWallet() : await wallet.loginWithX());
      if (!buyer) throw new WalletError('NO_WALLET', tr('Connect a wallet to buy the package.', '请连接钱包来购买身份包。'));
      await wallet.switchTo(config.chain.chainId);
      const amount = BigInt(listing.priceBaseUnits);
      const balance = await wallet.readErc20Balance(listing.paymentToken as Address);
      if (balance !== null && balance < amount) {
        throw new WalletError('INSUFFICIENT', tr('This wallet does not hold enough of the listing payment token.', '这个钱包没有足够的付款测试代币。'));
      }
      const allowance = await wallet.readErc20Allowance(listing.paymentToken as Address, market as Address);
      if (allowance === null || allowance < amount) {
        const approvalHash = await wallet.approveErc20({
          token: listing.paymentToken as Address,
          spender: market as Address,
          amountBaseUnits: amount,
        });
        const approvalReceipt = await wallet.waitForReceipt(approvalHash);
        if (approvalReceipt.status !== 'success') {
          throw new WalletError('REVERTED', tr('The payment approval failed. Nothing was bought.', '付款授权失败，没有购买任何资产。'));
        }
      }

      const hash = await wallet.sendPrepared({
        chainId: config.chain.chainId,
        to: market as Address,
        data: encodeFunctionData({
          abi: MARKET_ABI,
          functionName: 'buyPackage',
          args: [BigInt(listing.id)],
        }),
        value: '0',
      });
      const receipt = await wallet.waitForReceipt(hash);
      if (receipt.status !== 'success') {
        throw new WalletError('REVERTED', tr('The package purchase reverted. Nothing changed hands.', '身份包购买回滚，没有发生转移。'));
      }
      setNotice(
        tr(
          `${listing.fullName ?? `Package #${listing.id}`} now belongs to ${buyer}. Rebind its payment address before guarded use.`,
          `${listing.fullName ?? `身份包 #${listing.id}`} 现在归 ${buyer} 所有。正式用于规则守卫前，请重新绑定付款地址。`,
        ),
      );
      await refresh();
    } catch (cause) {
      setError(
        cause instanceof ApiError || cause instanceof WalletError
          ? cause.message
          : tr('The package could not be bought.', '身份包无法购买。'),
      );
    } finally {
      setBusy(null);
    }
  }

  if (!market) {
    return (
      <div className="notice notice-info">
        {tr(
          'The package market is not configured on this deployment. The atomic transfer contract and tests exist, but no market address is live.',
          '当前部署尚未配置身份包市场。原子转让合约和测试已经存在，但没有可用的市场地址。',
        )}
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {notice ? <div className="notice notice-ok">{notice}</div> : null}
      {error ? <div className="notice notice-error">{error}</div> : null}

      <div className="panel">
        <h2 className="h2" style={{ fontSize: 28 }}>
          {tr('Sell a package', '出售身份包')}
        </h2>
        {!wallet.address ? (
          <button type="button" className="btn btn-primary" onClick={() => void wallet.connectWallet()}>
            {tr('Connect your wallet', '连接钱包')}
          </button>
        ) : (
          <>
            <label className="search-label" htmlFor="market-name">
              {tr('Package', '身份包')}
            </label>
            <select
              id="market-name"
              className="field"
              value={selectedName}
              onChange={(event) => setSelectedName(event.target.value)}
            >
              <option value="">{tr('Choose a name you own', '选择你拥有的名字')}</option>
              {owned.map((entry) => (
                <option key={entry.fullName} value={entry.label}>
                  {entry.fullName}
                </option>
              ))}
            </select>
            {selectedName ? (
              <p className="body-2" style={{ fontSize: 14 }}>
                {packageView?.circuits.length
                  ? tr(
                      `${packageView.circuits.length} circuit(s) will move with the name.`,
                      `${packageView.circuits.length} 张电路会随名字一起转移。`,
                    )
                  : tr('This name has no published package yet.', '这个名字还没有发布身份包。')}
              </p>
            ) : null}
            <label className="search-label" htmlFor="market-price">
              {tr(`Price (${payment?.currency ?? 'USDT'})`, `价格（${payment?.currency ?? 'USDT'}）`)}
            </label>
            <input
              id="market-price"
              className="field"
              inputMode="decimal"
              value={price}
              onChange={(event) => setPrice(event.target.value)}
            />
            <button type="button" className="btn btn-primary" disabled={!listable || busy !== null} onClick={() => void createListing()}>
              {busy === 'listing'
                ? tr('Listing the whole package…', '正在上架整个身份包…')
                : tr('Approve assets and list package', '授权资产并上架身份包')}
            </button>
          </>
        )}
      </div>

      <div className="panel">
        <h2 className="h2" style={{ fontSize: 28 }}>
          {tr('Packages for sale', '在售身份包')}
        </h2>
        {listings.length === 0 ? (
          <div className="notice notice-info">{tr('No active package listings.', '当前没有在售身份包。')}</div>
        ) : (
          <div style={{ display: 'grid', gap: 12 }}>
            {listings.map((listing) => (
              <div key={listing.id} style={{ borderBottom: '1px solid var(--line)', paddingBottom: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                  <div>
                    <strong className="mono">{listing.fullName ?? `Package #${listing.id}`}</strong>
                    <div className="record-sample-label" style={{ color: 'var(--ink-3)' }}>
                      {tr(
                        `${listing.circuits.length} circuits · seller ${listing.seller.slice(0, 8)}…`,
                        `${listing.circuits.length} 张电路 · 卖家 ${listing.seller.slice(0, 8)}…`,
                      )}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <strong>
                      {formatUnits(BigInt(listing.priceBaseUnits), paymentDecimals)} {payment?.currency ?? ''}
                    </strong>
                    <div>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={busy !== null}
                        onClick={() => void buy(listing)}
                      >
                        {busy === 'buying' ? tr('Buying…', '购买中…') : tr('Buy whole package', '购买整个身份包')}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
