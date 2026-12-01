import OpenAI from 'openai';
import { logger } from '../utils/logger';

export interface LLMProvider {
  chat(params: {
    model: string;
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
    temperature?: number;
    responseFormat?: 'json' | 'text';
    maxTokens?: number;
    reasoningEffort?: string;
    /** 关闭思考模式（仅对支持 thinkingToggle 的 provider 生效，如 DeepSeek；默认为开启） */
    disableThinking?: boolean;
  }): Promise<{
    content: string;
    usage: { promptTokens: number; completionTokens: number };
  }>;

  testConnection(): Promise<boolean>;
}

export interface ModelConfig {
  provider: string;
  apiKey: string;
  secretKey?: string;
  baseUrl?: string;
  modelId: string;
  maxTokens?: number;
}

/**
 * provider 参数能力档案
 *
 * 集中管理各 provider 的差异化调用规则，避免在 chat() 中散落 if-else 特判。
 * 新增 provider 时只需在此登记，无需改动调用逻辑。
 */
export interface ProviderCapabilities {
  /** temperature 规则：range=按传入值(默认0.1)；fixed=强制固定值；omit=不传(用服务端默认) */
  temperature: { mode: 'range' | 'fixed' | 'omit'; value?: number };
  /** 是否支持 response_format: json_object */
  jsonObject: boolean;
  /** 支持的推理强度档位（不填表示该 provider 不支持此参数） */
  reasoningEffort?: { values: string[]; default: string };
  /**
   * 思考模式开关（不填表示该 provider 不支持关闭思考）；作为顶层请求体参数传递。
   * temperatureWhenDisabled：关闭思考时必须同时切换到的 temperature 值
   * （如 moonshot kimi-k3：开思考只接受 temp=1，关思考只接受 temp=0.6）
   */
  thinkingToggle?: { bodyKey: string; disabled: unknown; temperatureWhenDisabled?: number };
  /** 上下文窗口（token），供输入截断策略参考 */
  maxContextTokens: number;
}

export const PROVIDER_CAPABILITIES: Record<string, ProviderCapabilities> = {
  deepseek: {
    temperature: { mode: 'range' },
    jsonObject: true,
    // DeepSeek 默认开启思考模式；关闭需在请求体顶层传 {thinking:{type:'disabled'}}
    // 实测：放进 extra_body 无效，必须作为顶层参数（OpenAI SDK 会原样透传未知顶层字段）
    thinkingToggle: { bodyKey: 'thinking', disabled: { type: 'disabled' } },
    maxContextTokens: 128000,
  },
  // Kimi K3 仅接受 temperature=1（开思考）/0.6（关思考），故默认不传该参数，
  // 由服务端使用默认值；关闭思考时切换到 0.6（见 thinkingToggle.temperatureWhenDisabled）
  moonshot: {
    temperature: { mode: 'omit' },
    jsonObject: true,
    reasoningEffort: { values: ['low', 'high', 'max'], default: 'max' },
    thinkingToggle: {
      bodyKey: 'thinking',
      disabled: { type: 'disabled' },
      temperatureWhenDisabled: 0.6,
    },
    maxContextTokens: 1048576,
  },
  // dashscope 不支持 json_object。实测百炼 Qwen 系列默认开启思考模式，
  // 顶层传 {thinking:{type:'disabled'}} 可关闭（enable_thinking:false、reasoning_effort:'none' 同样生效）
  dashscope: {
    temperature: { mode: 'range' },
    jsonObject: false,
    thinkingToggle: { bodyKey: 'thinking', disabled: { type: 'disabled' } },
    maxContextTokens: 128000,
  },
  doubao: { temperature: { mode: 'range' }, jsonObject: true, maxContextTokens: 128000 },
  hunyuan: {
    temperature: { mode: 'range' },
    // 实测 hy4-preview（tokenhub）不兼容 response_format：传 json_object 反而只输出 "{"，
    // 且 usage 丢失；不传时能正常返回裸 JSON 文本。故置 false。
    jsonObject: false,
    // tokenhub 端点默认开启思考模式，会吃满 max_tokens 导致 content 为空；
    // 关闭方式与 DeepSeek 相同：顶层传 {thinking:{type:'disabled'}}
    thinkingToggle: { bodyKey: 'thinking', disabled: { type: 'disabled' } },
    maxContextTokens: 32000,
  },
  openai: { temperature: { mode: 'range' }, jsonObject: true, maxContextTokens: 128000 },
  local: { temperature: { mode: 'range' }, jsonObject: true, maxContextTokens: 32000 },
};

/**
 * 按 provider + modelId 的能力覆盖：同一 provider 下不同模型的参数差异
 *
 * 目前仅百炼平台：GLM 与 Qwen 的思考策略不同。
 */
const MODEL_CAPABILITY_OVERRIDES: Record<string, Partial<ProviderCapabilities>> = {
  'dashscope:glm-5.3': {
    // 实测：GLM-5.3 经百炼强制开启思考（enable_thinking 被限制为 True，传 false/disabled 直接 400），
    // 无法关闭；唯一能降低思考开销的方式是把 reasoning_effort 降到 low。
    thinkingToggle: undefined,
    reasoningEffort: { values: ['low', 'high', 'max'], default: 'low' },
  },
};

/** 取得 provider 能力档案（可按 modelId 覆盖），未登记时返回保守默认值 */
export function getProviderCapabilities(provider: string, modelId?: string): ProviderCapabilities {
  const base =
    PROVIDER_CAPABILITIES[provider] || {
      temperature: { mode: 'range' as const },
      jsonObject: true,
      maxContextTokens: 32000,
    };
  const override = modelId ? MODEL_CAPABILITY_OVERRIDES[`${provider}:${modelId}`] : undefined;
  return override ? { ...base, ...override } : base;
}

/** 按能力档案构造可选参数：temperature 传值/固定/省略、json_object 支持性、推理强度透传、思考开关 */
function buildOptionalParams(
  cap: ProviderCapabilities,
  params: {
    temperature?: number;
    responseFormat?: 'json' | 'text';
    reasoningEffort?: string;
    disableThinking?: boolean;
  }
): Record<string, any> {
  const extra: Record<string, any> = {};

  if (cap.temperature.mode === 'fixed') {
    extra.temperature = cap.temperature.value;
  } else if (cap.temperature.mode === 'range') {
    extra.temperature = params.temperature ?? 0.1;
  }
  // mode === 'omit' 时不传 temperature，使用服务端默认值

  if (params.responseFormat === 'json' && cap.jsonObject) {
    extra.response_format = { type: 'json_object' };
  }

  if (params.reasoningEffort && cap.reasoningEffort?.values.includes(params.reasoningEffort)) {
    extra.reasoning_effort = params.reasoningEffort;
  }

  // 关闭思考模式：作为顶层请求体参数传递（实测 extra_body 写法对 DeepSeek 无效）
  if (params.disableThinking && cap.thinkingToggle) {
    extra[cap.thinkingToggle.bodyKey] = cap.thinkingToggle.disabled;
    // 部分模型关闭思考后 temperature 约束会变化（如 kimi-k3 必须为 0.6）
    if (cap.thinkingToggle.temperatureWhenDisabled !== undefined) {
      extra.temperature = cap.thinkingToggle.temperatureWhenDisabled;
    }
  }

  return extra;
}

export class OpenAICompatibleProvider implements LLMProvider {
  private client: OpenAI;
  private providerName: string;
  private modelId: string;

  constructor(config: { apiKey: string; baseURL: string; providerName?: string; modelId?: string }) {
    this.providerName = config.providerName || '';
    this.modelId = config.modelId || 'gpt-4o';
    this.client = new OpenAI({
      apiKey: config.apiKey,
      baseURL: config.baseURL,
    });
  }

  async chat(params: {
    model: string;
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
    temperature?: number;
    responseFormat?: 'json' | 'text';
    maxTokens?: number;
    reasoningEffort?: string;
    disableThinking?: boolean;
  }) {
    logger.info(`[诊断-LLM] provider=${this.providerName}, model=${params.model}, maxTokens=${params.maxTokens}, messagesLength=${params.messages.length}`);

    const cap = getProviderCapabilities(this.providerName, params.model);
    const optionalParams = buildOptionalParams(cap, {
      temperature: params.temperature,
      responseFormat: params.responseFormat,
      reasoningEffort: params.reasoningEffort,
      disableThinking: params.disableThinking,
    });

    const response = await this.client.chat.completions.create({
      model: params.model,
      messages: params.messages,
      max_tokens: params.maxTokens || 4096,
      ...optionalParams,
    });

    logger.info(`[诊断-LLM] provider=${this.providerName}, response结构:`, JSON.stringify({
      hasChoices: !!response.choices,
      choicesLength: response.choices?.length,
      hasMessage: !!response.choices?.[0]?.message,
      hasContent: !!response.choices?.[0]?.message?.content,
      contentLength: response.choices?.[0]?.message?.content?.length,
      contentPreview: response.choices?.[0]?.message?.content?.substring(0, 100)
    }));

    return {
      content: response.choices[0].message.content || '',
      usage: {
        promptTokens: response.usage?.prompt_tokens ?? 0,
        completionTokens: response.usage?.completion_tokens ?? 0,
      },
    };
  }

  async testConnection() {
    try {
      await this.client.chat.completions.create({
        model: this.modelId,
        messages: [{ role: 'user', content: 'hi' }],
        temperature: 0,
        max_tokens: 1,
      });
      return true;
    } catch (e: any) {
      return e.status !== undefined && e.status !== 0;
    }
  }
}

/**
 * BaiduProvider - 百度千帆 OpenAI兼容API
 * 
 * 使用百度千帆平台的OpenAI兼容接口调用文心一言(ERNIE)系列模型。
 * 接口地址：https://qianfan.baidubce.com/v2/chat/completions
 * 
 * 获取API Key步骤：
 * 1. 访问 https://console.bce.baidu.com/qianfan/overview
 * 2. 注册并完成实名认证，创建应用
 * 3. 获取 IAM Bearer Token（格式：bce-v3/ALTAK-xxx/xxx）
 * 4. 开通对应模型的付费权限
 * 
 * 支持的模型：ernie-4.5-turbo-32k, ernie-4.0-turbo-8k, ernie-3.5-8k 等
 */
export class BaiduProvider implements LLMProvider {
  private client: OpenAI;
  private providerName: string;
  private modelId: string;

  constructor(config: { apiKey: string; baseURL?: string; modelId?: string }) {
    this.providerName = 'baidu';
    this.modelId = config.modelId || 'ernie-4.0-turbo-8k';
    this.client = new OpenAI({
      apiKey: config.apiKey,
      baseURL: config.baseURL || 'https://qianfan.baidubce.com/v2',
    });
  }

  async chat(params: {
    model: string;
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
    temperature?: number;
    responseFormat?: 'json' | 'text';
    maxTokens?: number;
  }) {
    logger.info(`[诊断-LLM] provider=${this.providerName}, model=${params.model}, maxTokens=${params.maxTokens}, messagesLength=${params.messages.length}`);

    const response = await this.client.chat.completions.create({
      model: params.model,
      messages: params.messages,
      temperature: params.temperature ?? 0.1,
      max_tokens: params.maxTokens || 4096,
      ...(params.responseFormat === 'json'
        ? { response_format: { type: 'json_object' } }
        : {}),
    });

    logger.info(`[诊断-LLM] provider=${this.providerName}, response结构:`, JSON.stringify({
      hasChoices: !!response.choices,
      choicesLength: response.choices?.length,
      hasMessage: !!response.choices?.[0]?.message,
      hasContent: !!response.choices?.[0]?.message?.content,
      contentLength: response.choices?.[0]?.message?.content?.length,
      contentPreview: response.choices?.[0]?.message?.content?.substring(0, 100),
    }));

    return {
      content: response.choices[0].message.content || '',
      usage: {
        promptTokens: response.usage?.prompt_tokens ?? 0,
        completionTokens: response.usage?.completion_tokens ?? 0,
      },
    };
  }

  async testConnection() {
    try {
      await this.client.chat.completions.create({
        model: this.modelId,
        messages: [{ role: 'user', content: 'hi' }],
        temperature: 0,
        max_tokens: 1,
      });
      return true;
    } catch (e: any) {
      return e.status !== undefined && e.status !== 0;
    }
  }
}

export function createProvider(config: ModelConfig): LLMProvider {
  switch (config.provider) {
    case 'deepseek':
      return new OpenAICompatibleProvider({
        apiKey: config.apiKey,
        baseURL: config.baseUrl || 'https://api.deepseek.com/v1',
        providerName: 'deepseek',
        modelId: config.modelId,
      });
    case 'dashscope':
      return new OpenAICompatibleProvider({
        apiKey: config.apiKey,
        baseURL: config.baseUrl || 'https://dashscope.aliyuncs.com/compatible-mode/v1',
        providerName: 'dashscope',
        modelId: config.modelId,
      });
    case 'moonshot':
      return new OpenAICompatibleProvider({
        apiKey: config.apiKey,
        baseURL: config.baseUrl || 'https://api.moonshot.cn/v1',
        providerName: 'moonshot',
        modelId: config.modelId,
      });
    case 'doubao':
      return new OpenAICompatibleProvider({
        apiKey: config.apiKey,
        baseURL: config.baseUrl || 'https://ark.cn-beijing.volces.com/api/v3',
        providerName: 'doubao',
        modelId: config.modelId,
      });
    case 'baidu':
      return new BaiduProvider({
        apiKey: config.apiKey,
        baseURL: config.baseUrl,
        modelId: config.modelId,
      });
    case 'hunyuan':
      return new OpenAICompatibleProvider({
        apiKey: config.apiKey,
        baseURL: config.baseUrl || 'https://api.hunyuan.cloud.tencent.com/v1',
        providerName: 'hunyuan',
        modelId: config.modelId,
      });
    case 'openai':
      return new OpenAICompatibleProvider({
        apiKey: config.apiKey,
        baseURL: config.baseUrl || 'https://api.openai.com/v1',
        providerName: 'openai',
        modelId: config.modelId,
      });
    case 'local':
      return new OpenAICompatibleProvider({
        apiKey: config.apiKey || 'ollama',
        baseURL: config.baseUrl || 'http://localhost:11434/v1',
        providerName: 'local',
        modelId: config.modelId,
      });
    default:
      throw new Error(`Unsupported provider: ${config.provider}`);
  }
}