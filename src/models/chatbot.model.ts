import { prisma } from "../config/database.js";

export type ChatRole = "user" | "assistant";
export type TopicRuleType = "allowed" | "blocked";

export type TopicRule = {
  keyword: string;
  rule_type: TopicRuleType;
};

export async function getChatbotSettings() {
  return prisma.chatbot_settings.findUnique({
    where: { id: 1 },
    select: {
      assistant_name: true,
      scope_description: true,
      system_prompt: true,
      refusal_message: true,
    },
  });
}

export async function getActiveTopicRules(): Promise<TopicRule[]> {
  return prisma.chatbot_topic_rules.findMany({
    orderBy: { id: "asc" },
    select: { keyword: true, rule_type: true },
  });
}

const STOPWORDS = new Set([
  "yang",
  "dan",
  "di",
  "ke",
  "dari",
  "untuk",
  "dengan",
  "apa",
  "apakah",
  "saya",
  "aku",
  "itu",
  "ini",
  "ada",
  "bagaimana",
  "cara",
  "berapa",
  "kapan",
  "dimana",
  "mana",
  "bisa",
  "boleh",
  "mau",
  "ingin",
  "tentang",
  "atau",
  "juga",
  "nya",
  "para",
  "pada",
  "dalam",
  "akan",
  "sudah",
  "belum",
  "tolong",
  "dong",
  "ya",
  "kah",
]);

// Kata domain yang muncul di hampir semua knowledge. Jangan dijadikan
// penentu relevansi agar entri tidak ikut terambil hanya karena kata "jeruk".
const LOW_SIGNAL_TOKENS = new Set([
  "jeruk",
  "kebun",
  "agro",
  "wisata",
  "sorejo",
  "selorejo",
]);

function tokenize(value: string) {
  return value
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 3 && !STOPWORDS.has(token));
}

/**
 * Retrieval sederhana berbasis kecocokan kata kunci untuk knowledge base.
 * Hanya entri yang relevan yang dikirim ke model, bukan seluruh isi tabel.
 */
export async function searchKnowledge(query: string, limit = 4) {
  const queryTokens = new Set(tokenize(query));

  if (queryTokens.size === 0) {
    return [];
  }

  const entries = await prisma.chatbot_knowledge.findMany({
    where: { status: "active" },
    orderBy: [{ category: "asc" }, { id: "asc" }],
    take: 200,
    select: {
      title: true,
      category: true,
      content: true,
      keywords: true,
    },
  });

  const normalizedQuery = query.toLowerCase();

  const scored = entries.map((entry) => {
    let score = 0;
    const keywords = (entry.keywords ?? "")
      .split(",")
      .map((keyword) => keyword.trim().toLowerCase())
      .filter(Boolean);

    for (const keyword of keywords) {
      if (keyword.length >= 3 && normalizedQuery.includes(keyword)) {
        score += 8;
      }

      for (const token of new Set(tokenize(keyword))) {
        if (queryTokens.has(token) && !LOW_SIGNAL_TOKENS.has(token)) {
          score += 4;
        }
      }
    }

    if (
      entry.category.length >= 3 &&
      normalizedQuery.includes(entry.category.toLowerCase())
    ) {
      score += 3;
    }

    for (const token of new Set(tokenize(entry.title))) {
      if (queryTokens.has(token) && !LOW_SIGNAL_TOKENS.has(token)) {
        score += 3;
      }
    }

    for (const token of new Set(tokenize(entry.content.slice(0, 2_000)))) {
      if (queryTokens.has(token) && !LOW_SIGNAL_TOKENS.has(token)) {
        score += 1;
      }
    }

    return { entry, score };
  });

  return scored
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((item) => item.entry);
}

export async function getPackageContext() {
  const packages = await prisma.packages.findMany({
    where: { status: "active" },
    orderBy: { id: "asc" },
    select: { name: true, description: true, price: true },
  });

  return packages.map((item) => ({
    name: item.name,
    description: item.description,
    price: Number(item.price),
  }));
}

export async function findOrCreateConversation(
  sessionKey: string,
  firstMessage: string,
) {
  return prisma.chatbot_conversations.upsert({
    where: { session_key: sessionKey },
    update: {},
    create: {
      session_key: sessionKey,
      title: firstMessage.slice(0, 150),
    },
    select: { id: true, session_key: true },
  });
}

export async function getRecentConversationMessages(
  conversationId: number,
  limit = 12,
) {
  const messages = await prisma.chatbot_messages.findMany({
    where: { conversation_id: conversationId },
    orderBy: { id: "desc" },
    take: limit,
    select: { role: true, content: true },
  });

  return messages.reverse().flatMap((message) =>
    message.role === "system"
      ? []
      : [{ role: message.role, content: message.content }],
  );
}

export async function addConversationMessage(input: {
  conversationId: number;
  role: ChatRole;
  content: string;
  isOffTopic?: boolean;
}) {
  return prisma.chatbot_messages.create({
    data: {
      conversation_id: input.conversationId,
      role: input.role,
      content: input.content,
      is_off_topic: input.isOffTopic ?? false,
    },
    select: { id: true, created_at: true },
  });
}
