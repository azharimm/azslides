export const PROVIDER_IDS = [
  "openai",
  "anthropic",
  "google",
  "deepseek",
  "workers-ai",
  "openai-compatible",
] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

export interface ProviderMeta {
  id: ProviderId;
  label: string;
  defaultModel: string | null;
  requiresBaseUrl?: boolean;
  requiresAccountId?: boolean;
}

export const PROVIDERS: ProviderMeta[] = [
  { id: "openai", label: "OpenAI", defaultModel: "gpt-4o-mini" },
  { id: "anthropic", label: "Anthropic", defaultModel: null },
  { id: "google", label: "Google", defaultModel: null },
  { id: "deepseek", label: "DeepSeek", defaultModel: "deepseek-chat" },
  {
    id: "workers-ai",
    label: "Workers AI",
    defaultModel: "@cf/meta/llama-3.1-8b-instruct",
    requiresAccountId: true,
  },
  {
    id: "openai-compatible",
    label: "OpenAI-compatible",
    defaultModel: null,
    requiresBaseUrl: true,
  },
];

export const providerMeta = (id: ProviderId): ProviderMeta =>
  PROVIDERS.find((p) => p.id === id) ?? PROVIDERS[0];

export type ProviderErrorCode =
  | "rejected"
  | "billing"
  | "model"
  | "rate"
  | "timeout"
  | "expired"
  | "config"
  | "invalid";

export class ProviderError extends Error {
  constructor(
    public code: ProviderErrorCode,
    message: string = code,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

export function mapStatusToErrorCode(status: number): ProviderErrorCode {
  if (status === 401 || status === 403) return "rejected";
  if (status === 402) return "billing";
  if (status === 404) return "model";
  if (status === 429) return "rate";
  if (status === 408 || status >= 500) return "timeout";
  if (status === 400) return "model";
  return "timeout";
}

function classify400Body(body: unknown): ProviderErrorCode {
  if (!body || typeof body !== "object") return "model";
  const err = (body as { error?: unknown }).error;
  const src =
    err && typeof err === "object"
      ? (err as Record<string, unknown>)
      : (body as Record<string, unknown>);
  const hint = [src.code, src.type, src.message]
    .filter((v): v is string => typeof v === "string")
    .join(" ")
    .toLowerCase();
  if (/api[_ -]?key|invalid[_ -]?key|unauthori|authenticat/.test(hint)) return "rejected";
  if (/billing|quota|credit|balance|insufficient/.test(hint)) return "billing";
  return "model";
}

export interface ProviderCreds {
  provider: ProviderId;
  apiKey: string;
  model?: string;
  baseUrl?: string;
  accountId?: string;
}

export interface ChatRequest {
  system: string;
  user: string;
  timeoutMs?: number;
  maxTokens?: number;
}

interface WorkersAiBinding {
  run(model: string, inputs: Record<string, unknown>): Promise<unknown>;
}

async function timedFetch(
  fetchFn: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchFn(url, { ...init, signal: controller.signal });
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") throw new ProviderError("timeout");
    throw new ProviderError("timeout");
  } finally {
    clearTimeout(timer);
  }
}

async function expectOk(res: Response): Promise<Response> {
  if (res.ok) return res;
  if (res.status === 400) {
    const body = await res.json().catch(() => null);
    throw new ProviderError(classify400Body(body));
  }
  throw new ProviderError(mapStatusToErrorCode(res.status));
}

export interface ProviderModelOption {
  id: string;
  label?: string;
}

const OPENAI_NON_CHAT_RE =
  /\b(whisper|tts|dall-e|embedding|moderation|sora|realtime|transcribe|babbage|davinci|audio|search)\b/i;

function dedupeModels(items: ProviderModelOption[]): ProviderModelOption[] {
  const seen = new Set<string>();
  const out: ProviderModelOption[] = [];
  for (const item of items) {
    const id = item.id.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, ...(item.label && item.label !== id ? { label: item.label } : {}) });
  }
  return out;
}

function parseOpenAiModelList(body: unknown): ProviderModelOption[] {
  const raw = Array.isArray(body)
    ? body
    : body && typeof body === "object"
      ? ((body as { data?: unknown; models?: unknown }).data ??
        (body as { models?: unknown }).models ??
        [])
      : [];
  if (!Array.isArray(raw)) return [];
  const items: ProviderModelOption[] = [];
  for (const entry of raw) {
    if (typeof entry === "string") {
      items.push({ id: entry });
    } else if (entry && typeof entry === "object") {
      const obj = entry as { id?: unknown; name?: unknown; model?: unknown; label?: unknown };
      const id =
        typeof obj.id === "string"
          ? obj.id
          : typeof obj.model === "string"
            ? obj.model
            : typeof obj.name === "string"
              ? obj.name
              : "";
      const label = typeof obj.label === "string" ? obj.label : undefined;
      if (id) items.push({ id, label });
    }
  }
  return dedupeModels(items);
}

/** Fetch live available model IDs from the selected provider using the user's key. */
export async function listProviderModels(
  creds: Omit<ProviderCreds, "model">,
  options: { fetchFn?: typeof fetch; timeoutMs?: number } = {},
): Promise<ProviderModelOption[]> {
  const fetchFn = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? 15_000;

  if (creds.provider === "anthropic") {
    const res = await timedFetch(
      fetchFn,
      "https://api.anthropic.com/v1/models",
      {
        method: "GET",
        headers: {
          "x-api-key": creds.apiKey,
          "anthropic-version": "2023-06-01",
        },
      },
      timeoutMs,
    );
    await expectOk(res);
    const body = (await res.json().catch(() => ({}))) as {
      data?: { id?: string; display_name?: string }[];
    };
    const models = dedupeModels(
      (body.data ?? [])
        .filter((m): m is { id: string; display_name?: string } => typeof m.id === "string")
        .map((m) => ({ id: m.id, label: m.display_name || m.id })),
    );
    if (!models.length) throw new ProviderError("model", "no_models");
    return models;
  }

  if (creds.provider === "google") {
    const res = await timedFetch(
      fetchFn,
      "https://generativelanguage.googleapis.com/v1beta/models",
      {
        method: "GET",
        headers: { "x-goog-api-key": creds.apiKey },
      },
      timeoutMs,
    );
    await expectOk(res);
    const body = (await res.json().catch(() => ({}))) as {
      models?: {
        name?: string;
        displayName?: string;
        supportedGenerationMethods?: string[];
      }[];
    };
    const models = dedupeModels(
      (body.models ?? [])
        .filter(
          (m): m is { name: string; displayName?: string; supportedGenerationMethods?: string[] } =>
            typeof m.name === "string" &&
            (!m.supportedGenerationMethods ||
              m.supportedGenerationMethods.includes("generateContent")),
        )
        .map((m) => {
          const id = m.name.replace(/^models\//, "");
          return { id, label: m.displayName || id };
        }),
    );
    if (!models.length) throw new ProviderError("model", "no_models");
    return models;
  }

  if (creds.provider === "workers-ai" && !creds.baseUrl?.trim()) {
    if (!creds.accountId?.trim()) throw new ProviderError("config", "account_id_required");
    const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(creds.accountId.trim())}/ai/models/search?task=Text%20Generation`;
    const res = await timedFetch(
      fetchFn,
      url,
      {
        method: "GET",
        headers: { authorization: `Bearer ${creds.apiKey}` },
      },
      timeoutMs,
    );
    await expectOk(res);
    const body = (await res.json().catch(() => ({}))) as { result?: { name?: string }[] };
    const models = dedupeModels(
      (body.result ?? [])
        .filter((m): m is { name: string } => typeof m.name === "string")
        .map((m) => ({ id: m.name })),
    );
    if (!models.length) throw new ProviderError("model", "no_models");
    return models;
  }

  const base = openAiBase(creds);
  const res = await timedFetch(
    fetchFn,
    `${base}/models`,
    {
      method: "GET",
      headers: { authorization: `Bearer ${creds.apiKey}` },
    },
    timeoutMs,
  );
  await expectOk(res);
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new ProviderError("invalid", "invalid_json");
  }
  let models = parseOpenAiModelList(body);
  if (creds.provider === "openai") {
    const filtered = models.filter((m) => !OPENAI_NON_CHAT_RE.test(m.id));
    if (filtered.length) models = filtered;
  }
  if (!models.length) throw new ProviderError("model", "no_models");
  return models;
}

function resolveModel(creds: ProviderCreds): string {
  const model = creds.model?.trim() || providerMeta(creds.provider).defaultModel;
  if (!model) throw new ProviderError("model", "model_required");
  return model;
}

function openAiBase(creds: ProviderCreds): string {
  switch (creds.provider) {
    case "openai":
      return "https://api.openai.com/v1";
    case "deepseek":
      return "https://api.deepseek.com/v1";
    case "openai-compatible": {
      if (!creds.baseUrl?.trim()) throw new ProviderError("config", "base_url_required");
      return creds.baseUrl
        .trim()
        .replace(/\/+$/, "")
        .replace(/\/chat\/completions$/, "");
    }
    case "workers-ai": {
      if (creds.baseUrl?.trim()) {
        return creds.baseUrl
          .trim()
          .replace(/\/+$/, "")
          .replace(/\/chat\/completions$/, "");
      }
      if (!creds.accountId?.trim()) throw new ProviderError("config", "account_id_required");
      return `https://api.cloudflare.com/client/v4/accounts/${creds.accountId}/ai/v1`;
    }
    default:
      throw new ProviderError("config");
  }
}

/**
 * One chat completion returning plain text. All provider quirks live here;
 * callers (ai-service) own JSON parsing/validation/repair.
 */
export async function chatText(
  creds: ProviderCreds,
  req: ChatRequest,
  options: { fetchFn?: typeof fetch; workersAi?: WorkersAiBinding } = {},
): Promise<string> {
  const fetchFn = options.fetchFn ?? fetch;
  const timeoutMs = req.timeoutMs ?? 60_000;
  const model = resolveModel(creds);

  if (creds.provider === "anthropic") {
    const res = await timedFetch(
      fetchFn,
      "https://api.anthropic.com/v1/messages",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": creds.apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model,
          max_tokens: req.maxTokens ?? 4096,
          system: req.system,
          messages: [{ role: "user", content: req.user }],
        }),
      },
      timeoutMs,
    );
    await expectOk(res);
    const body = (await res.json()) as { content?: { type?: string; text?: string }[] };
    const text = (body.content ?? [])
      .filter((b) => b.type === "text")
      .map((b) => b.text ?? "")
      .join("");
    if (!text) throw new ProviderError("invalid", "empty_response");
    return text;
  }

  if (creds.provider === "google") {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const res = await timedFetch(
      fetchFn,
      url,
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": creds.apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: req.system }] },
          contents: [{ role: "user", parts: [{ text: req.user }] }],
          generationConfig: {
            responseMimeType: "application/json",
            maxOutputTokens: req.maxTokens ?? 4096,
          },
        }),
      },
      timeoutMs,
    );
    await expectOk(res);
    const body = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const text = (body.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("");
    if (!text) throw new ProviderError("invalid", "empty_response");
    return text;
  }

  if (creds.provider === "workers-ai" && options.workersAi) {
    const out = (await options.workersAi.run(model, {
      messages: [
        { role: "system", content: req.system },
        { role: "user", content: req.user },
      ],
    })) as { response?: string };
    if (!out.response) throw new ProviderError("invalid", "empty_response");
    return out.response;
  }

  // OpenAI-compatible family: openai, deepseek, workers-ai (REST), openai-compatible.
  const base = openAiBase(creds);
  const isNativeJsonMode = creds.provider === "openai" || creds.provider === "deepseek";
  const res = await timedFetch(
    fetchFn,
    `${base}/chat/completions`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${creds.apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: req.system },
          { role: "user", content: req.user },
        ],
        ...(isNativeJsonMode ? { response_format: { type: "json_object" } } : {}),
        max_tokens: req.maxTokens ?? 4096,
      }),
    },
    timeoutMs,
  );
  await expectOk(res);
  let body: { choices?: { message?: { content?: string } }[] };
  try {
    body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  } catch {
    throw new ProviderError("invalid", "invalid_json");
  }
  const text = body.choices?.[0]?.message?.content ?? "";
  if (!text) throw new ProviderError("invalid", "empty_response");
  return text;
}
