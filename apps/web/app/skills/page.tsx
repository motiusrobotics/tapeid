import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { fetchConfig } from '@/lib/api';
import { getLocale } from '@/lib/locale-server';
import { localized } from '@/lib/locale';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  return locale === 'zh'
    ? {
        title: 'TapeID Agent Skills',
        description: '让 AI Agent 在 X Layer 上查询、评估和验证 TapeID AI 消费规则。',
      }
    : {
        title: 'TapeID Agent Skills',
        description: 'Installable instructions that let an AI agent inspect, evaluate and verify TapeID spending rules on X Layer.',
      };
}

export default async function SkillsPage() {
  const [config, locale] = await Promise.all([fetchConfig(), getLocale()]);
  const tr = (en: string, zh: string) => localized(locale, en, zh);
  return (
    <div className="page">
      <div className="container">
        <SiteHeader config={config} />
        <main className="skill-hub">
          <section className="skill-hero">
            <div>
              <span className="name-step-kicker">{tr('Agent Skills', 'Agent Skills')}</span>
              <h1>{tr('Give an AI a wallet limit it can verify.', '给 AI 一个能验证的钱包底线。')}</h1>
              <p>
                {tr(
                  'The TapeID Agent Skill packages the X Layer workflow: inspect a name, evaluate its Guard circuit, and refuse to sign when the answer is ask, deny, unproven or unavailable.',
                  'TapeID Agent Skill 把 X Layer 流程打包给 Agent：查询名字、评估 Guard 电路，并在结果为 ask、deny、unproven 或服务不可用时拒绝签名。',
                )}
              </p>
              <div className="skill-actions">
                <a className="btn btn-primary" href="/skills/tapeid-agent.zip" download>
                  {tr('Download skill', '下载 Skill')}
                </a>
                <a className="btn" href="/skills/tapeid-agent/SKILL.md" target="_blank" rel="noreferrer">
                  {tr('Read SKILL.md', '查看 SKILL.md')}
                </a>
                <Link className="btn" href="/llms.txt">
                  llms.txt
                </Link>
              </div>
            </div>
            <aside className="skill-facts">
              <span>tapeid-agent v0.4.0 · X Layer</span>
              <strong>Chain ID 196</strong>
              <p>{tr('Mainnet evaluation. Never place private keys in prompts; paid actions are dry-run until explicitly confirmed.', '主网评估。永远不要把私钥放进聊天；付费动作默认只预览，必须明确确认。')}</p>
            </aside>
          </section>

          <section className="skill-grid">
            <article className="panel">
              <span className="skill-number">01</span>
              <h2>{tr('Install', '安装')}</h2>
              <pre className="skill-code">{`mkdir -p ~/.codex/skills
curl -fsSL ${config.siteUrl}/skills/tapeid-agent.zip -o /tmp/tapeid-agent.zip
unzip -o /tmp/tapeid-agent.zip -d ~/.codex/skills
cd ~/.codex/skills/tapeid-agent
npm install`}</pre>
            </article>
            <article className="panel">
              <span className="skill-number">02</span>
              <h2>{tr('Inspect', '查询')}</h2>
              <pre className="skill-code">{`node scripts/tapeid-agent.mjs config
node scripts/tapeid-agent.mjs inspect richtest
node scripts/tapeid-agent.mjs test richtest`}</pre>
            </article>
            <article className="panel">
              <span className="skill-number">03</span>
              <h2>{tr('Mint safely', '安全铸造')}</h2>
              <pre className="skill-code">{`node scripts/tapeid-agent.mjs mint myagent \\
  --key-file /path/to/wallet.json \\
  --budget 100 --unit 10

# after reviewing the quote:
  --execute --publish`}</pre>
            </article>
          </section>

          <section className="skill-contract">
            <div>
              <span className="name-step-kicker">{tr('Machine discovery', '机器发现')}</span>
              <h2>{tr('One skill, several stable entrypoints', '一个 Skill，多个稳定入口')}</h2>
            </div>
            <div className="skill-links">
              <a href="/.well-known/agent-skills.json"><strong>agent-skills.json</strong><span>{tr('Capabilities and file locations', '能力与文件位置')}</span></a>
              <a href="/llms.txt"><strong>llms.txt</strong><span>{tr('Compact model-facing index', '模型读取的简明索引')}</span></a>
              <a href="/llm.txt"><strong>llm.txt</strong><span>{tr('Compatibility alias', '兼容别名')}</span></a>
              <a href="/ask.txt"><strong>ask.txt</strong><span>{tr('Agent safety rules', 'Agent 安全规则')}</span></a>
              <a href="/guard/richtest/prompt.txt"><strong>guard/&lt;name&gt;</strong><span>{tr('Name-specific payment workflow', '按名字生成的付款流程')}</span></a>
              <a href="/guard/richtest/system.txt"><strong>guard/&lt;name&gt;/system.txt</strong><span>{tr('Install once; users send short requests', '安装一次，用户只发短请求')}</span></a>
            </div>
          </section>

          <section className="skill-warning">
            <strong>{tr('The boundary is explicit.', '边界要说清楚。')}</strong>
            <p>
              {tr(
                'The skill can call the evaluator, but only a signer or supported smart account can enforce the result by refusing to sign on ask, deny, unproven, or error.',
                'Skill 可以调用评估器；但只有签名器或支持的智能账户在 ask、deny、unproven 或报错时拒绝签名，规则才形成强制约束。',
              )}
            </p>
            <p>
              {tr(
                'Install system.txt once. A later request such as “pay 200 USDT to this address” is evaluated against the X Layer circuit before the signer acts.',
                '安装一次 system.txt。之后用户说“给这个地址支付 200 USDT”，签名器会先按 X Layer 电路评估，再决定是否签名。',
              )}
            </p>
          </section>
        </main>
        <SiteFooter config={config} />
      </div>
    </div>
  );
}
