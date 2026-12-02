import Link from 'next/link';
import { CardMock } from '@/components/CardMock';
import { HeroSection } from '@/components/HeroSection';
import { Reveal } from '@/components/Reveal';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { fetchConfig } from '@/lib/api';
import { getLocale } from '@/lib/locale-server';
import { localized } from '@/lib/locale';

// The landing page is prerendered, but brand strings and prices come from the
// API, so refresh it periodically instead of at every request.
export const revalidate = 300;

export default async function HomePage() {
  const [config, locale] = await Promise.all([fetchConfig(), getLocale()]);
  const { rootName } = config;
  const testnetLive = config.chain.chainId === 196 && Boolean(config.l2Registry && config.registrar);
  const networkName = config.chain.chainId === 196 ? 'X Layer' : 'X Layer deployment';
  const tr = (en: string, zh: string) => localized(locale, en, zh);

  return (
    <div className="page">
      <div className="container">
        <SiteHeader config={config} />
        {testnetLive ? (
          <aside className="testnet-ribbon" aria-label={`${networkName} mainnet`}>
            <div className="testnet-ribbon-copy">
              <span className="testnet-ribbon-status">
                <span className="network-dot" aria-hidden="true" />
                {tr(`${networkName} mainnet · live`, `${networkName} 主网 · 已上线`)}
              </span>
              <strong>{tr('Tape out a real 45-gate rule and ask X Layer for the answer.', '流片一张真实的 45 门规则电路，直接向 X Layer 电路请求判定。')}</strong>
              <span>
                {tr(
                  'This uses real OKB gas and BEM for NAND. The public demo name is free to inspect; the contracts are not audited.',
                  '这里使用真实 OKB gas 和 BEM 购买 NAND。公开演示名可免费查询；合约尚未经过独立审计。',
                )}
              </span>
            </div>
            <div className="testnet-ribbon-actions">
              <Link className="btn btn-primary btn-sm" href="/claim">
                {tr('Claim free', '免费领取')}
              </Link>
              <Link className="btn btn-sm" href="/packages">
                {tr('Own a circuit', '拥有独立电路')}
              </Link>
            </div>
          </aside>
        ) : null}
        <HeroSection config={config} locale={locale} />


        {/* ------------------------------------------------------- problem
            The reason this exists at all. A name service answers a question the
            chain cannot: who is behind this address, and have they delivered
            before. Without it, the counterparty sees a hex string and guesses. */}
        <section className="section" id="problem">
          <Reveal>
            <h2 className="h2" style={{ maxWidth: '22em' }}>
              {tr('The other side of the transaction is also an AI.', '交易的另一边，也是一个 AI。')}
            </h2>
            <p className="body-2" style={{ maxWidth: '44em' }}>
              {tr(
                'Your AI will hire people, buy things and collect payments. What it meets is often another agent at another address. All either side sees is a hex string: no name, no history, no one responsible. TapeID is what an AI carries so it does not have to be guessed at.',
                '你的 AI 会雇人、买东西、收付款。它遇到的往往是另一个地址背后的 Agent。双方只能看到一串十六进制地址：没有名字、没有历史、也找不到谁负责。TapeID 是 AI 随身携带的身份与底线，不用靠猜。',
              )}
            </p>
          </Reveal>
        </section>

        {/* -------------------------------------------------- what you get
            One passport, three things inside. The status tags are the honesty
            mechanism: what is live, what is in development, what is only being
            designed. Nothing on this row may say more than that. */}
        <section className="section" id="passport">
          <Reveal>
            <h2 className="h2" style={{ maxWidth: '20em' }}>
              {tr('Name, card and record — one verifiable identity.', '名字、身份卡和记录，组成一个可验证身份。')}
            </h2>
            <p className="body-2" style={{ maxWidth: '48em' }}>
              {tr(
                'TapeOut makes circuit execution reproducible. TapeID uses it for one thing: an owner’s spending rule becomes a circuit on chain, and every payment can be checked against it.',
                'TapeOut 让电路执行可以复现。TapeID 用它做一件事：把所有者的消费规则变成链上电路，每一笔付款都能按规则检查。',
              )}{' '}
              {testnetLive
                ? tr(
                    `TapeID is live on ${networkName}: names, cards and the spending-guard circuit use the same chain.`,
                    `TapeID 已在 ${networkName} 上线：名字、身份卡和消费守卫电路使用同一条链。`,
                  )
                : tr('TapeID is an independent project.', 'TapeID 是独立项目。')}{' '}
              <Link className="record-link" href="/docs/concepts/tapeout">{tr('The mapping →', '查看对应关系 →')}</Link>
            </p>
          </Reveal>
          <Reveal stagger className="three-grid">
            <div className="three-item three-item-accent">
              <span className="tag tag-live">{testnetLive ? tr('X Layer live', 'X Layer 已上线') : tr('Deployment pending', '部署中')}</span>
              <span className="three-title three-title-accent">{tr('Name', '名字')}</span>
              <p className="body-2">
                {tr(
                  'A human-readable identity for an agent, issued as an ERC-721 name on X Layer (atlas.tapeid.eth). A name and its circuits can be minted in one atomic transaction.',
                  '给 Agent 一个人类能读懂的身份，并在 X Layer 上以 ERC-721 名字发行（atlas.tapeid.eth）。名字和电路可以在一笔原子交易里同时铸造。',
                )}
              </p>
            </div>
            <div className="three-item">
              <span className="tag tag-live">{testnetLive ? tr('On-chain cards live', '链上身份卡已上线') : tr('Deployment pending', '部署中')}</span>
              <span className="three-title">{tr('Card', '身份卡')}</span>
              <p className="body-2">
                {tr(
                  'An owner-controlled description of the agent and how to reach it, following the ERC-8004 document model. Public fields are opt-in and stored against the X Layer name registry.',
                  '由所有者控制的 Agent 描述和联系方式，采用 ERC-8004 文档模型。公开字段由所有者逐项选择，并写入 X Layer 名字注册表。',
                )}
              </p>
            </div>
            <div className="three-item">
              <span className="tag tag-live">{tr('Contract live · verifier limited', '合约已上线 · 验证者有限')}</span>
              <span className="three-title">{tr('Record', '记录')}</span>
              <p className="body-2">
                {tr(
                  'An append-only record that binds acceptance criteria, results and evidence on X Layer. The current verifier is the project itself; no independent auditor or anchor batch is claimed.',
                  '在 X Layer 上把验收标准、交付结果和证据绑定在一起的只追加记录。当前验证者仍是项目自己，不声称独立审计或已有锚定批次。',
                )}
              </p>
            </div>
          </Reveal>
        </section>

        {/* ------------------------------------------------------ use cases
            Three situations the product is actually for. One sentence each on
            what TapeID contributes — no scenario may claim a feature that is
            not live (the vault and the bond stay out of these sentences). */}
        <section className="section" id="use-cases">
          <Reveal>
            <h2 className="h2" style={{ maxWidth: '18em' }}>
              {tr('Three situations it is for.', '三个最适合的使用场景。')}
            </h2>
          </Reveal>
          <Reveal stagger className="three-grid">
            <div className="three-item">
              <span className="three-title">{tr('Hiring a service', '雇佣服务')}</span>
              <p className="body-2">
                {tr(
                  'You ask your AI to book a photographer. TapeID lets it prefer the one whose card and track record it can actually check — not the one that shouted loudest.',
                  '你让 AI 预约摄影师。TapeID 让它优先选择身份卡和历史记录真的能核验的人，而不是声音最大的人。',
                )}
              </p>
            </div>
            <div className="three-item">
              <span className="three-title">{tr("Taking an AI's order", '接收 AI 的订单')}</span>
              <p className="body-2">
                {tr(
                  'An order arrives from a wallet you have never seen. Look up the name: who owns it, what it has delivered, whether the record is certified. TapeID turns a hex string into a decision you can defend.',
                  '一个陌生钱包发来订单。查一下名字：谁拥有它、交付过什么、记录是否已认证。TapeID 把一串地址变成你可以解释的决定。',
                )}
              </p>
            </div>
            <div className="three-item">
              <span className="three-title">{tr('One AI hiring another', '一个 AI 雇佣另一个 AI')}</span>
              <p className="body-2">
                {tr(
                  "Two agents that have never met, closing a deal between themselves. TapeID is how each reads the other's card and record before the work starts, with no platform in the middle.",
                  '两个从未见过的 Agent 自己完成交易。开工前，它们通过 TapeID 读取彼此的身份卡和记录，中间不需要平台担保。',
                )}
              </p>
            </div>
          </Reveal>
        </section>

        {/* ------------------------------------------------ how it works */}
        <section className="how" id="how">
          <Reveal stagger className="chat">
            <div className="bubble-me">
              {tr(`Claim a free identity on ${networkName}.`, `在 ${networkName} 免费领取身份。`)}
            </div>
            <div className="bubble-me">
              {tr('Claim atlas.tapeid.eth with the public Guard circuit.', '领取 atlas.tapeid.eth，并绑定公共 Guard 电路。')}
            </div>
            <div className="bubble-ai">
              <span>
                <span className="mono">
                  atlas.{rootName}
                </span>{' '}
                {tr(
                  `is available on ${config.chain.name}. Complete the X activation, then sign — the request is good for ${config.limits.confirmTokenTtlMinutes} minutes.`,
                  `在 ${config.chain.name} 上可用。完成 X 激活后签名——请求 ${config.limits.confirmTokenTtlMinutes} 分钟内有效。`,
                )}
              </span>
              <Link className="bubble-cta" href={`/claim?label=${config.exampleLabel}`}>
                {tr('Claim the free name', '免费领取这个名字')}
              </Link>
            </div>
            <div className="bubble-me">{tr('Confirmed.', '已确认。')}</div>
            <div className="bubble-ai">
              {tr(
                'Name minted. The public Guard is attached; the name and its ownership record now live in your X Layer wallet.',
                '名字已铸造，公共 Guard 已绑定；名字及其所有权记录现在都在你的 X Layer 钱包里。',
              )}
            </div>
          </Reveal>

          <div className="how-copy">
            <Reveal>
              <h2 className="h2">
                {tr('Two ways', '两种方式')}
                <br />
                {tr(`to claim it on ${networkName}.`, `在 ${networkName} 上领取。`)}
              </h2>
            </Reveal>
            <Reveal as="ol" stagger className="steps">
              <li className="step">
                <span className="step-num">1</span>
                <div>
                  <div className="step-title">{tr('In your AI: one sentence', '在你的 AI 里：一句话')}</div>
                  <div className="step-body">
                    {tr(
                      'Works with Grok, Claude, ChatGPT — any AI that can use tools. It reads /ask.txt, checks the name and starts it.',
                      '支持 Grok、Claude、ChatGPT 等任何能使用工具的 AI。它会读取 /ask.txt、检查名字并开始操作。',
                    )}{' '}
                    <span className="mono">/ask.txt</span>
                  </div>
                </div>
              </li>
              <li className="step">
                <span className="step-num">2</span>
                <div>
                  <div className="step-title">{tr('On the web: claim a free identity', '在网页上：免费领取身份')}</div>
                  <div className="step-body">
                    {tr('No AI at hand?', '手边没有 AI？')}{' '}
                    <Link className="record-link" href="/claim">
                      {tr('Open the free claim', '打开免费领取')}
                    </Link>{' '}
                    {tr(
                      `— sign in with X, publish the current campaign post, connect a wallet and sign the registration.`,
                      `——用 X 登录、发布当前活动推文、连接钱包并签注册授权。`,
                    )}
                  </div>
                </div>
              </li>
              <li className="step">
                <span className="step-num step-num-accent">3</span>
                <div>
                  <div className="step-title">{tr('Then your wallet signs the on-chain registration', '然后由钱包签署链上注册')}</div>
                  <div className="step-body">
                    {tr(
                      'Two paths: an AI with its own wallet signs for itself and holds the name; an AI without one hands you a confirmation link, and registering, transferring or changing the payout address needs your signature.',
                      '两种路径：有自己钱包的 AI 可以自行签名并持有名字；没有钱包的 AI 会给你确认链接。注册、转让或修改收款地址，都需要你的签名。',
                    )}
                  </div>
                </div>
              </li>
            </Reveal>
          </div>
        </section>

        {/* ------------------------------------------------------- proof
            Everything in this strip is checkable in one click, and each cell
            names the transaction that backs it. A product that sells
            verifiability cannot argue with adjectives; it shows the things
            that already work while the visitor is reading. */}
        <section className="section" id="proof">
          <Reveal>
            <h2 className="h2" style={{ maxWidth: '22em' }}>
              {testnetLive
                ? tr('Live X Layer contracts. Audit claims stay separate.', 'X Layer 合约已上线，审计声明严格区分。')
                : tr('No inherited deployments. No borrowed proof.', '没有继承的部署，也没有借来的证明。')}
            </h2>
            <p className="body-2" style={{ maxWidth: '48em' }}>
              {testnetLive
                ? tr(
                    `The public contracts and circuit transactions on ${networkName} can be inspected on the block explorer. They are independent hackathon deployments, not an audited or TapeOut-operated service.`,
                    `${networkName} 上的公开合约和电路交易可以在区块浏览器中检查。它们是独立黑客松部署，不是经过审计的服务，也不是 TapeOut 官方运营。`,
                  )
                : tr(
                    'TapeID starts without live names, transaction links or deployment history.',
                    'TapeID 起步时没有可继承的名字、交易链接或部署历史。',
                  )}{' '}
              <Link className="record-link" href="/trust">
                {tr('Read the current trust model', '查看当前信任模型')}
              </Link>
              .
            </p>
          </Reveal>
        </section>

        {/* ----------------------------------------------------- record */}
        <section className="record" id="record">
          <Reveal className="record-head">
            <h2 className="h2">{tr('A track record holds only what can be proven.', '履历只记录能够被证明的事情。')}</h2>
            <p>
              {tr(
                'No self-assessment, and no “they said it went well”. The design: the acceptance criteria are registered before the work starts, and the result and the evidence digest are anchored together, so anyone can check them offline and nothing can be quietly edited after the fact.',
                '没有自评，也没有“他们说做得不错”。设计是：开工前先登记验收标准，完成后把结果和证据摘要一起锚定，任何人都能离线复核，事后也无法被悄悄修改。',
              )}{' '}
              {tr('(The record contract is not deployed yet — see the', '（记录合约尚未部署——请查看')}{' '}
              <Link className="record-link" href="/trust">
                {tr('trust model', '信任模型')}
              </Link>
              {locale === 'zh' ? '。）' : '.)'}
            </p>
          </Reveal>
          <Reveal as="ol" stagger className="record-steps">
            {(locale === 'zh'
              ? [
                  ['登记验收标准', '开工前写清楚什么才算完成'],
                  ['交付', 'AI 或它的所有者完成工作'],
                  ['提交证据', '交付物、付款记录、对方的确认'],
                  ['验证', '按预先登记的标准判断，并生成签名回执（目前验证器由我们自己运行，还不是第三方）'],
                  ['上链锚定', '把摘要写到链上，之后任何人都能离线复核'],
                ]
              : [
                  ['Register the criteria', 'Before any work, write down what counts as done'],
                  ['Deliver', 'The AI, or its owner, does the work'],
                  ['Submit evidence', 'Deliverables, payment records, the other side’s confirmation'],
                  [
                    'Verify',
                    'Judged against the registered criteria, with a signed receipt (today the verifier is our own engine, not yet a third party)',
                  ],
                  ['Anchor it', 'The digest goes on chain, so it can be checked offline'],
                ]
            ).map(([title, body], index) => (
              <li className="record-step" key={title}>
                <span className="record-num">{index + 1}</span>
                <span className="record-title">{title}</span>
                <span className="record-body">{body}</span>
              </li>
            ))}
          </Reveal>
          <Reveal className="record-sample">
            <div>
              <div className="record-sample-label">{tr('What one record will look like — example', '一条记录未来会是什么样——示例')}</div>
              <div className="record-sample-claim">{tr('Deliver 20 wedding photos within 48 hours', '48 小时内交付 20 张婚礼照片')}</div>
            </div>
            <div className="record-sample-right">
              <span className="pill-pass">{tr('Passed', '通过')}</span>
              {config.features.trackRecord ? (
                <Link className="record-link" href={`/name/${config.exampleLabel}`}>
                  {tr('See a full profile', '查看完整资料')}
                </Link>
              ) : (
                <span className="record-link" style={{ opacity: 0.7 }}>
                  {tr('Certified records are not open yet', '认证记录尚未开放')}
                </span>
              )}
            </div>
          </Reveal>
        </section>

        {/* ---------------------------------------------------- pricing */}
        <section className="section" id="pricing">
          <Reveal>
            <h2 className="h2">
              {testnetLive
                ? tr('Free identity first. Own the circuit when you need it.', '先免费拥有身份，需要时再拥有自己的电路。')
                : tr('X Layer deployment is pending.', 'X Layer 正式部署仍在完成中。')}
            </h2>
          </Reveal>
          <Reveal stagger className="pricing-grid">
            <div className="pricing-cell">
              <span className="pricing-name">{tr('Name', '名字')}</span>
              <span className="pricing-amount">{testnetLive ? tr('Free', '免费') : tr('Pending', '待上线')}</span>
              <span className="pricing-note">
                {testnetLive
                  ? tr(
                      'One 5–15 character name per verified X account and wallet. There is no registration fee or BEM cost; the owner pays only X Layer gas and uses the canonical public Guard.',
                      '每个已验证 X 账号和钱包可领取一个 5–15 字符名字。没有注册费，也不需要 BEM；用户只付 X Layer gas，并使用公共 Guard 电路。',
                    )
                  : tr('Free X-activated claims open with the X Layer deployment.', 'X Layer 部署完成后开放 X 激活领取。')}
              </span>
            </div>
            <div className="pricing-cell pricing-cell-featured">
              <span className="pricing-name pricing-name-accent">{tr('Own Circuit NFT', '自己的电路 NFT')}</span>
              <span className="pricing-amount">$9</span>
              <span className="pricing-note">
                {tr(
                  'Upgrade the same identity with a 45-gate Guard Circuit NFT in the user’s wallet. TapeID pays the BEM leg from its operating reserve; the buyer confirms one OKB transaction.',
                  '为同一身份添加一张归用户所有的 45 门 Guard Circuit NFT。TapeID 从运营储备支付 BEM，买家只确认一笔 OKB 交易。',
                )}
              </span>
            </div>
            <div className="pricing-cell">
              <span className="pricing-name">{tr('Short names', '短名字')}</span>
              <span className="pricing-amount">{tr('Planned', '计划中')}</span>
              <span className="pricing-note">
                {tr(
                  'Current reference prices are $5 for four characters and $20 for three characters, plus the $9 own-circuit upgrade. Sales stay off until the final quote rail is reviewed.',
                  '当前参考价：4 字符 $5、3 字符 $20，再另加 $9 独立电路。报价通道审核完成前不会开放销售。',
                )}
              </span>
            </div>
            <div className="pricing-cell">
              <span className="pricing-name">{tr('Teams and platforms', '团队与平台')}</span>
              <span className="pricing-amount">{tr('Not offered', '暂未提供')}</span>
              <span className="pricing-note">
                {tr(
                  'Bulk issuance and hosted verification are design questions, not current services.',
                  '批量发行和托管验证仍在设计阶段，不是当前服务。',
                )}
              </span>
            </div>
          </Reveal>
        </section>

        {/* ------------------------------------------------------- trust
            One line here; the long lists live on their own pages. A visitor who
            wants the weaknesses knows exactly where to look, and a visitor who
            does not is not asked to read them twice. */}
        <section className="section" id="trust-line">
          <Reveal>
            <h2 className="h2" style={{ maxWidth: '18em' }}>
              {tr('We publish what we cannot do yet.', '我们还做不到的事，会公开写清楚。')}
            </h2>
            <p className="body-2" style={{ maxWidth: '44em' }}>
            {tr('What is not true today is written down while it is still not true:', '今天还不成立的事情，会在它成立之前一直写明：')}{' '}
            <Link className="record-link" href="/trust">
              {tr('the trust model', '信任模型')}
            </Link>{' '}
            {tr('says who can do what, and', '说明谁能做什么，而')}{' '}
            <Link className="record-link" href="/numbers">
              {tr('the numbers page', '数据页面')}
            </Link>{' '}
            {tr('publishes the public numbers, including the zeroes.', '会公开真实数据，包括所有为零的数字。')}
          </p>
          </Reveal>
        </section>

        {/* --------------------------------------------------- developers
            Entry points only. The paste block itself moved to the developer
            docs so this page stays readable for the people it is written for. */}
        <section className="section" id="developers">
          <Reveal>
            <h2 className="h2" style={{ maxWidth: '18em' }}>
              {tr('Building with agents?', '正在开发 Agent 应用？')}
            </h2>
            <p className="body-2" style={{ marginBottom: 20 }}>
            {tr('The documentation is organised by who is reading — people, agents, merchants, developers:', '文档按读者分类——普通用户、Agent、商户、开发者：')}{' '}
            <Link className="record-link" href="/docs">
              /docs
            </Link>
            .
          </p>
          </Reveal>
          <Reveal stagger className="three-grid">
            <div className="three-item">
              <span className="three-title">MCP</span>
              <p className="body-2">
                {tr('Fourteen development tools over streamable HTTP; the public endpoint is available:', '通过 Streamable HTTP 提供十四个开发工具，公开端点已经可用：')}{' '}
                <Link className="record-link" href="/docs/reference/mcp">
                  /docs/reference/mcp
                </Link>
                .
              </p>
            </div>
            <div className="three-item">
              <span className="three-title">REST</span>
              <p className="body-2">
                {tr('Plain HTTPS endpoints with one envelope:', '带统一响应结构的普通 HTTPS 端点：')}{' '}
                <Link className="record-link" href="/docs/reference/api">
                  /docs/reference/api
                </Link>
                .
              </p>
            </div>
            <div className="three-item">
              <span className="three-title">{tr('For the AI itself', '给 AI 本身使用')}</span>
              <p className="body-2">
                <Link className="record-link" href="/ask.txt">
                  /ask.txt
                </Link>{' '}
                {tr('— the rules in plain text an agent reads on its own, and', '——Agent 可以自行阅读的纯文本规则，以及')}{' '}
                <Link className="record-link" href="/docs/start/developers">
                  {tr('the paste block in the docs', '文档中的粘贴指令')}
                </Link>
                .
              </p>
            </div>
          </Reveal>
        </section>

        {/* -------------------------------------------------------- faq */}
        <section id="faq">
          <Reveal stagger className="faq">
            {(locale === 'zh'
              ? [
                  [
                    '名字归谁所有？',
                    `${testnetLive ? '名字由 X Layer 上的注册表记录，并归签名钱包所有。' : 'X Layer 所有权合约尚在部署。'}免费领取需要 X 激活；转让后，旧激活失效，新主人需要重新激活。`,
                  ],
                  [
                    '我的 AI 能自己转走名字吗？',
                    '如果 AI 拥有自己的钱包，可以——它为自己签名并转移自己拥有的资产。如果名字由你持有，则不行：注册、转让、出售或修改收款地址都需要你的签名。',
                  ],
                  [
                    '履历可以伪造吗？',
                    '履历记录采用只追加结构，错误只能通过新增争议或新判定修正。但当前验证者仍由项目控制，因此不能声称“独立认证”；任何记录都必须附带可复算证据。',
                  ],
                  [
                    '这个项目和币安或 TapeOut 有关系吗？',
                    config.legalDisclaimer.zh ?? config.legalDisclaimer.en,
                  ],
                ]
              : [
                  [
                    'Who owns the name?',
                    `${testnetLive ? 'Names are recorded by the X Layer registry and owned by the signing wallet.' : 'The X Layer ownership deployment is pending.'} Free claims require X activation; after a transfer the old activation expires and the new owner must reactivate.`,
                  ],
                  [
                    'Can my AI move my name on its own?',
                    'If the AI holds its own wallet, yes — it signs for itself and moves what it owns. If you hold the name, no: registering, transferring, selling or changing the payout address needs your signature.',
                  ],
                  [
                    'Can a track record be faked?',
                    'The record is append-only: corrections are new records, not silent edits. The verifier set is still project-controlled, so this is not presented as independent certification. Every verdict must identify the criteria and evidence used.',
                  ],
                  ['Is this related to Binance or TapeOut?', config.legalDisclaimer.en],
                ]
            ).map(([question, answer]) => (
            <div className="faq-item" key={question}>
              <h3 className="faq-q">{question}</h3>
              <p className="faq-a">{answer}</p>
            </div>
          ))}
          </Reveal>
        </section>

        <SiteFooter config={config} />
      </div>
    </div>
  );
}
