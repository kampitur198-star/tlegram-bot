import { getStore } from "@netlify/blobs";
import type { SupportQuestion, SupportStore } from "./support.mjs";

function getBlobs() {
  return getStore({ name: "support-inbox", consistency: "strong" });
}
const questionPrefix = "question:";

function isQuestion(value: unknown): value is SupportQuestion {
  if (typeof value !== "object" || value === null) return false;
  const question = value as Partial<SupportQuestion>;
  return (
    typeof question.id === "string" &&
    typeof question.userId === "number" &&
    typeof question.username === "string" &&
    typeof question.displayName === "string" &&
    typeof question.question === "string" &&
    typeof question.receivedAt === "string" &&
    (question.status === "open" ||
      question.status === "sending" ||
      question.status === "answered")
  );
}

async function readQuestion(id: string) {
  const blobs = getBlobs();
  const key = `${questionPrefix}${id}`;
  const entry = await blobs.getWithMetadata(key, {
    type: "json",
    consistency: "strong",
  });
  if (!entry || !isQuestion(entry.data)) return null;
  return { key, question: entry.data, etag: entry.etag };
}

export const supportStore: SupportStore = {
  async setWaiting(userId) {
    const blobs = getBlobs();
    await blobs.delete(`payment-waiting:${userId}`);
    await blobs.set(`waiting:${userId}`, "1");
  },

  async clearWaiting(userId) {
    const blobs = getBlobs();
    await Promise.all([
      blobs.delete(`waiting:${userId}`),
      blobs.delete(`payment-waiting:${userId}`),
    ]);
  },

  async setPaymentWaiting(userId) {
    const blobs = getBlobs();
    await blobs.delete(`waiting:${userId}`);
    await blobs.set(`payment-waiting:${userId}`, "1");
  },

  async clearPaymentWaiting(userId) {
    const blobs = getBlobs();
    await blobs.delete(`payment-waiting:${userId}`);
  },

  async isWaiting(userId) {
    const blobs = getBlobs();
    return (
      (await blobs.get(`waiting:${userId}`, {
        type: "text",
        consistency: "strong",
      })) === "1"
    );
  },

  async isPaymentWaiting(userId) {
    const blobs = getBlobs();
    return (
      (await blobs.get(`payment-waiting:${userId}`, {
        type: "text",
        consistency: "strong",
      })) === "1"
    );
  },

  async addQuestion(question) {
    const blobs = getBlobs();
    const result = await blobs.setJSON(`${questionPrefix}${question.id}`, question, {
      onlyIfNew: true,
    });
    return result.modified;
  },

  async getQuestion(id) {
    const entry = await readQuestion(id);
    return entry?.question ?? null;
  },

  async listQuestions() {
    const blobs = getBlobs();
    const questions: SupportQuestion[] = [];
    for await (const page of blobs.list({ prefix: questionPrefix, paginate: true })) {
      const entries = await Promise.all(
        page.blobs.map(async ({ key }) => {
          const value: unknown = await blobs.get(key, {
            type: "json",
            consistency: "strong",
          });
          return isQuestion(value) ? value : null;
        }),
      );
      questions.push(
        ...entries.filter((question): question is SupportQuestion => question !== null),
      );
    }
    return questions.sort(
      (left, right) =>
        right.receivedAt.localeCompare(left.receivedAt) ||
        right.id.localeCompare(left.id),
    );
  },

  async claimQuestion(id, answer) {
    const entry = await readQuestion(id);
    if (!entry || entry.question.status !== "open" || !entry.etag) return null;

    const blobs = getBlobs();
    const claimed: SupportQuestion = {
      ...entry.question,
      status: "sending",
      answer,
    };
    const result = await blobs.setJSON(entry.key, claimed, {
      onlyIfMatch: entry.etag,
    });
    return result.modified ? claimed : null;
  },

  async releaseQuestion(id, answer) {
    const entry = await readQuestion(id);
    if (
      !entry ||
      entry.question.status !== "sending" ||
      entry.question.answer !== answer ||
      !entry.etag
    ) {
      return;
    }
    const blobs = getBlobs();
    const { answer: _answer, ...question } = entry.question;
    await blobs.setJSON(
      entry.key,
      { ...question, status: "open" } satisfies SupportQuestion,
      { onlyIfMatch: entry.etag },
    );
  },

  async completeQuestion(id) {
    const entry = await readQuestion(id);
    if (
      !entry ||
      entry.question.status !== "sending" ||
      typeof entry.question.answer !== "string" ||
      !entry.etag
    ) {
      return false;
    }
    const blobs = getBlobs();
    const result = await blobs.setJSON(
      entry.key,
      {
        ...entry.question,
        status: "answered",
        repliedAt: new Date().toISOString(),
      } satisfies SupportQuestion,
      { onlyIfMatch: entry.etag },
    );
    return result.modified;
  },
};
