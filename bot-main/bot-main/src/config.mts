export interface WebhookConfig {
  telegramToken: string;
  webhookSecret: string;
  networkingClubCardNumber: string;
}

export interface AdminBotConfig {
  telegramToken: string;
  webhookSecret: string;
  adminTelegramIds: number[];
}

function telegramToken(env: NodeJS.ProcessEnv): string {
  const token = env.TELEGRAM_BOT_TOKEN?.trim() ?? "";
  if (!token || token === "put_your_bot_token_here") {
    throw new Error("TELEGRAM_BOT_TOKEN muhit o‘zgaruvchisi sozlanmagan.");
  }
  return token;
}

export function readWebhookConfig(
  env: NodeJS.ProcessEnv = process.env,
): WebhookConfig {
  const webhookSecret = env.TELEGRAM_WEBHOOK_SECRET?.trim() ?? "";
  if (
    webhookSecret.length < 32 ||
    webhookSecret.length > 256 ||
    !/^[A-Za-z0-9_-]+$/.test(webhookSecret) ||
    webhookSecret === "replace_with_a_random_secret"
  ) {
    throw new Error(
      "TELEGRAM_WEBHOOK_SECRET 32–256 ta lotin harfi, raqam, _ yoki - dan iborat bo‘lishi kerak.",
    );
  }
  return {
    telegramToken: telegramToken(env),
    webhookSecret,
    networkingClubCardNumber: env.NETWORKING_CLUB_CARD_NUMBER?.trim() ?? "",
  };
}

export function readAdminBotConfig(
  env: NodeJS.ProcessEnv = process.env,
): AdminBotConfig {
  const token = env.ADMIN_BOT_TOKEN?.trim() ?? "";
  const webhookSecret = env.ADMIN_WEBHOOK_SECRET?.trim() ?? "";
  const adminIds = (
    env.ADMIN_TELEGRAM_IDS?.trim() ||
    env.ADMIN_TELEGRAM_ID?.trim() ||
    ""
  )
    .split(",")
    .map((id) => id.trim());

  if (!token || token === "put_your_admin_bot_token_here") {
    throw new Error(
      "ADMIN_BOT_TOKEN muhit o‘zgaruvchisi sozlanmagan.",
    );
  }
  if (token === telegramToken(env)) {
    throw new Error("ADMIN_BOT_TOKEN asosiy bot tokenidan alohida bo‘lishi kerak.");
  }
  if (
    webhookSecret.length < 32 ||
    webhookSecret.length > 256 ||
    !/^[A-Za-z0-9_-]+$/.test(webhookSecret) ||
    webhookSecret === "replace_with_a_random_secret"
  ) {
    throw new Error(
      "ADMIN_WEBHOOK_SECRET 32–256 ta lotin harfi, raqam, _ yoki - dan iborat bo‘lishi kerak.",
    );
  }
  if (webhookSecret === env.TELEGRAM_WEBHOOK_SECRET) {
    throw new Error("ADMIN_WEBHOOK_SECRET asosiy webhook secret’dan farq qilishi kerak.");
  }
  if (
    adminIds.length < 1 ||
    adminIds.length > 10 ||
    adminIds.some(
      (id) =>
        !/^[1-9]\d{0,19}$/.test(id) ||
        !Number.isSafeInteger(Number(id)),
    ) ||
    new Set(adminIds).size !== adminIds.length
  ) {
    throw new Error(
      "ADMIN_TELEGRAM_IDS’da 1–10 ta takrorlanmagan, to‘g‘ri Telegram ID bo‘lishi kerak.",
    );
  }

  return {
    telegramToken: token,
    webhookSecret,
    adminTelegramIds: adminIds.map(Number),
  };
}
