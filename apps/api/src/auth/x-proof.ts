export interface ParsedXPost {
  url: string;
  postId: string;
  authorHandle: string;
}

export interface XPostContent {
  url: string;
  postId: string;
  authorHandle: string;
  text: string;
  quotedPostId: string | null;
  source: 'tweet-result' | 'syndication' | 'oembed' | 'html';
}

export type XProofResult =
  | { ok: true; post: XPostContent }
  | { ok: false; code: string; message: string; attempts?: string[] };

export function normalizeXHandle(value: string): string {
  return value.trim().replace(/^@/, '').toLowerCase();
}

export function parseXPostUrl(raw: string): { ok: true; value: ParsedXPost } | { ok: false; message: string } {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { ok: false, message: 'Paste the full public link to your X post.' };
  }
  if (!['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'].includes(url.hostname.toLowerCase())) {
    return { ok: false, message: 'Only public x.com or twitter.com post links are accepted.' };
  }
  const parts = url.pathname.split('/').filter(Boolean);
  const [handle, marker, postId] = parts;
  if (!handle || marker !== 'status' || !postId || !/^[A-Za-z0-9_]{1,15}$/.test(handle) || !/^\d+$/.test(postId)) {
    return { ok: false, message: 'Use the public /handle/status/123 link, not an /i/ link.' };
  }
  return {
    ok: true,
    value: {
      url: `https://x.com/${handle}/status/${postId}`,
      postId,
      authorHandle: handle.toLowerCase(),
    },
  };
}

export function missingCampaignSignals(
  text: string,
  requirements: { hashtags: string[]; mentions: string[]; text: string[] },
): string[] {
  const normalized = ` ${text.toLowerCase().replace(/\s+/g, ' ')} `;
  const missing: string[] = [];
  for (const hashtag of requirements.hashtags) {
    const value = hashtag.replace(/^#/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (!new RegExp(`(^|[^a-z0-9_])#${value}([^a-z0-9_]|$)`, 'i').test(normalized)) {
      missing.push(hashtag);
    }
  }
  for (const mention of requirements.mentions) {
    const value = mention.replace(/^@/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (!new RegExp(`(^|[^a-z0-9_])@${value}([^a-z0-9_]|$)`, 'i').test(normalized)) {
      missing.push(mention);
    }
  }
  for (const phrase of requirements.text) {
    if (phrase && !normalized.includes(phrase.toLowerCase())) missing.push(phrase);
  }
  return [...new Set(missing)];
}

export async function fetchXPostContent(rawUrl: string): Promise<XProofResult> {
  const parsed = parseXPostUrl(rawUrl);
  if (!parsed.ok) return { ok: false, code: 'INVALID_X_URL', message: parsed.message };

  const attempts: string[] = [];
  const { value } = parsed;

  try {
    attempts.push('tweet-result');
    const response = await fetch(
      `https://cdn.syndication.twimg.com/tweet-result?id=${value.postId}&lang=en&token=tapeid`,
      { signal: AbortSignal.timeout(8_000) },
    );
    if (response.ok) {
      const data = (await response.json()) as {
        text?: string;
        user?: { screen_name?: string };
        quoted_tweet?: { id_str?: string; id?: string };
        quoted_status?: { id_str?: string; id?: string };
        quoted_status_id_str?: string;
      };
      const text = decodeHtml(String(data.text ?? ''));
      const author = normalizeXHandle(data.user?.screen_name ?? '');
      if (text && author) {
        return {
          ok: true,
          post: {
            ...value,
            authorHandle: author,
            text,
            quotedPostId:
              data.quoted_tweet?.id_str ??
              data.quoted_tweet?.id ??
              data.quoted_status?.id_str ??
              data.quoted_status?.id ??
              data.quoted_status_id_str ??
              null,
            source: 'tweet-result',
          },
        };
      }
    }
    attempts.push(`tweet-result_http_${response.status}`);
  } catch (error) {
    attempts.push(`tweet-result_error:${shortError(error)}`);
  }

  try {
    attempts.push('syndication');
    const response = await fetch(
      `https://cdn.syndication.twimg.com/widgets/tweet?id=${value.postId}&lang=en`,
      { signal: AbortSignal.timeout(8_000) },
    );
    if (response.ok) {
      const data = (await response.json()) as {
        text?: string;
        user?: { screen_name?: string };
        quoted_tweet?: { id_str?: string; id?: string };
        quoted_status?: { id_str?: string; id?: string };
        quoted_status_id_str?: string;
      };
      const text = decodeHtml(String(data.text ?? ''));
      const author = normalizeXHandle(data.user?.screen_name ?? '');
      if (text && author) {
        return {
          ok: true,
          post: {
            ...value,
            authorHandle: author,
            text,
            quotedPostId:
              data.quoted_tweet?.id_str ??
              data.quoted_tweet?.id ??
              data.quoted_status?.id_str ??
              data.quoted_status?.id ??
              data.quoted_status_id_str ??
              null,
            source: 'syndication',
          },
        };
      }
    }
    attempts.push(`syndication_http_${response.status}`);
  } catch (error) {
    attempts.push(`syndication_error:${shortError(error)}`);
  }

  try {
    attempts.push('oembed');
    const response = await fetch(
      `https://publish.twitter.com/oembed?omit_script=true&url=${encodeURIComponent(value.url)}`,
      { signal: AbortSignal.timeout(8_000) },
    );
    if (response.ok) {
      const data = (await response.json()) as { html?: string; author_name?: string };
      const html = String(data.html ?? '');
      const text = stripHtml(html);
      const author = extractAuthorHandle(html);
      if (text && author) {
        return {
          ok: true,
          post: {
            ...value,
            authorHandle: author,
            text,
            quotedPostId: null,
            source: 'oembed',
          },
        };
      }
    }
    attempts.push(`oembed_http_${response.status}`);
  } catch (error) {
    attempts.push(`oembed_error:${shortError(error)}`);
  }

  try {
    attempts.push('html');
    const response = await fetch(value.url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(8_000),
      headers: { 'user-agent': 'Mozilla/5.0 TapeIDProof/1.0' },
    });
    if (response.ok) {
      const html = await response.text();
      const description =
        html.match(/<meta\s+property=["']og:description["']\s+content=["']([^"']+)["']/i)?.[1] ??
        html.match(/<meta\s+name=["']description["']\s+content=["']([^"']+)["']/i)?.[1] ??
        '';
      const text = decodeHtml(description);
      const author = extractAuthorHandle(html) ?? authorFromText(text);
      if (text && author) {
        return {
          ok: true,
          post: { ...value, authorHandle: author, text, quotedPostId: null, source: 'html' },
        };
      }
    }
    attempts.push(`html_http_${response.status}`);
  } catch (error) {
    attempts.push(`html_error:${shortError(error)}`);
  }

  return {
    ok: false,
    code: 'X_UNAVAILABLE',
    message: 'The public post could not be read. Make sure it is public and try again.',
    attempts,
  };
}

function shortError(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).slice(0, 100);
}

function stripHtml(value: string): string {
  return decodeHtml(
    value
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  );
}

function extractAuthorHandle(html: string): string | null {
  const href =
    html.match(/https?:\/\/(?:www\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})(?:[/?"'])/i)?.[1] ??
    html.match(/href=["']\/?([A-Za-z0-9_]{1,15})["']/i)?.[1];
  return href ? normalizeXHandle(href) : null;
}

function authorFromText(value: string): string | null {
  const match = value.match(/\(@([A-Za-z0-9_]{1,15})\)/);
  return match ? normalizeXHandle(match[1]) : null;
}

function decodeHtml(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, decimal: string) => String.fromCodePoint(Number(decimal)));
}
