import assert from "node:assert/strict";
import test from "node:test";
import {
  readAdminBotConfig,
  readWebhookConfig,
} from "../dist/src/config.mjs";
import { processAdminUpdate } from "../dist/src/admin.mjs";
import {
  createTelegramClient,
  mainMenu,
  PAYMENT_DONE_LABEL,
  PAYMENT_MAIN_MENU_LABEL,
  processUpdate,
} from "../dist/src/telegram.mjs";

function createMemoryStore() {
  const waiting = new Set();
  const paymentWaiting = new Set();
  const questions = new Map();
  return {
    waiting,
    paymentWaiting,
    questions,
    async setWaiting(userId) {
      waiting.add(userId);
      paymentWaiting.delete(userId);
    },
    async setPaymentWaiting(userId) {
      paymentWaiting.add(userId);
      waiting.delete(userId);
    },
    async clearWaiting(userId) {
      waiting.delete(userId);
      paymentWaiting.delete(userId);
    },
    async clearPaymentWaiting(userId) {
      paymentWaiting.delete(userId);
    },
    async isWaiting(userId) {
      return waiting.has(userId);
    },
    async isPaymentWaiting(userId) {
      return paymentWaiting.has(userId);
    },
    async addQuestion(question) {
      if (questions.has(question.id)) return false;
      questions.set(question.id, question);
      return true;
    },
    async getQuestion(id) {
      return questions.get(id) ?? null;
    },
    async listQuestions() {
      return [...questions.values()];
    },
    async claimQuestion(id, answer) {
      const question = questions.get(id);
      if (!question || question.status !== "open") return null;
      const claimed = { ...question, status: "sending", answer };
      questions.set(id, claimed);
      return claimed;
    },
    async releaseQuestion(id) {
      const question = questions.get(id);
      if (question?.status === "sending") {
        questions.set(id, { ...question, status: "open", answer: undefined });
      }
    },
    async completeQuestion(id) {
      const question = questions.get(id);
      if (question?.status !== "sending") return false;
      questions.set(id, { ...question, status: "answered" });
      return true;
    },
  };
}

test("Telegram client downloads and uploads photo data", async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url: String(url), options });
    if (String(url).includes("/getFile?")) {
      return new Response(
        JSON.stringify({ ok: true, result: { file_path: "photos/user.jpg" } }),
      );
    }
    if (String(url).includes("/file/")) {
      return new Response(new Uint8Array([7, 8, 9]));
    }
    return new Response(JSON.stringify({ ok: true }));
  };
  const telegram = createTelegramClient("test-token", fetchImpl);
  const photoBytes = await telegram.downloadFile("user-photo-id");

  await telegram.sendPhoto(456, photoBytes, "question.jpg", "Savol rasmi", {
    reply_markup: mainMenu,
  });

  assert.deepEqual([...photoBytes], [7, 8, 9]);
  assert.match(calls[1].url, /\/file\/bottest-token\/photos\/user\.jpg$/);
  const body = calls[2].options.body;
  assert.equal(body.get("chat_id"), "456");
  assert.equal(body.get("caption"), "Savol rasmi");
  assert.deepEqual(JSON.parse(body.get("reply_markup")), mainMenu);
  const photo = body.get("photo");
  assert.ok(photo instanceof Blob);
  assert.equal(photo.name, "question.jpg");
  assert.deepEqual(
    [...new Uint8Array(await photo.arrayBuffer())],
    [7, 8, 9],
  );
});

function update(updateId, text, userId = 123) {
  return {
    update_id: updateId,
    message: {
      chat: { id: userId, type: "private" },
      from: { id: userId, first_name: "Ali", username: "ali" },
      text,
    },
  };
}

function photoUpdate(updateId, userId, fileId, caption) {
  return {
    update_id: updateId,
    message: {
      chat: { id: userId, type: "private" },
      from: { id: userId, first_name: "Ali", username: "ali" },
      photo: [{ file_id: fileId }],
      ...(caption ? { caption } : {}),
    },
  };
}

test("admin contact stores the question and notifies the separate admin bot", async () => {
  const store = createMemoryStore();
  const sent = [];
  const adminSent = [];
  const telegram = { async sendMessage(...args) { sent.push(args); } };
  const adminTelegram = {
    async sendMessage(...args) { adminSent.push(args); },
    async sendPhoto(...args) { adminSent.push(args); },
  };

  await processUpdate(
    update(1, "Admin bilan aloqa!"),
    store,
    telegram,
    adminTelegram,
    [987, 654],
  );
  assert.equal(sent[0][1], "Assalomu aleykum! Sizga nima yordam berishim mumkin?");
  assert.equal(await store.isWaiting(123), true);

  await processUpdate(
    update(2, "Hisobim bo‘yicha savolim bor"),
    store,
    telegram,
    adminTelegram,
    [987, 654],
  );
  assert.equal(store.questions.get("2").question, "Hisobim bo‘yicha savolim bor");
  assert.equal(store.questions.get("2").displayName, "Ali");
  assert.equal(await store.isWaiting(123), true);
  assert.equal(adminSent[0][0], 987);
  assert.equal(adminSent[1][0], 654);
  assert.match(adminSent[0][1], /savol #2/i);
  assert.match(adminSent[0][1], /Javob: @ali javob matni/);
  assert.equal(
    sent[1][1],
    "Savolingiz adminga yuborildi. Javobni shu chatda olasiz.",
  );

  await processUpdate(
    update(3, "Yana bir savolim bor"),
    store,
    telegram,
    adminTelegram,
    [987, 654],
  );
  assert.equal(store.questions.get("3").question, "Yana bir savolim bor");
  assert.equal(await store.isWaiting(123), true);

  await processUpdate(
    update(4, "GANIEV SNR CHANNEL"),
    store,
    telegram,
    adminTelegram,
    [987, 654],
  );
  assert.equal(await store.isWaiting(123), false);
});

test("main-bot photos reach both admins while contact mode is active", async () => {
  const store = createMemoryStore();
  const sent = [];
  const adminSent = [];
  const telegram = {
    async sendMessage(...args) { sent.push(args); },
    async downloadFile(fileId) {
      assert.equal(fileId, "user-photo-id");
      return new Uint8Array([1, 2, 3]);
    },
  };
  const adminTelegram = {
    async sendMessage(...args) { adminSent.push(args); },
    async sendPhoto(...args) { adminSent.push(args); },
  };

  await processUpdate(
    update(10, "Admin bilan aloqa!"),
    store,
    telegram,
    adminTelegram,
    [987, 654],
  );
  await processUpdate(
    photoUpdate(11, 123, "user-photo-id", "Hisob rasmi"),
    store,
    telegram,
    adminTelegram,
    [987, 654],
  );

  assert.equal(store.questions.get("11").question, "Hisob rasmi");
  assert.equal(await store.isWaiting(123), true);
  assert.deepEqual(
    adminSent.filter((entry) => entry.length === 4).map((entry) => entry[0]),
    [987, 654],
  );
  assert.match(adminSent[1][3], /@ali/);
});

test("payment receipt is delivered for manual admin approval", async () => {
  const store = createMemoryStore();
  const sent = [];
  const adminSent = [];
  const telegram = {
    async sendMessage(...args) { sent.push(args); },
    async sendPhoto(...args) { sent.push(args); },
    async downloadFile() { return new Uint8Array([1, 2, 3]); },
  };
  const adminTelegram = {
    async sendMessage(...args) { adminSent.push(args); },
    async sendPhoto(...args) { adminSent.push(args); },
  };
  const cardNumber = "8600 1234 5678 9012";

  await processUpdate(
    update(20, "Networking Club"),
    store,
    telegram,
    adminTelegram,
    [987, 654],
    cardNumber,
  );
  await processUpdate(
    update(21, "Networking Clubga qo‘shilish!"),
    store,
    telegram,
    adminTelegram,
    [987, 654],
    cardNumber,
  );
  assert.match(sent[1][1], /250\.000 so‘m/);
  assert.match(sent[1][1], new RegExp(cardNumber));
  assert.deepEqual(
    sent[1][2].reply_markup.keyboard.flat().map((button) => button.text),
    [PAYMENT_DONE_LABEL, PAYMENT_MAIN_MENU_LABEL],
  );

  await processUpdate(
    update(22, PAYMENT_DONE_LABEL),
    store,
    telegram,
    adminTelegram,
    [987, 654],
    cardNumber,
  );
  assert.equal(await store.isPaymentWaiting(123), true);
  assert.equal(sent[2][2].reply_markup.remove_keyboard, true);

  await processUpdate(
    photoUpdate(23, 123, "receipt-file", "Chek"),
    store,
    telegram,
    adminTelegram,
    [987, 654],
    cardNumber,
  );
  assert.equal(store.questions.get("23").question, "Networking Club to‘lov cheki");
  assert.equal(await store.isPaymentWaiting(123), false);
  assert.deepEqual(
    adminSent.filter((entry) => entry.length === 4).map((entry) => entry[0]),
    [987, 654],
  );
  assert.equal(sent.at(-1)[2].reply_markup.remove_keyboard, true);

  await processAdminUpdate(
    update(24, "123 https://t.me/club-invite", 987),
    store,
    adminTelegram,
    telegram,
    [987, 654],
    mainMenu,
  );
  assert.deepEqual(
    sent.at(-1),
    [123, "https://t.me/club-invite", { reply_markup: mainMenu }],
  );
  assert.equal(store.questions.get("23").status, "answered");
});

test("payment menu can return to the main menu", async () => {
  const store = createMemoryStore();
  const sent = [];
  const telegram = { async sendMessage(...args) { sent.push(args); } };
  const adminTelegram = { async sendMessage() {} };

  await processUpdate(
    update(26, PAYMENT_MAIN_MENU_LABEL),
    store,
    telegram,
    adminTelegram,
    [987, 654],
  );

  assert.deepEqual(sent[0][2].reply_markup, mainMenu);
});

test("Networking Club join request sends payment instructions and default card", async () => {
  const store = createMemoryStore();
  const sent = [];
  const telegram = { async sendMessage(...args) { sent.push(args); } };
  const adminTelegram = { async sendMessage() {} };

  await processUpdate(
    update(25, "Networking Clubga qo‘shilish!"),
    store,
    telegram,
    adminTelegram,
    [987, 654],
  );

  assert.equal(
    sent[0][1],
    "Networking Clubga qo’shilish uchun quyidagi karta raqamiga\n\n" +
      "1 oy uchun 250.000 so’m\n\n" +
      "o’tkazing va pastdagi “To’lov qildim✅” tugmasini bosing.\n\n" +
      "Karta raqam: 5614 6819 1379 6045\n\n" +
      "To’lov vozvrat qlinmaydi ‼️",
  );
  assert.deepEqual(
    sent[0][2].reply_markup.keyboard.flat().map((button) => button.text),
    [PAYMENT_DONE_LABEL, PAYMENT_MAIN_MENU_LABEL],
  );
});

test("main and Networking Club buttons show their configured menus and text", async () => {
  const store = createMemoryStore();
  const sent = [];
  const telegram = { async sendMessage(...args) { sent.push(args); } };
  const adminTelegram = {
    async sendMessage() {},
  };

  await processUpdate(update(3, "/start"), store, telegram, adminTelegram, [987, 654]);
  assert.equal(sent[0][1], "Assalomu alaykum!");
  assert.deepEqual(
    sent[0][2].reply_markup.keyboard.flat().map((button) => button.text),
    [
      "GANIEV SNR CHANNEL",
      "Networking Club",
      "Mening Brokerim",
      "INSTAGRAM",
      "Admin bilan aloqa!",
    ],
  );

  await processUpdate(
    update(4, "Networking Club"),
    store,
    telegram,
    adminTelegram,
    [987, 654],
  );
  assert.deepEqual(
    sent[1][2].reply_markup.keyboard.flat().map((button) => button.text),
    ["Networking Club nima?", "Networking Clubga qo‘shilish!", "Asosiy Menu"],
  );

  await processUpdate(
    update(5, "Networking Club nima?"),
    store,
    telegram,
    adminTelegram,
    [987, 654],
  );
  assert.match(sent[2][1], /15 ta maxsus ta’lim darsi/);
  assert.match(sent[2][1], /Yolg‘iz o‘rganishdan — kuchli jamoa bilan rivojlanishga!/);
});

test("admin bot sends an answer addressed by username", async () => {
  const store = createMemoryStore();
  store.questions.set("41", {
    id: "41",
    userId: 456,
    username: "trader",
    displayName: "Ali",
    question: "Eski savol",
    receivedAt: "2026-12-07T10:00:00.000Z",
    status: "open",
  });
  store.questions.set("42", {
    id: "42",
    userId: 456,
    username: "trader",
    displayName: "Ali",
    question: "Yangi savol",
    receivedAt: "2026-12-07T11:00:00.000Z",
    status: "open",
  });
  const adminSent = [];
  const userSent = [];
  const adminTelegram = { async sendMessage(...args) { adminSent.push(args); } };
  const userTelegram = {
    async sendMessage(...args) { userSent.push(args); },
    async sendPhoto(...args) { userSent.push(args); },
  };

  await processAdminUpdate(
    update(7, "@trader Javob tayyor", 789),
    store,
    adminTelegram,
    userTelegram,
    [123, 789],
  );

  assert.deepEqual(userSent, [[456, "Javob tayyor"]]);
  assert.equal(store.questions.get("42").status, "answered");
  assert.equal(store.questions.get("41").status, "open");
  assert.equal(adminSent.at(-1)[1], "Yuborildi.");
});

test("admin can reply with a photo and optional caption", async () => {
  const store = createMemoryStore();
  store.questions.set("42", {
    id: "42",
    userId: 456,
    username: "trader",
    displayName: "Ali",
    question: "Savol",
    receivedAt: new Date().toISOString(),
    status: "open",
  });
  const adminSent = [];
  const userSent = [];
  const adminTelegram = {
    async sendMessage(...args) { adminSent.push(args); },
    async downloadFile(fileId) {
      assert.equal(fileId, "admin-photo-id");
      return new Uint8Array([4, 5, 6]);
    },
  };
  const userTelegram = {
    async sendMessage(...args) { userSent.push(args); },
    async sendPhoto(...args) { userSent.push(args); },
  };

  await processAdminUpdate(
    photoUpdate(12, 789, "admin-photo-id", "@trader Mana kerakli rasm"),
    store,
    adminTelegram,
    userTelegram,
    [123, 789],
  );

  assert.equal(userSent[0][0], 456);
  assert.deepEqual([...userSent[0][1]], [4, 5, 6]);
  assert.equal(userSent[0][3], "Mana kerakli rasm");
  assert.equal(store.questions.get("42").status, "answered");
  assert.equal(adminSent.at(-1)[1], "Rasm yuborildi.");

  store.questions.set("43", {
    id: "43",
    userId: 456,
    username: "trader",
    displayName: "Ali",
    question: "Networking Club to‘lov cheki",
    receivedAt: new Date().toISOString(),
    status: "open",
  });
  await processAdminUpdate(
    photoUpdate(13, 789, "admin-photo-id", "@trader Mana taklif havolasi"),
    store,
    adminTelegram,
    userTelegram,
    [123, 789],
    mainMenu,
  );
  assert.deepEqual(userSent[1][4], { reply_markup: mainMenu });
  assert.equal(store.questions.get("43").status, "answered");
});

test("Netlify configuration validates both bot tokens and webhook secrets", () => {
  const valid = {
    TELEGRAM_BOT_TOKEN: "123456:example-token",
    TELEGRAM_WEBHOOK_SECRET: "w".repeat(32),
    ADMIN_BOT_TOKEN: "654321:admin-token",
    ADMIN_WEBHOOK_SECRET: "a".repeat(32),
    ADMIN_TELEGRAM_IDS: "987654321,123456789",
    NETWORKING_CLUB_CARD_NUMBER: "8600 1234 5678 9012",
  };
  assert.equal(
    readWebhookConfig(valid).webhookSecret,
    valid.TELEGRAM_WEBHOOK_SECRET,
  );
  assert.equal(
    readWebhookConfig(valid).networkingClubCardNumber,
    valid.NETWORKING_CLUB_CARD_NUMBER,
  );
  assert.deepEqual(
    readAdminBotConfig(valid).adminTelegramIds,
    [987654321, 123456789],
  );
  assert.throws(() =>
    readWebhookConfig({
      ...valid,
      TELEGRAM_WEBHOOK_SECRET: "replace_with_a_random_secret",
    }),
  );
  assert.throws(() =>
    readAdminBotConfig({ ...valid, ADMIN_TELEGRAM_IDS: "0" }),
  );
  assert.throws(() =>
    readAdminBotConfig({
      ...valid,
      ADMIN_BOT_TOKEN: valid.TELEGRAM_BOT_TOKEN,
    }),
  );
  assert.throws(() =>
    readAdminBotConfig({
      ...valid,
      ADMIN_WEBHOOK_SECRET: valid.TELEGRAM_WEBHOOK_SECRET,
    }),
  );
});
