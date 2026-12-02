import type { TapeidApi, ToolError, ToolResult } from './tools.js';

interface ApiEnvelope {
  summary?: { zh?: string; en?: string };
  data?: Record<string, unknown>;
  errors?: Array<{ code?: string; message?: string }>;
}

function normalise(payload: ApiEnvelope, fallbackSummary: { zh: string; en: string }): ToolResult {
  const errors: ToolError[] = (payload.errors ?? []).map((error) => ({
    code: error.code ?? 'ERROR',
    message: error.message ?? 'unknown error',
  }));
  return {
    summary: {
      zh: payload.summary?.zh ?? fallbackSummary.zh,
      en: payload.summary?.en ?? fallbackSummary.en,
    },
    data: payload.data ?? {},
    errors,
  };
}

/**
 * Talks to @tapeid/api so the MCP server and the website share one source of
 * truth. Duplicating the rules here would eventually let the two drift.
 */
export function createHttpApi(options: { baseUrl: string; fetchImpl?: typeof fetch }): TapeidApi {
  const baseUrl = options.baseUrl.replace(/\/$/, '');
  const doFetch = options.fetchImpl ?? fetch;

  const request = async (path: string, init?: RequestInit): Promise<ApiEnvelope> => {
    const response = await doFetch(baseUrl + path, {
      ...init,
      headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
    });
    try {
      return (await response.json()) as ApiEnvelope;
    } catch {
      return {
        summary: {
          zh: '名字服务返回了无法解析的内容。',
          en: 'The name service returned something unreadable.',
        },
        errors: [{ code: 'BAD_RESPONSE', message: `HTTP ${response.status}` }],
      };
    }
  };

  return {
    async checkName(name) {
      const payload = await request(`/v1/names/${encodeURIComponent(name)}/available`);
      return normalise(payload, {
        zh: '查到了这个名字的状态。',
        en: 'Here is what I found for that name.',
      });
    },

    async createRequest(input) {
      const payload = await request('/v1/requests', {
        method: 'POST',
        body: JSON.stringify({
          label: input.label,
          requestedFor: input.requestedFor,
          host: input.host,
        }),
      });
      return normalise(payload, {
        zh: '注册请求已创建，需要主人确认。',
        en: 'The registration request is created and needs the owner to confirm.',
      });
    },

    async getRequest(id) {
      const payload = await request(`/v1/requests/${encodeURIComponent(id)}`);
      return normalise(payload, {
        zh: '这是这个注册请求的状态。',
        en: 'Here is the status of that request.',
      });
    },

    async claimName(input) {
      const payload = await request('/v1/names/claim', {
        method: 'POST',
        body: JSON.stringify({
          label: input.label,
          owner: input.owner,
          deadline: input.deadline,
          signature: input.signature,
          via: 'mcp',
          ...(input.certificateCircuitId ? { certificateCircuitId: input.certificateCircuitId } : {}),
        }),
      });
      return normalise(payload, {
        zh: '这个名字已经发到这个钱包了。',
        en: 'The name has been issued to that wallet.',
      });
    },

    async requestPurchaseQuote(input: { label: string; owner: string }) {
      const payload = await request('/v1/names/purchase/quote', {
        method: 'POST',
        body: JSON.stringify({ label: input.label, owner: input.owner }),
      });
      return normalise(payload, {
        zh: '报价拿到了。',
        en: 'Here is the quote.',
      });
    },

    async purchaseName(input: {
      label: string;
      owner: string;
      deadline: number;
      signature: string;
      quoteId: string;
      paymentTxHash: string;
      agentHost?: string | null;
    }) {
      const payload = await request('/v1/names/purchase', {
        method: 'POST',
        body: JSON.stringify({
          label: input.label,
          owner: input.owner,
          deadline: input.deadline,
          signature: input.signature,
          quoteId: input.quoteId,
          paymentTxHash: input.paymentTxHash,
          via: 'mcp',
          agentHost: input.agentHost ?? null,
        }),
      });
      return normalise(payload, {
        zh: '购买已提交。',
        en: 'The purchase was submitted.',
      });
    },

    async publishCard(input) {
      const payload = await request(`/v1/names/${encodeURIComponent(input.label)}/card`, {
        method: 'PUT',
        body: JSON.stringify({
          card: input.card,
          expiration: input.expiration,
          signer: input.signer,
          signature: input.signature,
        }),
      });
      return normalise(payload, {
        zh: '名片已经写到链上了。',
        en: 'The card is on chain.',
      });
    },

    async getProfile(name) {
      const payload = await request(`/v1/names/${encodeURIComponent(name)}`);
      const data = payload.data ?? {};
      return normalise(
        {
          ...payload,
          data: {
            name: data.fullName ?? name,
            owner: data.owner ?? null,
            card: data.card ?? null,
            trackRecord: data.trackRecord ?? null,
          },
        },
        { zh: '这是这个名字的公开信息。', en: 'Here is the public information for that name.' },
      );
    },

    async checkPassport(name) {
      const payload = await request(`/v1/passport/${encodeURIComponent(name)}`);
      return normalise(payload, {
        zh: '这是这本付款护照。',
        en: 'Here is the payment passport.',
      });
    },

    async getRulesCircuit() {
      const payload = await request('/v1/rules');
      return normalise(payload, { zh: '这是规则证书用的电路。', en: 'Here is the rule-certificate circuit.' });
    },

    async prepareRulesTransactions(wallet) {
      const payload = await request('/v1/rules/transactions', {
        method: 'POST',
        body: JSON.stringify({ wallet }),
      });
      return normalise(payload, { zh: '流片交易准备好了。', en: 'The tape-out transactions are ready.' });
    },

    async checkRules(name) {
      const payload = await request(`/v1/rules/${encodeURIComponent(name)}`);
      return normalise(payload, { zh: '这是这个名字的规则证书和战绩。', en: 'Here is the name\u2019s rule certificate and record.' });
    },

    async getPackageTemplates() {
      const payload = await request('/v1/package-templates');
      return normalise(payload, { zh: '这是可加入身份包的电路。', en: 'Here are the circuits available for an identity package.' });
    },

    async getPackage(name) {
      const payload = await request(`/v1/packages/${encodeURIComponent(name)}`);
      return normalise(payload, { zh: '这是这个身份包。', en: 'Here is the identity package.' });
    },

    async evaluatePackage(name, inputs) {
      const payload = await request(`/v1/packages/${encodeURIComponent(name)}/evaluate`, {
        method: 'POST',
        body: JSON.stringify(inputs),
      });
      return normalise(payload, { zh: '身份包已经给出判断。', en: 'The identity package produced a decision.' });
    },

    async interpretPackage(name, instruction) {
      const payload = await request(`/v1/packages/${encodeURIComponent(name)}/interpret`, {
        method: 'POST',
        body: JSON.stringify({ instruction }),
      });
      return normalise(payload, { zh: '这是修改预览，还没有发布。', en: 'Here is the change preview; nothing was published.' });
    },

    async bindPaymentAddress(input) {
      const payload = await request(`/v1/names/${encodeURIComponent(input.label)}/payment-address`, {
        method: 'PUT',
        body: JSON.stringify({
          address: input.address,
          signer: input.signer,
          signature: input.signature,
          expiration: input.expiration,
        }),
      });
      return normalise(payload, {
        zh: '付款地址已经绑定了。',
        en: 'The payment address is bound.',
      });
    },
  };
}
