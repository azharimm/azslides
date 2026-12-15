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
  | "invalid"
  | "truncated";

/** Safe, content-free metadata for diagnosing failed provider replies. */
export interface ProviderDiagnostics {
  finishReason?: string | null;
  usage?: { promptTokens?: number; completionTokens?: number } | null;
  maxTokens?: number;
}

export class ProviderError extends Error {
  diagnostics?: ProviderDiagnostics;

  constructor(
    public code: ProviderErrorCode,
    message: string = code,
    diagnostics?: ProviderDiagnostics,
  ) {
    super(message);
    this.name = "ProviderError";
    this.diagnostics = diagnostics;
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

/** Output budget for structured slide generation (10 slides need ~6.8k tokens). */
export const MAX_OUTPUT_TOKENS = 8192;
export const DEFAULT_MAX_TOKENS = 4096;
/** Used only when a provider/model rejects the higher max_tokens value. */
export const FALLBACK_MAX_TOKENS = 4096;

export type ChatFinishReason = "stop" | "length" | "content_filter" | "other" | "unknown";

export interface ChatUsage {
  promptTokens?: number;
  completionTokens?: number;
}

export interface ChatResult {
  text: string;
  finishReason: ChatFinishReason;
  truncated: boolean;
  usage: ChatUsage | null;
  maxTokens: number;
}

export interface ChatOptions {
  fetchFn?: typeof fetch;
  workersAi?: WorkersAiBinding;
  /** Called once if the provider rejects the requested max_tokens and a lower retry is used. */
  onLimitFallback?: (info: { requested: number; fallback: number; provider: ProviderId }) => void;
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

function normalizeFinishReason(raw: unknown): ChatFinishReason {
  if (typeof raw !== "string" || !raw.trim()) return "unknown";
  const v = raw.trim().toLowerCase();
  if (v === "length" || v === "max_tokens" || v === "max_output_tokens") return "length";
  if (v === "stop" || v === "end_turn" || v === "stop_sequence" || v === "eos") return "stop";
  if (
    v === "content_filter" ||
    v === "safety" ||
    v === "recitation" ||
    v === "blocklist" ||
    v === "prohibited_content" ||
    v === "spii"
  ) {
    return "content_filter";
  }
  return "other";
}

function usageOf(prompt: unknown, completion: unknown): ChatUsage | null {
  const usage: ChatUsage = {};
  if (typeof prompt === "number" && Number.isFinite(prompt)) usage.promptTokens = prompt;
  if (typeof completion === "number" && Number.isFinite(completion)) {
    usage.completionTokens = completion;
  }
  return usage.promptTokens !== undefined || usage.completionTokens !== undefined ? usage : null;
}

/** True only for a 400 that says the requested output-token cap is unsupported or too high. */
function rejectsMaxTokens(body: unknown): boolean {
  if (!body || typeof body !== "object") return false;
  const root = body as Record<string, unknown>;
  const err = root.error;
  const src = err && typeof err === "object" ? (err as Record<string, unknown>) : root;
  const hint = [src.code, src.type, src.param, src.message, root.message]
    .filter((v): v is string => typeof v === "string")
    .join(" ")
    .toLowerCase();
  if (!/max[_ ]?(output[_ ]?)?tokens|maxoutputtokens|output token/.test(hint)) return false;
  return /too (large|big|high|long)|exceed|maximum|at most|max(imum)? (is|of|=)|<=|less than|not support|unsupported|out of range|limit/.test(
    hint,
  );
}

async function ensureChatOk(res: Response, maxTokens: number): Promise<"retry_lower" | null> {
  if (res.ok) return null;
  if (res.status === 400) {
    const body = await res.json().catch(() => null);
    if (maxTokens > FALLBACK_MAX_TOKENS && rejectsMaxTokens(body)) return "retry_lower";
    throw new ProviderError(classify400Body(body));
  }
  throw new ProviderError(mapStatusToErrorCode(res.status));
}

/**
 * One chat completion with finish-reason and usage metadata. All provider quirks live here;
 * callers (ai-service) own JSON parsing/validation/repair. When a provider rejects the
 * requested output cap (e.g. 8192 on a 4096-token model), the request is retried once at
 * FALLBACK_MAX_TOKENS.
 */
export async function chatCompletion(
  creds: ProviderCreds,
  req: ChatRequest,
  options: ChatOptions = {},
): Promise<ChatResult> {
  const fetchFn = options.fetchFn ?? fetch;
  const timeoutMs = req.timeoutMs ?? 60_000;
  const model = resolveModel(creds);
  const requestedMax = req.maxTokens ?? DEFAULT_MAX_TOKENS;

  const finish = (
    text: string,
    rawFinish: unknown,
    usage: ChatUsage | null,
    maxTokens: number,
  ): ChatResult => {
    const finishReason = normalizeFinishReason(rawFinish);
    return { text, finishReason, truncated: finishReason === "length", usage, maxTokens };
  };

  const requestOnce = async (maxTokens: number): Promise<ChatResult | "retry_lower"> => {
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
            max_tokens: maxTokens,
            system: req.system,
            messages: [{ role: "user", content: req.user }],
          }),
        },
        timeoutMs,
      );
      const retry = await ensureChatOk(res, maxTokens);
      if (retry) return retry;
      const body = (await res.json()) as {
        content?: { type?: string; text?: string }[];
        stop_reason?: string | null;
        usage?: { input_tokens?: number; output_tokens?: number };
      };
      const text = (body.content ?? [])
        .filter((b) => b.type === "text")
        .map((b) => b.text ?? "")
        .join("");
      if (!text) throw new ProviderError("invalid", "empty_response");
      return finish(
        text,
        body.stop_reason,
        usageOf(body.usage?.input_tokens, body.usage?.output_tokens),
        maxTokens,
      );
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
              maxOutputTokens: maxTokens,
            },
          }),
        },
        timeoutMs,
      );
      const retry = await ensureChatOk(res, maxTokens);
      if (retry) return retry;
      const body = (await res.json()) as {
        candidates?: {
          content?: { parts?: { text?: string }[] };
          finishReason?: string | null;
          finish_reason?: string | null;
        }[];
        usageMetadata?: {
          promptTokenCount?: number;
          candidatesTokenCount?: number;
        };
      };
      const candidate = body.candidates?.[0];
      const text = (candidate?.content?.parts ?? []).map((p) => p.text ?? "").join("");
      if (!text) throw new ProviderError("invalid", "empty_response");
      return finish(
        text,
        candidate?.finishReason ?? candidate?.finish_reason,
        usageOf(body.usageMetadata?.promptTokenCount, body.usageMetadata?.candidatesTokenCount),
        maxTokens,
      );
    }

    if (creds.provider === "workers-ai" && options.workersAi) {
      const out = (await options.workersAi.run(model, {
        messages: [
          { role: "system", content: req.system },
          { role: "user", content: req.user },
        ],
        max_tokens: maxTokens,
      })) as {
        response?: string;
        finish_reason?: string | null;
        finishReason?: string | null;
        usage?: {
          prompt_tokens?: number;
          completion_tokens?: number;
          input_tokens?: number;
          output_tokens?: number;
        };
      };
      if (!out.response) throw new ProviderError("invalid", "empty_response");
      return finish(
        out.response,
        out.finish_reason ?? out.finishReason,
        usageOf(
          out.usage?.prompt_tokens ?? out.usage?.input_tokens,
          out.usage?.completion_tokens ?? out.usage?.output_tokens,
        ),
        maxTokens,
      );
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
          max_tokens: maxTokens,
        }),
      },
      timeoutMs,
    );
    const retry = await ensureChatOk(res, maxTokens);
    if (retry) return retry;
    let body: {
      choices?: { message?: { content?: string }; finish_reason?: string | null }[];
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        input_tokens?: number;
        output_tokens?: number;
      };
    };
    try {
      body = (await res.json()) as typeof body;
    } catch {
      throw new ProviderError("invalid", "invalid_json");
    }
    const choice = body.choices?.[0];
    const text = choice?.message?.content ?? "";
    if (!text) throw new ProviderError("invalid", "empty_response");
    return finish(
      text,
      choice?.finish_reason,
      usageOf(
        body.usage?.prompt_tokens ?? body.usage?.input_tokens,
        body.usage?.completion_tokens ?? body.usage?.output_tokens,
      ),
      maxTokens,
    );
  };

  let out = await requestOnce(requestedMax);
  if (out === "retry_lower") {
    options.onLimitFallback?.({
      requested: requestedMax,
      fallback: FALLBACK_MAX_TOKENS,
      provider: creds.provider,
    });
    out = await requestOnce(FALLBACK_MAX_TOKENS);
    if (out === "retry_lower") throw new ProviderError("model", "max_tokens_rejected");
  }
  return out;
}

/** Back-compat helper returning plain text. Prefer chatCompletion when finish reason matters. */
export async function chatText(
  creds: ProviderCreds,
  req: ChatRequest,
  options: ChatOptions = {},
): Promise<string> {
  return (await chatCompletion(creds, req, options)).text;
}
