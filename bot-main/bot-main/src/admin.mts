import type { SupportQuestion, SupportStore } from "./support.mjs";
import type {
  ReplyKeyboard,
  TelegramClient,
  TelegramUpdate,
} from "./telegram.mjs";

const TELEGRAM_MESSAGE_LIMIT = 4000;

function telegramLength(value: string): number {
  return Buffer.byteLength(value, "utf16le") / 2;
}

function truncateTelegramText(value: string, limit: number): string {
  let result = "";
  let length = 0;
  for (const character of value) {
    const characterLength = telegramLength(character);
    if (length + characterLength > limit) break;
    result += character;
    length += characterLength;
  }
  return result;
}

export function formatQuestionNotification(
  question: SupportQuestion,
  limit = TELEGRAM_MESSAGE_LIMIT,
): string {
  const name = question.displayName || `Telegram ID ${question.userId}`;
  const username = question.username ? ` (@${question.username})` : "";
  const recipient = question.username ? `@${question.username}` : String(question.userId);
  const prefix = `🆕 Yangi savol #${question.id}\n${name}${username}\n\n`;
  const suffix = `\n\nJavob: ${recipient} javob matni`;
  const questionText = truncateTelegramText(
    question.question,
    limit - telegramLength(prefix) - telegramLength(suffix),
  );
  return `${prefix}${questionText}${suffix}`;
}

export async function notifyAdmins(
  adminBot: TelegramClient,
  adminTelegramIds: number[],
  question: SupportQuestion,
  photo?: { bytes: Uint8Array; filename: string },
): Promise<void> {
  const notification = formatQuestionNotification(
    question,
    photo ? 1024 : TELEGRAM_MESSAGE_LIMIT,
  );
  let delivered = 0;
  let firstError: unknown;

  for (const adminId of adminTelegramIds) {
    try {
      if (photo) {
        await adminBot.sendPhoto(
          adminId,
          photo.bytes,
          photo.filename,
          notification,
        );
      } else {
        await adminBot.sendMessage(adminId, notification);
      }
      delivered += 1;
    } catch (error) {
      firstError ??= error;
      console.error(`Savol admin ${adminId} ga yuborilmadi:`, error);
    }
  }

  if (delivered === 0) {
    throw firstError ?? new Error("Savol admin botlariga yuborilmadi.");
  }
}

function isPrivateUser(update: TelegramUpdate) {
  const message = update.message;
  const user = message?.from;
  const text = message?.text?.trim() ?? "";
  if (
    !message ||
    message.chat.type !== "private" ||
    !user ||
    user.is_bot ||
    (!text && !message.photo?.length)
  ) {
    return null;
  }
  return { message, user, text };
}

function isCommand(text: string, name: string): boolean {
  return new RegExp(`^/${name}(?:@\\w+)?(?:\\s|$)`, "i").test(text);
}

function parseReply(text: string | undefined, allowEmptyAnswer = false) {
  const match = text?.trim().match(
    /^(@?[A-Za-z0-9_]{5,32}|[1-9]\d{0,19}):?(?:\s+([\s\S]*))?$/,
  );
  if (!match?.[1]) return null;
  const answer = match[2]?.trim() ?? "";
  if (!answer && !allowEmptyAnswer) return null;
  return { recipient: match[1].replace(/^@/, ""), answer };
}

function findOpenQuestion(
  questions: SupportQuestion[],
  recipient: string,
): SupportQuestion | undefined {
  const openQuestions = questions
    .filter((question) => question.status === "open")
    .sort(
      (left, right) =>
        right.receivedAt.localeCompare(left.receivedAt) ||
        right.id.localeCompare(left.id),
    );
  return (
    openQuestions.find(
      (question) =>
        question.username.toLowerCase() === recipient.toLowerCase(),
    ) ??
    (recipient.match(/^[1-9]\d{0,19}$/)
      ? openQuestions.find((question) => String(question.userId) === recipient)
      : undefined)
  );
}

export async function processAdminUpdate(
  update: TelegramUpdate,
  store: SupportStore,
  adminBot: TelegramClient,
  userBot: TelegramClient,
  adminTelegramIds: number[],
  mainMenu?: ReplyKeyboard,
): Promise<void> {
  const context = isPrivateUser(update);
  if (!context) return;
  const { message, user, text } = context;

  if (isCommand(text, "id")) {
    await adminBot.sendMessage(
      user.id,
      `Telegram ID’ingiz: ${user.id}`,
    );
    return;
  }

  if (!adminTelegramIds.includes(user.id)) {
    if (isCommand(text, "start") || isCommand(text, "inbox")) {
      await adminBot.sendMessage(user.id, "Bu admin botdan foydalanishga ruxsatingiz yo‘q.");
    }
    return;
  }

  if (isCommand(text, "start")) {
    await adminBot.sendMessage(
      user.id,
      "Admin bot tayyor.\n/inbox — javob kutilayotgan savollar\n" +
        "Javob: @username matn\n" +
        "Rasmli javob: rasm izohiga @username yozing (matn ixtiyoriy).\n" +
        "Chek tasdiqlansa, havolani @username havola shaklida yuboring.",
    );
    return;
  }

  if (isCommand(text, "inbox")) {
    const questions = (await store.listQuestions())
      .filter((question) => question.status === "open")
      .slice(0, 20);
    if (questions.length === 0) {
      await adminBot.sendMessage(user.id, "Javob kutilayotgan savollar yo‘q.");
      return;
    }
    for (const question of questions) {
      await adminBot.sendMessage(user.id, formatQuestionNotification(question));
    }
    return;
  }

  const photo = message.photo?.at(-1);
  const parsed = photo
    ? parseReply(message.caption, true)
    : parseReply(text);
  if (!parsed) {
    await adminBot.sendMessage(
      user.id,
      photo
        ? "Rasm izohiga @username yozing (matn ixtiyoriy)."
        : "Format: @username javob matni",
    );
    return;
  }
  const { recipient, answer } = parsed;
  if (telegramLength(answer) > TELEGRAM_MESSAGE_LIMIT) {
    await adminBot.sendMessage(user.id, "Javob 4000 belgidan oshmasligi kerak.");
    return;
  }

  const question = findOpenQuestion(await store.listQuestions(), recipient);
  if (!question) {
    await adminBot.sendMessage(user.id, "Bu username uchun javobsiz savol topilmadi.");
    return;
  }

  if (photo) {
    let photoBytes: Uint8Array;
    try {
      photoBytes = await adminBot.downloadFile(photo.file_id);
    } catch (error) {
      console.error("Admin rasmi yuklab olinmadi:", error);
      await adminBot.sendMessage(user.id, "Rasmni yuklab bo‘lmadi, qayta yuboring.");
      return;
    }

    const storedAnswer = answer || "[Rasm]";
    const claimed = await store.claimQuestion(question.id, storedAnswer);
    if (!claimed) {
      await adminBot.sendMessage(user.id, "Savolga javob berib bo‘linmoqda.");
      return;
    }
    try {
      const replyMarkup =
        question.question === "Networking Club to‘lov cheki" && mainMenu
          ? { reply_markup: mainMenu }
          : undefined;
      if (replyMarkup) {
        await userBot.sendPhoto(
          question.userId,
          photoBytes,
          "answer.jpg",
          answer || undefined,
          replyMarkup,
        );
      } else {
        await userBot.sendPhoto(
          question.userId,
          photoBytes,
          "answer.jpg",
          answer || undefined,
        );
      }
    } catch (error) {
      await store.releaseQuestion(question.id, storedAnswer);
      console.error("Admin rasmi foydalanuvchiga yuborilmadi:", error);
      await adminBot.sendMessage(user.id, "Rasm yuborilmadi, savol ochiq qoldi.");
      return;
    }
    if (!(await store.completeQuestion(question.id))) {
      console.error(
        `Telegram photo sent but question ${question.id} could not be marked answered.`,
      );
      await adminBot.sendMessage(
        user.id,
        "Rasm yuborildi, ammo holatni saqlashda xatolik yuz berdi.",
      );
      return;
    }
    await adminBot.sendMessage(user.id, "Rasm yuborildi.");
    return;
  }

  const claimed = await store.claimQuestion(question.id, answer);
  if (!claimed) {
    await adminBot.sendMessage(user.id, "Savolga javob berib bo‘linmoqda.");
    return;
  }
  try {
    const replyMarkup =
      question.question === "Networking Club to‘lov cheki" && mainMenu
        ? { reply_markup: mainMenu }
        : undefined;
    if (replyMarkup) {
      await userBot.sendMessage(question.userId, answer, replyMarkup);
    } else {
      await userBot.sendMessage(question.userId, answer);
    }
  } catch (error) {
    await store.releaseQuestion(question.id, answer);
    console.error("Admin javobini foydalanuvchiga yuborib bo‘lmadi:", error);
    await adminBot.sendMessage(user.id, "Javob yuborilmadi, savol ochiq qoldi.");
    return;
  }

  if (!(await store.completeQuestion(question.id))) {
    console.error(
      `Telegram reply sent but question ${question.id} could not be marked answered.`,
    );
    await adminBot.sendMessage(
      user.id,
      "Javob yuborildi, ammo holatni saqlashda xatolik yuz berdi.",
    );
    return;
  }
  await adminBot.sendMessage(user.id, "Yuborildi.");
}
