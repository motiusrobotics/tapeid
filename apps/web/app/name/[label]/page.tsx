import Link from 'next/link';
import { CardEditor } from '@/components/CardEditor';
import { PaymentBindPanel } from '@/components/PaymentBindPanel';
import { PaymentStamps } from '@/components/PaymentStamps';
import { PackagePanel } from '@/components/PackagePanel';
import { PackageGuardPanel } from '@/components/PackageGuardPanel';
import { RulesPanel } from '@/components/RulesPanel';
import { SharePass } from '@/components/SharePass';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { ApiError, fetchConfig, fetchName, type NameData } from '@/lib/api';
import { getLocale } from '@/lib/locale-server';
import { localized } from '@/lib/locale';
import { buildProfileJsonLd, serializeJsonLd } from '@/lib/profileJsonLd';

export async function generateMetadata({ params }: { params: Promise<{ label: string }> }) {
  const { label } = await params;
  const [config, locale] = await Promise.all([fetchConfig(), getLocale()]);
  const decoded = decodeURIComponent(label);
  const title = `${decoded}.${config.rootName}`;
  const image = `/name/${encodeURIComponent(label)}/card.png`;
  // The share image is the passport card, rendered from chain facts at request
  // time — so what a social network previews is what the chain actually says.
  return {
    title,
    description: localized(
      locale,
      `${title} — TapeID name, identity card and verifiable behaviour package.`,
      `${title} — TapeID 名字、身份卡与可验证行为身份包。`,
    ),
    openGraph: { title, images: [{ url: image, width: 600, height: 600 }] },
    twitter: { card: 'summary_large_image', title, images: [image] },
  };
}

export default async function NamePage({ params }: { params: Promise<{ label: string }> }) {
  const [{ label }, config, locale] = await Promise.all([params, fetchConfig(), getLocale()]);
  const decoded = decodeURIComponent(label);
  const tr = (en: string, zh: string) => localized(locale, en, zh);

  if (!config.registrar) {
    return (
      <div className="page">
        <div className="container">
          <SiteHeader config={config} />
          <main className="narrow">
            <h1 className="h2"><span className="mono">{decoded}</span>.{config.rootName}</h1>
            <div className="notice notice-info">
              {tr(
                'This is a proposed name format, not an issued name. TapeID has no owner, card or work history for this label.',
                '这是名字格式预览，不是已发行的名字。这个标签目前没有所有者、身份卡或工作履历。',
              )}
            </div>
            <Link className="btn" href="/docs/start/developers">{tr('Explore the local interface', '查看开发文档')}</Link>
          </main>
          <SiteFooter config={config} />
        </div>
      </div>
    );
  }

  let data: NameData | null = null;
  let unavailable = false;
  try {
    const payload = await fetchName(decoded);
    data = payload.data;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      data = null;
    } else {
      unavailable = true;
    }
  }

  if (unavailable) {
    return (
      <div className="page">
        <div className="container">
          <SiteHeader config={config} expectedChainIds={[config.chain.chainId, 1]} />
          <main className="narrow">
            <h1 className="h2">{decoded}</h1>
            <div className="notice notice-warn">
              {tr(
                'The chain could not be read for this name just now. Refresh in a moment — we do not guess.',
                '暂时无法从链上读取这个名字。请稍后刷新，我们不会猜测结果。',
              )}
            </div>
          </main>
          <SiteFooter config={config} />
        </div>
      </div>
    );
  }

  if (data === null) {
    // A 404 is a real answer: nobody owns this name.
    return (
      <div className="page">
        <div className="container">
          <SiteHeader config={config} />
          <main className="narrow">
            <h1 className="h2">
              <span className="mono">{decoded}</span>.{config.rootName}
            </h1>
            <div className="notice notice-info">{tr('This name has not been registered.', '这个名字尚未注册。')}</div>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <Link className="btn btn-primary" href={`/claim?label=${encodeURIComponent(decoded)}`}>
                {tr('Connect a wallet to claim it', '连接钱包领取名字')}
              </Link>
              <Link className="btn" href="/">
                {tr('Back to the home page', '返回首页')}
              </Link>
            </div>
          </main>
          <SiteFooter config={config} />
        </div>
      </div>
    );
  }

  const explorer = config.chain.explorer;
  // Structured data for crawlers and other machines. It is built from the same
  // published card the page renders, so nothing private can leak into it.
  const jsonLd = serializeJsonLd(buildProfileJsonLd(data, config));

  return (
    <div className="page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
      <div className="container">
        <SiteHeader config={config} />
        <main className="name-shell">
          <section className="name-hero">
            <div className="name-hero-copy">
              <div className="name-page-kicker">
                {tr('Public identity page', '公开身份页')} · {config.chain.name} · chain {config.chain.chainId}
              </div>
              <h1 className="name-title">
                <span className="mono">{decoded}</span>.{config.rootName}
              </h1>
              <p className="name-lede">
                {data.card
                  ? tr(
                      'This name has a public identity card. Below you can see what it does, which rules it carries and where it lives on chain.',
                      '这个名字已经发布了公开身份卡。下面可以看到它是什么、携带了哪些规则，以及链上记录。',
                    )
                  : tr(
                      'The name is already on chain. Its public identity card has not been published yet, so other people and AIs can currently see only the name and its owner.',
                      '这个名字已经上链。身份卡还没有发布，所以其他人和其他 AI 目前只能看到名字和所有者。',
                    )}
              </p>
              <div className="name-status-row">
                <span className="name-status name-status-ok">
                  {tr('Name live on chain', '名字已上链')}
                </span>
                <span className={`name-status ${data.card ? 'name-status-ok' : 'name-status-warn'}`}>
                  {data.card ? tr('Card published', '身份卡已发布') : tr('Card not published', '身份卡未发布')}
                </span>
                <span className="name-status">
                  {data.package?.circuits.length
                    ? tr(`${data.package.circuits.length} circuit(s) public`, `${data.package.circuits.length} 张电路已公开`)
                    : tr('No public circuits', '尚未公开电路')}
                </span>
                {data.socialActivation ? (
                  <span className={`name-status ${data.socialActivation.active ? 'name-status-ok' : 'name-status-warn'}`}>
                    {data.socialActivation.active
                      ? tr(`Active · ${data.socialActivation.xHandle}`, `已激活 · ${data.socialActivation.xHandle}`)
                      : tr('Activation expired after transfer', '转让后激活已失效')}
                  </span>
                ) : null}
              </div>
              <div className="name-owner-line">
                <span>{tr('Owner', '所有者')}</span>
                <strong className="mono">
                  {data.owner && explorer ? (
                    <a href={`${explorer}/address/${data.owner}`} target="_blank" rel="noreferrer">
                      {data.owner}
                    </a>
                  ) : (
                    (data.owner ?? '—')
                  )}
                </strong>
                {data.index ? (
                  <span>
                    {tr('Registered', '注册于')} {new Date(data.index.registeredAt).toISOString().slice(0, 10)}
                  </span>
                ) : null}
              </div>
              {data.genesis ? (
                <p className="name-genesis-note">
                  {tr('Genesis cover', '创世封面')} #{String(data.genesis.number).padStart(4, '0')}
                </p>
              ) : null}
            </div>
            <div className="name-hero-share">
              <SharePass
                label={decoded}
                fullName={data.fullName}
                genesis={data.genesis?.number ?? null}
                siteUrl={config.siteUrl}
                hasCard={Boolean(data.card)}
                circuitCount={data.package?.circuits.length ?? 0}
                chainName={config.chain.chainId === 196 ? 'X Layer' : config.chain.name}
                locale={locale}
              />
            </div>
          </section>

          <section className="name-next-step">
            <div>
              <span className="name-step-kicker">{tr('Next step', '下一步')}</span>
              <h2>
                {data.card
                  ? tr('This identity is ready to use', '这个身份已经可以使用')
                  : tr('Publish the identity card to make it usable', '发布身份卡，让这个名字真正可用')}
              </h2>
              <p>
                {data.card
                  ? tr(
                      'Other people and AIs can now read the published card. The owner can add payment details or update signed parameters below.',
                      '其他人和其他 AI 现在可以读取已发布身份卡。所有者可以在下方补充付款信息，或更新签名参数。',
                    )
                  : tr(
                      'If you just minted a package, you need one owner signature to publish the card. This does not mint again, charge the package price again, or move the Circuit NFT out of your wallet.',
                      '如果你刚铸造了身份包，还需要所有者签名一次才能发布身份卡。不会重新铸造、不会再次收取身份包费用，也不会把 Circuit NFT 转出你的钱包。',
                    )}
              </p>
            </div>
            <a className="btn btn-primary" href="#owner-tools">
              {data.card ? tr('Open owner tools', '打开所有者工具') : tr('Publish the card', '去发布身份卡')}
            </a>
          </section>

          <section className="name-publish-guide" aria-label={tr('What publishing does', '发布身份卡是什么意思')}>
            <div className="name-publish-guide-copy">
              <span className="name-step-kicker">{tr('What publishing means', '发布身份卡是什么意思')}</span>
              <h2>
                {data.card
                  ? tr('Your name now points to your circuits', '现在，这个名字已经公开接上了你的电路')
                  : tr('The NFT is in your wallet. Publishing makes it discoverable.', 'NFT 已经在你的钱包里；发布后，名字页才能找到它。')}
              </h2>
              <p>
                {tr(
                  'A Circuit NFT is the rule machine. The identity card is the public wiring diagram that says which circuit belongs to this name and what it is for.',
                  'Circuit NFT 是真正执行判断的规则机器；身份卡是公开的接线图，说明“这个名字使用哪张电路、这张电路负责什么”。',
                )}
              </p>
            </div>
            <ol className="name-publish-steps">
              <li>
                <span>1</span>
                <div>
                  <strong>{tr('The circuit enters your wallet', '电路进入你的钱包')}</strong>
                  <p>{tr('The NFT proves that you own the rule. Its decision logic cannot be quietly replaced.', 'NFT 证明这张规则归你所有，其中的判断逻辑不能被悄悄替换。')}</p>
                </div>
              </li>
              <li>
                <span>2</span>
                <div>
                  <strong>{tr('You sign the public card', '你用钱包签一次名')}</strong>
                  <p>{tr('You choose which NFT is attached to this name. No second mint and no new NFT charge.', '你选择把哪张 NFT 接到这个名字上。不会重新铸造，也不会再买一张 NFT。')}</p>
                </div>
              </li>
              <li>
                <span>3</span>
                <div>
                  <strong>{tr('People and AIs can find the rule', '其他人和其他 AI 就能找到规则')}</strong>
                  <p>{tr('Looking up the name now returns the circuit reference. The NFT itself still stays in your wallet.', '搜索这个名字就能看到电路引用；NFT 本身仍然留在你的钱包。')}</p>
                </div>
              </li>
            </ol>
            {!data.card ? (
              <p className="name-publish-note">
                {tr(
                  'Without this step, the name is public but the circuit stays private to your browser and wallet. It is not yet usable as this identity’s public rule.',
                  '不发布时，别人只能看到名字；电路引用还停留在你的浏览器和钱包里，因此还不能作为这个名字对外公开的规则。',
                )}
              </p>
            ) : null}
          </section>

          <section className="name-glance" aria-label={tr('Identity summary', '身份摘要')}>
            <article>
              <span>{tr('Ownership', '所有权')}</span>
              <strong>{tr('Verified on chain', '链上已确认')}</strong>
              <p>{tr('The registrar recognises this wallet as the owner.', '注册合约已确认这个钱包是所有者。')}</p>
            </article>
            <article>
              <span>{tr('Identity card', '身份卡')}</span>
              <strong>{data.card ? tr('Published', '已发布') : tr('Waiting for signature', '等待签名')}</strong>
              <p>{tr('The card is the readable public description.', '身份卡是给人和 AI 阅读的公开说明。')}</p>
            </article>
            <article>
              <span>{tr('Rule circuits', '规则电路')}</span>
              <strong>
                {data.package?.circuits.length
                  ? tr(`${data.package.circuits.length} attached`, `${data.package.circuits.length} 张已挂载`)
                  : tr('Not public yet', '尚未公开')}
              </strong>
              <p>{tr('Circuits hold the decision rules; publishing links them to the card.', '电路保存判断规则；发布身份卡会把这些规则关联到公开身份。')}</p>
            </article>
            <article>
              <span>{tr('Work history', '工作履历')}</span>
              <strong>{tr('Not open yet', '尚未开放')}</strong>
              <p>{tr('Future records will only contain evidence that can be checked.', '未来的履历只记录能够被核验的证据。')}</p>
            </article>
          </section>

          <div className="name-section-heading">
            <span>{tr('Public information', '公开信息')}</span>
            <h2>{tr('What this identity tells the world', '这个身份对外说明了什么')}</h2>
            <p>{tr('These sections are visible to anyone. Start with the card; advanced verification details come later.', '下面内容任何人都能看到。先看身份卡即可，较深的核验信息放在后面。')}</p>
          </div>

          <div className="name-public-stack">
          <div className="panel">
            <h2 className="faq-q" style={{ fontSize: 18 }}>
              {tr('Card', '身份卡')}
            </h2>
            {data.card ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {data.card.description ? (
                  <p className="body-2" style={{ fontSize: 16 }}>
                    {data.card.description}
                  </p>
                ) : null}

                <dl className="kv" style={{ gridTemplateColumns: '120px 1fr' }}>
                  {data.card.host ? (
                    <>
                      <dt>{tr('Runs on', '运行于')}</dt>
                      <dd>{data.card.host}</dd>
                    </>
                  ) : null}
                  {data.card.agentId ? (
                    <>
                      <dt>{tr('Agent ID', 'Agent ID')}</dt>
                      <dd className="mono-break">{data.card.agentId}</dd>
                    </>
                  ) : null}
                  {data.card.owner ? (
                    <>
                      <dt>{tr('Owner', '所有者')}</dt>
                      <dd>{data.card.owner}</dd>
                    </>
                  ) : null}
                  {data.card.contact ? (
                    <>
                      <dt>{tr('Contact', '联系方式')}</dt>
                      <dd>{data.card.contact}</dd>
                    </>
                  ) : null}
                  {data.card.payoutAddress ? (
                    <>
                      <dt>{tr('Payout', '收款地址')}</dt>
                      <dd className="mono-break">{data.card.payoutAddress}</dd>
                    </>
                  ) : null}
                </dl>

                {data.card.services?.length ? (
                  <div>
                    <div className="record-sample-label" style={{ color: 'var(--ink-3)' }}>
                      {tr('What it does / how to reach it', '服务内容与调用方式')}
                    </div>
                    <ul style={{ margin: '8px 0 0', padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {data.card.services.map((service) => (
                        <li key={`${service.name}-${service.endpoint}`} style={{ fontSize: 15 }}>
                          <span className="mono">{service.name}</span>
                          {' · '}
                          <a className="mono-break" href={service.endpoint} target="_blank" rel="noreferrer">
                            {service.endpoint}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {data.card.contentHash ? (
                  <p className="record-sample-label" style={{ margin: 0, color: 'var(--ink-3)' }}>
                    {tr('Content hash', '内容哈希')} <span className="mono-break">{data.card.contentHash}</span>
                    <br />
                    {tr('The record lives in a text record on the name registry (key', '记录保存在名字注册合约的文本记录中（键名')}{' '}
                    <span className="mono">tapeid.card</span>
                    {tr('), so anyone can fetch it and recompute this hash for themselves.', '），任何人都可以读取并自行重新计算哈希。')}
                  </p>
                ) : null}
              </div>
            ) : (
              <div className="notice notice-info">
                {tr(
                  'No card has been published. Cards follow the ERC-8004 standard; the owner decides which fields to make public, one at a time, and by default only the name and the address are.',
                  '尚未发布身份卡。身份卡采用 ERC-8004 标准，由所有者逐项决定公开哪些字段；默认只公开名字和地址。',
                )}
              </div>
            )}
          </div>

          <details className="name-advanced">
            <summary>
              <span>{tr('Work history', '工作履历')}</span>
              <small>{tr('Advanced details', '高级信息')}</small>
            </summary>
            {data.trackRecord ? (
              <pre className="mono-break">{JSON.stringify(data.trackRecord, null, 2)}</pre>
            ) : (
              <div className="notice notice-info">
                {tr(
                  'No track record yet. By design a record only holds what evidence can prove: the criteria are registered before the work starts, and the result and the evidence are anchored together so nothing can be quietly edited after the fact.',
                  '暂无工作履历。记录只保存证据能够证明的内容：开工前登记验收标准，完成后把结果和证据一起锚定，事后无法被悄悄修改。',
                )}
                {config.features.trackRecord ? '' : tr(' (Certified records are not open yet.)', '（认证记录尚未开放。）')}
              </div>
            )}
          </details>

          <PackagePanel pack={data.package ?? null} locale={locale} />
          {data.package?.circuits.some((circuit) => circuit.role === 'payment') ? (
            <PackageGuardPanel label={decoded} locale={locale} rules={data.card?.rules ?? null} />
          ) : null}

          {/* Payment stamps (roadmap phase 1). The panel fetches the full
              passport from the browser — the API rate limits per IP, and a
              server-side fetch would spend every visitor's budget on one
              shared address. */}
          <details className="name-advanced">
            <summary>
              <span>{tr('Payment stamps', '付款记录印章')}</span>
              <small>{tr('For readers who want payment evidence', '需要查看付款证据时再展开')}</small>
            </summary>
            <PaymentStamps label={decoded} summary={data.passport ?? null} locale={locale} />
          </details>

          {/* Rule certificate: the owner's published spending rule, checked on
              chain, and the bound wallet's payments judged by it. */}
          <RulesPanel label={decoded} locale={locale} />
          </div>

          {/* Owner tools last, and labelled, so a visitor can stop reading here.
              Everything above this line is what anybody can see; nothing below it
              is usable without the wallet that holds the name. */}
          <section className="name-owner-section" id="owner-tools">
            <div className="name-section-heading name-owner-heading">
              <span>{tr('For the owner', '仅所有者可操作')}</span>
              <h2>{tr('Owner tools', '所有者工具')}</h2>
              <p>
                {tr(
                  'Connect the wallet that owns this name. These controls are hidden from public readers and only the owner signature can make changes.',
                  '请连接拥有这个名字的钱包。这些控制项不会影响普通读者，只有所有者签名才能修改。',
                )}
              </p>
            </div>
            <div className="panel">
              <p className="body-2" style={{ fontSize: 15 }}>
                {tr(
                  'Everything below only works for the wallet that holds this name. If that is not you, the page above is the whole picture — and you can still look the name up from any AI.',
                  '以下功能只对持有这个名字的钱包开放。如果你不是所有者，上面的内容就是完整公开信息；任何 AI 仍然可以查询这个名字。',
                )}
              </p>
            </div>

          <CardEditor
            config={config}
            locale={locale}
            label={decoded}
            fullName={data.fullName}
            ownerAddress={data.owner ?? ''}
            published={data.card}
          />

          <details className="name-advanced name-owner-advanced">
            <summary>
              <span>{tr('Payment address', '付款地址')}</span>
              <small>{tr('Optional: bind the wallet this AI pays from', '可选：绑定这个 AI 实际付款的钱包')}</small>
            </summary>
            <PaymentBindPanel
              config={config}
              locale={locale}
              label={decoded}
              fullName={data.fullName}
              ownerAddress={data.owner ?? ''}
              boundAddress={data.passport?.paymentAddress ?? null}
            />
          </details>
          </section>

          <Link className="btn" href="/">
            {tr('Back to the home page', '返回首页')}
          </Link>
        </main>
        <SiteFooter config={config} />
      </div>
    </div>
  );
}
