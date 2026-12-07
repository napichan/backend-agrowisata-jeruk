import "dotenv/config";

const GEMINI_API_BASE =
  process.env.GEMINI_API_BASE ??
  "https://generativelanguage.googleapis.com/v1beta";
const GEMINI_MODEL = process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite";

export class GeminiNotConfiguredError extends Error {
  constructor() {
    super("GEMINI_API_KEY belum dikonfigurasi.");
    this.name = "GeminiNotConfiguredError";
  }
}

export class GeminiRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "GeminiRequestError";
  }
}

type GeminiHistoryItem = {
  role: "user" | "assistant";
  content: string;
};

export type GeminiReply = {
  inScope: boolean;
  answer: string;
};

type GeminiResponse = {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
    finishReason?: string;
  }>;
  error?: { message?: string; status?: string };
};

/**
 * Kirim percakapan ke Gemini dan kembalikan teks balasan.
 * Memakai REST langsung agar tidak menambah dependency SDK.
 */
export async function generateGeminiReply(input: {
  systemInstruction: string;
  history: GeminiHistoryItem[];
  message: string;
}): Promise<GeminiReply> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey) {
    throw new GeminiNotConfiguredError();
  }

  const contents = [
    ...input.history.map((item) => ({
      role: item.role === "assistant" ? "model" : "user",
      parts: [{ text: item.content }],
    })),
    { role: "user", parts: [{ text: input.message }] },
  ];

  let res: Response;

  try {
    res = await fetch(
      `${GEMINI_API_BASE}/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: input.systemInstruction }] },
          contents,
          generationConfig: {
            temperature: 0.4,
            maxOutputTokens: 700,
            responseMimeType: "application/json",
            responseSchema: {
              type: "object",
              properties: {
                inScope: {
                  type: "boolean",
                  description:
                    "true jika pertanyaan masih seputar jeruk atau kebun, false jika di luar topik.",
                },
                answer: {
                  type: "string",
                  description:
                    "Jawaban akhir untuk pengguna. Kosongkan jika inScope false.",
                },
              },
              required: ["inScope", "answer"],
            },
          },
        }),
        signal: AbortSignal.timeout(25_000),
      },
    );
  } catch (error) {
    console.error("Gagal menghubungi Gemini:", error);
    throw new GeminiRequestError("Gagal menghubungi layanan AI.", 502);
  }

  const payload = (await res.json().catch(() => null)) as GeminiResponse | null;

  if (!res.ok) {
    console.error(
      `Gemini menolak permintaan (${res.status}):`,
      payload?.error?.message ?? "tanpa detail",
    );
    throw new GeminiRequestError(
      payload?.error?.message ?? "Layanan AI menolak permintaan.",
      502,
    );
  }

  const text = payload?.candidates?.[0]?.content?.parts
    ?.map((part) => part.text ?? "")
    .join("")
    .trim();

  if (!text) {
    console.error(
      "Gemini mengembalikan balasan kosong:",
      payload?.candidates?.[0]?.finishReason ?? "tanpa finishReason",
    );
    throw new GeminiRequestError("Layanan AI mengembalikan balasan kosong.", 502);
  }

  try {
    const parsed = JSON.parse(text) as {
      inScope?: unknown;
      answer?: unknown;
    };

    if (typeof parsed.inScope !== "boolean") {
      throw new Error("Properti inScope bukan boolean.");
    }

    const answer = typeof parsed.answer === "string" ? parsed.answer.trim() : "";

    if (parsed.inScope && !answer) {
      throw new Error("Jawaban kosong untuk pertanyaan dalam cakupan.");
    }

    return { inScope: parsed.inScope, answer };
  } catch (error) {
    console.error("Format balasan Gemini tidak valid:", error);

    // Jangan buang jawaban yang masih bisa dipakai pengguna.
    return { inScope: true, answer: text };
  }
}
