import type { PublicConfig } from './api';

/**
 * The document a Web2 integrator finds without reading our documentation.
 *
 * The plan in docs/plans/web2-side-2026-09-29.md argues that integrators arrive
 * through the domain. Until an independent deployment exists, this document
 * describes formats and reserved URLs, never live infrastructure.
 *
 * Discovery metadata and deployment status must agree: a configured address
 * cannot be presented alongside a hardcoded not-deployed claim.
 */
export interface WellKnownDocument {
  $comment: string;
  service: string;
  site: string;
  rootEnsName: string;
  api: { base: string; nameLookup: string; namePage: string };
  chain: {
    name: string;
    chainId: number;
    registry: string | null;
    registrar: string | null;
    explorer: string | null;
  };
  gateway: string | null;
  deployment: {
    status: 'not-deployed' | 'testnet-demo' | 'deployed';
    tapeOutIntegrated: boolean;
    anchors: number;
  };
  verification: {
    summary: string;
    steps: Array<{ what: string; how: string }>;
    offlineVerifier: string;
  };
  publishedFields: string;
  notVerified: Array<{ claim: string; why: string }>;
  contact: string;
  legalDisclaimer: { en: string; zh?: string };
}

/**
 * No gateway is configured. Source-project resolver arguments and deployment
 * records are not TapeID infrastructure and must not be republished here.
 */
export const GATEWAY_URL = null;

export function buildWellKnown(config: PublicConfig): WellKnownDocument {
  const site = config.siteUrl.replace(/\/$/, '');
  const configuredContracts = Boolean(config.l2Registry || config.registrar);
  const testnetDemo = configuredContracts && [97, 11155111].includes(config.chain.chainId);
  if (configuredContracts) {
    if (!config.l2Registry || !config.registrar) {
      throw new Error(
        'TapeID discovery metadata requires both a registry and registrar so that an outside party can check the configured contracts.',
      );
    }
    if (config.chain.chainId === 196) {
      return {
        $comment:
          'TapeID X Layer discovery metadata. Contract addresses are project deployments; the service is not independently audited.',
        service: config.productName,
        site,
        rootEnsName: config.rootName,
        api: {
          base: `${site}/v1`,
          nameLookup: `${site}/v1/names/{name}`,
          namePage: `${site}/name/{label}`,
        },
        chain: {
          name: 'X Layer',
          chainId: 196,
          registry: config.l2Registry,
          registrar: config.registrar,
          explorer: config.chain.explorer,
        },
        gateway: GATEWAY_URL,
        deployment: { status: 'deployed', tapeOutIntegrated: true, anchors: 0 },
        verification: {
          summary:
            'TapeID contracts and the configured TapeOut processor are on X Layer mainnet. Every address and transaction can be checked on the linked explorer. The deployment has not been independently audited.',
          steps: [
            {
              what: 'Who owns the name right now',
              how: `cast call ${config.l2Registry} "owner(bytes32)(address)" <node> --rpc-url https://rpc.xlayer.tech  # node = makeNode(baseNode, label)`,
            },
            {
              what: 'That the card you were served is the card on chain',
              how: 'read the tapeid.card text record, recompute the envelope hash, and compare it with the contentHash in the API response',
            },
            {
              what: 'That the evaluated circuit is the one on X Layer',
              how: 'read processor.netlist(circuitId), compare it byte-for-byte, then call processor.eval with the returned input word',
            },
          ],
          offlineVerifier: `${site}/verify`,
        },
        publishedFields:
          'Card fields are per-field opt-in. The API serves only what the owner published; private fields are never written on chain.',
        notVerified: [
          {
            claim: 'the real-world operator behind a name',
            why: 'TapeID does not perform legal identity or business verification.',
          },
          {
            claim: 'an independent security audit',
            why: 'The current deployment has not received an external audit.',
          },
          {
            claim: 'that every wallet enforces the circuit',
            why: 'Enforcement applies only when the payment is signed through the TapeID signer or a supported smart account.',
          },
        ],
        contact: config.supportEmail,
        legalDisclaimer: config.legalDisclaimer,
      };
    }
    if (testnetDemo) {
      return {
        $comment:
          'Functional testnet discovery metadata. These contracts are for product testing and use mock registry and TapeOut adapters; they are not a production or audited deployment.',
        service: config.productName,
        site,
        rootEnsName: config.rootName,
        api: {
          base: `${site}/v1`,
          nameLookup: `${site}/v1/names/{name}`,
          namePage: `${site}/name/{label}`,
        },
        chain: {
          name: config.chain.name,
          chainId: config.chain.chainId,
          registry: config.l2Registry,
          registrar: config.registrar,
          explorer: config.chain.explorer,
        },
        gateway: GATEWAY_URL,
        deployment: { status: 'testnet-demo', tapeOutIntegrated: false, anchors: 0 },
        verification: {
          summary:
            'This is a functional testnet deployment. Every contract address and transaction can be checked on the linked explorer; it is not presented as a production or independently audited service.',
          steps: [
            {
              what: 'Who owns the name right now',
              how: `cast call ${config.l2Registry} "owner(bytes32)(address)" <node> --rpc-url <testnet rpc>  # node = makeNode(baseNode, label)`,
            },
            {
              what: 'That the card you were served is the card on chain',
              how: 'read the text record with key tapeid.card, recompute the content hash, and compare it with the contentHash in the API response',
            },
            {
              what: 'That a package and its circuits were minted together',
              how: 'open the checkout transaction on the testnet explorer and inspect its PackageMinted event and circuit ids',
            },
          ],
          offlineVerifier: `${site}/verify`,
        },
        publishedFields:
          'Card fields are per-field opt-in. The API serves only what the owner published; anything absent was never made public.',
        notVerified: [
          {
            claim: 'the operator behind a name',
            why: 'We do not run identity or business verification. An unverified operator is not a verified one, and nothing here says otherwise.',
          },
          {
            claim: 'an independent verdict',
            why: 'The only verifier today is our own engine, from the same team. Calling that independent would be false.',
          },
          {
            claim: 'a production or audited TapeID deployment',
            why: 'This Sepolia demo uses mock registry and TapeOut contracts so people can test the complete product flow. Production requires the real integrations and an external audit.',
          },
        ],
        contact: config.supportEmail,
        legalDisclaimer: {
          en: 'TapeID is an independent project. This public site currently points to a functional testnet demo, not a production or audited service.',
          zh: 'TapeID 是独立项目。当前网站连接的是功能测试网演示，不是生产环境，也尚未经过独立审计。',
        },
      };
    }
    throw new Error(
      'TapeID discovery metadata cannot describe contracts until a deployment record exists that an outside party can check.',
    );
  }
  return {
    $comment:
      'TapeID discovery metadata for local development. TapeID is not deployed and is not integrated with TapeOut; no source-project deployment is inherited.',
    service: config.productName,
    site,
    rootEnsName: config.rootName,
    api: {
      base: `${site}/v1`,
      nameLookup: `${site}/v1/names/{name}`,
      namePage: `${site}/name/{label}`,
    },
    chain: {
      name: config.chain.name,
      chainId: config.chain.chainId,
      registry: null,
      registrar: null,
      explorer: config.chain.explorer,
    },
    gateway: GATEWAY_URL,
    deployment: { status: 'not-deployed', tapeOutIntegrated: false, anchors: 0 },
    verification: {
      summary:
        'The local format describes how ownership, cards and record anchors could be checked after deployment. These instructions do not assert that TapeID contracts or gateways exist.',
      steps: [
        {
          what: 'Who owns the name right now',
          how: `cast call ${config.l2Registry ?? '<registry>'} "owner(bytes32)(address)" <node> --rpc-url <l2 rpc>  # node = makeNode(baseNode, label)`,
        },
        {
          what: 'That the card you were served is the card on chain',
          how: 'read the text record with key tapeid.card, recompute the content hash, and compare it with the contentHash in the API response',
        },
        {
          what: 'That a batch of records existed at a point in time',
          how: 'read the anchor transaction calldata (tag, merkle root, count, timestamp) and recompute the root over the records you were given',
        },
      ],
      offlineVerifier: `${site}/verify`,
    },
    publishedFields:
      'Card fields are per-field opt-in. The API serves only what the owner published; anything absent was never made public.',
    notVerified: [
      {
        claim: 'the operator behind a name',
        why: 'We do not run identity or business verification. An unverified operator is not a verified one, and nothing here says otherwise.',
      },
      {
        claim: 'an independent verdict',
        why: 'The only verifier today is our own engine, from the same team. Calling that independent would be false.',
      },
      {
        claim: 'a deployed TapeID identity, gateway or record system',
        why: 'TapeID is not deployed, has no inherited anchors and is not integrated with TapeOut. Registry and gateway values remain null until a real deployment is configured.',
      },
    ],
    contact: config.supportEmail,
    legalDisclaimer: config.legalDisclaimer,
  };
}
