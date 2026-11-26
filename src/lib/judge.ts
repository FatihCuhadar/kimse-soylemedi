// LLM hakem adaptörü. Anahtar yoksa NullJudge devrede: hiçbir dış çağrı yapılmaz,
// bilinmeyen cevaplar "İncelemede" kuyruğuna düşer ve gece kapanışında kurallarla puanlanır.

export interface JudgeRequest {
  prompt: string;            // soru metni
  answers: string[];         // değerlendirilecek benzersiz cevaplar (toplu)
  knownCanonicals: string[]; // listedeki kanonik cevaplar (eş anlamlı eşlemesi için)
}

export interface JudgeVerdict {
  answer: string;
  valid: boolean;
  /** Listedeki bir kanonik cevabın eş anlamlısıysa onun metni */
  sameAs?: string | null;
  offensive?: boolean;
  reason?: string;
}

export interface Judge {
  readonly name: string;
  readonly available: boolean;
  judge(req: JudgeRequest): Promise<JudgeVerdict[]>;
}

export class QuotaExceededError extends Error {}

export class NullJudge implements Judge {
  readonly name = "none";
  readonly available = false;
  async judge(): Promise<JudgeVerdict[]> {
    throw new QuotaExceededError("LLM hakem yapılandırılmadı");
  }
}

/** OpenAI uyumlu sohbet API'si (Groq: https://api.groq.com/openai/v1). */
export class OpenAICompatibleJudge implements Judge {
  readonly available = true;
  constructor(
    readonly name: string,
    private baseUrl: string,
    private apiKey: string,
    private model: string,
  ) {}

  async judge(req: JudgeRequest): Promise<JudgeVerdict[]> {
    const system =
      "Türkçe bir bilgi oyununun hakemisin. Her cevap için yalnızca JSON döndür. " +
      "valid: cevap soruya gerçekten uyuyor mu (uydurma veya alakasızsa false). " +
      "sameAs: listedeki bir cevabın yazım farkı/eş anlamlısıysa o cevabın aynısı, değilse null. " +
      "offensive: küfür, hakaret, kişi hedefleme, siyaset/din/etnik köken içeriyorsa true. " +
      'Biçim: {"verdicts":[{"answer":"...","valid":true,"sameAs":null,"offensive":false,"reason":"kısa"}]}';
    const user = JSON.stringify({ soru: req.prompt, liste: req.knownCanonicals.slice(0, 200), cevaplar: req.answers });
    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${this.apiKey}` },
      body: JSON.stringify({
        model: this.model,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [{ role: "system", content: system }, { role: "user", content: user }],
      }),
    });
    if (res.status === 429) throw new QuotaExceededError("LLM kotası doldu (429)");
    if (!res.ok) throw new Error(`LLM hata: ${res.status}`);
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const content = data.choices?.[0]?.message?.content ?? "{}";
    const parsed = JSON.parse(content) as { verdicts?: JudgeVerdict[] };
    return Array.isArray(parsed.verdicts) ? parsed.verdicts : [];
  }
}

export interface JudgeEnv {
  GROQ_API_KEY?: string;
  GROQ_MODEL?: string;
  LLM_ENABLED?: string;
}

export function createJudge(env: JudgeEnv): Judge {
  if (env.LLM_ENABLED === "1" && env.GROQ_API_KEY) {
    return new OpenAICompatibleJudge("groq", "https://api.groq.com/openai/v1", env.GROQ_API_KEY, env.GROQ_MODEL || "openai/gpt-oss-20b");
  }
  return new NullJudge();
}
