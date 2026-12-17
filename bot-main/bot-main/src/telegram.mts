import type { SupportQuestion, SupportStore } from "./support.mjs";
import { notifyAdmins } from "./admin.mjs";

export const CHANNEL_LABEL = "GANIEV SNR CHANNEL";
export const NETWORKING_LABEL = "Networking Club";
export const NETWORKING_INFO_LABEL = "Networking Club nima?";
export const NETWORKING_JOIN_LABEL = "Networking Clubga qo‘shilish!";
export const BACK_LABEL = "Asosiy Menu";
export const ADMIN_CONTACT_LABEL = "Admin bilan aloqa!";
export const BROKER_LABEL = "Mening Brokerim";
export const INSTAGRAM_LABEL = "INSTAGRAM";
export const PAYMENT_DONE_LABEL = "To‘lov qildim✅";
export const PAYMENT_MAIN_MENU_LABEL = "Asosiy menyuga o‘tish";
export const DEFAULT_NETWORKING_CLUB_CARD_NUMBER = "5614 6819 1379 6045";

export const NETWORKING_INFO =
  "<b>🚀 NETWORKING CLUB</b>\n\n" +
  "Treyding yo‘lida yolg‘iz harakatlanmang!\n\n" +
  "Bu — treydingni o‘rganayotgan, o‘sishga intilayotgan va o‘ziga munosib " +
  "jamoa izlayotgan insonlar uchun maxsus muhit.\n\n" +
  "Klubda sizni:\n\n" +
  "• 15 ta maxsus ta’lim darsi;\n\n" +
  "• Bir maqsad sari harakatlanadigan treyderlar jamoasi;\n\n" +
  "• Tajriba, bilim va g‘oya almashish imkoniyati kutmoqda.\n\n" +
  "<b>Yolg‘iz o‘rganishdan — kuchli jamoa bilan rivojlanishga!</b>";

type InlineKeyboardButton = { text: string; url: string };
export type ReplyKeyboard = {
  keyboard: { text: string }[][];
  resize_keyboard: true;
};

interface TelegramPhoto {
  file_id: string;
}

interface TelegramMessage {
  message_id?: number;
  chat: { id: number; type: string };
  from?: {
    id: number;
    is_bot?: boolean;
    username?: string;
    first_name?: string;
    last_name?: string;
  };
  text?: string;
  caption?: string;
  photo?: TelegramPhoto[];
}

export interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
}

export interface TelegramClient {
  sendMessage(
    chatId: number,
    text: string,
    options?: {
      reply_markup?: ReplyKeyboard | {
        remove_keyboard: true;
      } | {
        inline_keyboard: InlineKeyboardButton[][];
      };
      parse_mode?: "HTML";
    },
  ): Promise<void>;
  sendPhoto(
    chatId: number,
    photo: Uint8Array,
    filename: string,
    caption?: string,
    options?: { reply_markup?: ReplyKeyboard },
  ): Promise<void>;
  downloadFile(fileId: string): Promise<Uint8Array>;
}

export function createTelegramClient(
  token: string,
  fetchImpl: typeof fetch = fetch,
): TelegramClient {
  return {
    async sendMessage(chatId, text, options = {}) {
      const response = await fetchImpl(
        `https://api.telegram.org/bot${token}/sendMessage`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ chat_id: chatId, text, ...options }),
        },
      );
      if (!response.ok) {
        throw new Error(`Telegram sendMessage HTTP ${response.status}`);
      }
      const result: unknown = await response.json();
      if (
        typeof result !== "object" ||
        result === null ||
        !("ok" in result) ||
        result.ok !== true
      ) {
        throw new Error("Telegram sendMessage muvaffaqiyatsiz tugadi.");
      }
    },
    async sendPhoto(chatId, photo, filename, caption, options = {}) {
      const body = new FormData();
      body.set("chat_id", String(chatId));
      const photoBuffer = new ArrayBuffer(photo.byteLength);
      new Uint8Array(photoBuffer).set(photo);
      body.set(
        "photo",
        new Blob([photoBuffer], { type: "image/jpeg" }),
        filename,
      );
      if (caption) body.set("caption", caption);
      if (options?.reply_markup) {
        body.set("reply_markup", JSON.stringify(options.reply_markup));
      }
      const response = await fetchImpl(
        `https://api.telegram.org/bot${token}/sendPhoto`,
        { method: "POST", body },
      );
      if (!response.ok) {
        throw new Error(`Telegram sendPhoto HTTP ${response.status}`);
      }
      const result: unknown = await response.json();
      if (
        typeof result !== "object" ||
        result === null ||
        !("ok" in result) ||
        result.ok !== true
      ) {
        throw new Error("Telegram sendPhoto muvaffaqiyatsiz tugadi.");
      }
    },
    async downloadFile(fileId) {
      const metadataResponse = await fetchImpl(
        `https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(fileId)}`,
      );
      if (!metadataResponse.ok) {
        throw new Error(`Telegram getFile HTTP ${metadataResponse.status}`);
      }
      const metadata: unknown = await metadataResponse.json();
      if (
        typeof metadata !== "object" ||
        metadata === null ||
        !("ok" in metadata) ||
        metadata.ok !== true ||
        !("result" in metadata)
      ) {
        throw new Error("Telegram getFile javobi yaroqsiz.");
      }
      const fileResult = metadata.result;
      if (
        typeof fileResult !== "object" ||
        fileResult === null ||
        !("file_path" in fileResult) ||
        typeof fileResult.file_path !== "string"
      ) {
        throw new Error("Telegram getFile javobi yaroqsiz.");
      }
      const filePath = fileResult.file_path
        .split("/")
        .map(encodeURIComponent)
        .join("/");
      const fileResponse = await fetchImpl(
        `https://api.telegram.org/file/bot${token}/${filePath}`,
      );
      if (!fileResponse.ok) {
        throw new Error(`Telegram faylini yuklab olish HTTP ${fileResponse.status}`);
      }
      return new Uint8Array(await fileResponse.arrayBuffer());
    },
  };
}

export const mainMenu: ReplyKeyboard = {
  keyboard: [
    [{ text: CHANNEL_LABEL }, { text: NETWORKING_LABEL }],
    [{ text: BROKER_LABEL }, { text: INSTAGRAM_LABEL }],
    [{ text: ADMIN_CONTACT_LABEL }],
  ],
  resize_keyboard: true,
};

const networkingMenu: ReplyKeyboard = {
  keyboard: [
    [{ text: NETWORKING_INFO_LABEL }, { text: NETWORKING_JOIN_LABEL }],
    [{ text: BACK_LABEL }],
  ],
  resize_keyboard: true,
};

const paymentMenu: ReplyKeyboard = {
  keyboard: [
    [{ text: PAYMENT_DONE_LABEL }],
    [{ text: PAYMENT_MAIN_MENU_LABEL }],
  ],
  resize_keyboard: true,
};

async function sendLink(
  telegram: TelegramClient,
  chatId: number,
  label: string,
  url: string,
) {
  await telegram.sendMessage(chatId, "Havolani ochish uchun tugmani bosing:", {
    reply_markup: { inline_keyboard: [[{ text: label, url }]] },
  });
}

export async function processUpdate(
  update: TelegramUpdate,
  store: SupportStore,
  telegram: TelegramClient,
  adminTelegram: TelegramClient,
  adminTelegramIds: number[],
  networkingClubCardNumber = "",
): Promise<void> {
  const message = update.message;
  const user = message?.from;
  const text = message?.text?.trim() ?? "";
  const photo = message?.photo?.at(-1);
  if (
    !message ||
    message.chat.type !== "private" ||
    !user ||
    user.is_bot ||
    (!text && !photo)
  ) {
    return;
  }

  const { id: chatId, username, first_name: firstName, last_name: lastName } = user;
  const displayName = [firstName, lastName].filter(Boolean).join(" ");

  if (/^\/start(?:\s|$)/.test(text)) {
    await store.clearWaiting(chatId);
    await telegram.sendMessage(chatId, "Assalomu alaykum!", {
      reply_markup: mainMenu,
    });
    return;
  }

  if (text === CHANNEL_LABEL) {
    await store.clearWaiting(chatId);
    await sendLink(
      telegram,
      chatId,
      "GANIEV SNR CHANNEL’ga o‘tish",
      "https://t.me/+FhvSLU4pJ1s3ZTYy",
    );
    return;
  }

  if (text === NETWORKING_LABEL) {
    await store.clearWaiting(chatId);
    await telegram.sendMessage(chatId, "Networking Club menyusi:", {
      reply_markup: networkingMenu,
    });
    return;
  }

  if (text === NETWORKING_INFO_LABEL) {
    await store.clearWaiting(chatId);
    await telegram.sendMessage(chatId, NETWORKING_INFO, { parse_mode: "HTML" });
    return;
  }

  if (text === NETWORKING_JOIN_LABEL) {
    await store.clearWaiting(chatId);
    const cardNumber =
      networkingClubCardNumber.trim() || DEFAULT_NETWORKING_CLUB_CARD_NUMBER;
    if (!/^(?=.*\d)[0-9 -]{4,40}$/.test(cardNumber)) {
      await telegram.sendMessage(
        chatId,
        "To‘lov kartasi noto‘g‘ri sozlangan. Adminga murojaat qiling.",
      );
      return;
    }
    await telegram.sendMessage(
      chatId,
      "Networking Clubga qo’shilish uchun quyidagi karta raqamiga\n\n" +
        "1 oy uchun 250.000 so’m\n\n" +
        "o’tkazing va pastdagi “To’lov qildim✅” tugmasini bosing.\n\n" +
        `Karta raqam: ${cardNumber}\n\n` +
        "To’lov vozvrat qlinmaydi ‼️",
      { reply_markup: paymentMenu },
    );
    return;
  }

  if (text === PAYMENT_MAIN_MENU_LABEL) {
    await store.clearWaiting(chatId);
    await telegram.sendMessage(chatId, "Asosiy menyu:", {
      reply_markup: mainMenu,
    });
    return;
  }

  if (text === PAYMENT_DONE_LABEL) {
    await store.clearWaiting(chatId);
    await store.setPaymentWaiting(chatId);
    await telegram.sendMessage(chatId, "To‘lov chekini shu yerga jo‘nating⬇️", {
      reply_markup: { remove_keyboard: true },
    });
    return;
  }

  if (text === BACK_LABEL) {
    await store.clearWaiting(chatId);
    await telegram.sendMessage(chatId, "Asosiy menyu:", {
      reply_markup: mainMenu,
    });
    return;
  }

  if (text === BROKER_LABEL) {
    await store.clearWaiting(chatId);
    await sendLink(
      telegram,
      chatId,
      "Mening Brokerim’ga o‘tish",
      "https://puvip.co/la-partners/MzQ8GrxA",
    );
    return;
  }

  if (text === INSTAGRAM_LABEL) {
    await store.clearWaiting(chatId);
    await sendLink(
      telegram,
      chatId,
      "Instagram’ni ochish",
      "https://www.instagram.com/eldorbek.ganiew?gwpx=MWFuZWU5b2g0cDZtZA==",
    );
    return;
  }

  if (text === ADMIN_CONTACT_LABEL) {
    await store.clearWaiting(chatId);
    await store.setWaiting(chatId);
    await telegram.sendMessage(
      chatId,
      "Assalomu aleykum! Sizga nima yordam berishim mumkin?",
    );
    return;
  }

  const isPaymentReceipt = await store.isPaymentWaiting(chatId);
  if (photo) {
    if (!isPaymentReceipt && !(await store.isWaiting(chatId))) return;
    const photoBytes = await telegram.downloadFile(photo.file_id);
    const question: SupportQuestion = {
      id: String(update.update_id),
      userId: chatId,
      username: username ?? "",
      displayName,
      question: isPaymentReceipt
        ? "Networking Club to‘lov cheki"
        : message.caption?.trim() || "Rasm yuborildi",
      receivedAt: new Date().toISOString(),
      status: "open",
    };
    await store.addQuestion(question);
    await notifyAdmins(adminTelegram, adminTelegramIds, question, {
      bytes: photoBytes,
      filename: "question.jpg",
    });
    if (isPaymentReceipt) {
      await store.clearPaymentWaiting(chatId);
      await telegram.sendMessage(
        chatId,
        "Chek adminga yuborildi. Javobni shu chatda kuting.",
        { reply_markup: { remove_keyboard: true } },
      );
      return;
    }
    await telegram.sendMessage(
      chatId,
      "Rasm adminga yuborildi. Yana xabar yuborishingiz mumkin.",
    );
    return;
  }
  if (isPaymentReceipt) {
    await telegram.sendMessage(chatId, "To‘lov chekini rasm qilib yuboring⬇️", {
      reply_markup: { remove_keyboard: true },
    });
    return;
  }
  if (!(await store.isWaiting(chatId))) return;
  if (!text) return;
  if (text.length > 4000) {
    await telegram.sendMessage(chatId, "Savol 4000 belgidan oshmasligi kerak.");
    return;
  }

  const question: SupportQuestion = {
    id: String(update.update_id),
    userId: chatId,
    username: username ?? "",
    displayName,
    question: text,
    receivedAt: new Date().toISOString(),
    status: "open",
  };
  await store.addQuestion(question);
  await notifyAdmins(adminTelegram, adminTelegramIds, question);
  await telegram.sendMessage(
    chatId,
    "Savolingiz adminga yuborildi. Javobni shu chatda olasiz.",
  );
}
