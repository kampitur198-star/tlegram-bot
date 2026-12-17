import { timingSafeEqual } from "node:crypto";
import { supportStore } from "../../src/blobs.mjs";
import {
  readAdminBotConfig,
  readWebhookConfig,
} from "../../src/config.mjs";
import { processAdminUpdate } from "../../src/admin.mjs";
import {
  createTelegramClient,
  mainMenu,
  type TelegramUpdate,
} from "../../src/telegram.mjs";

function isUpdate(value: unknown): value is TelegramUpdate {
  return (
    typeof value === "object" &&
    value !== null &&
    "update_id" in value &&
    typeof value.update_id === "number" &&
    Number.isInteger(value.update_id)
  );
}

function secretsMatch(received: string | undefined, expected: string): boolean {
  if (!received) return false;
  const left = Buffer.from(received);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

const handler = async (request: Request): Promise<Response> => {
  if (request.method !== "POST") {
    return new Response("Method not allowed", {
      status: 405,
      headers: { Allow: "POST" },
    });
  }

  try {
    const adminConfig = readAdminBotConfig();
    if (
      !secretsMatch(
        request.headers.get("x-telegram-bot-api-secret-token") ?? undefined,
        adminConfig.webhookSecret,
      )
    ) {
      return new Response("Forbidden", { status: 403 });
    }

    const body = await request.text();
    if (!body || body.length > 64_000) {
      return new Response("Invalid request body", { status: 400 });
    }

    let update: unknown;
    try {
      update = JSON.parse(body);
    } catch {
      return new Response("Invalid JSON", { status: 400 });
    }
    if (!isUpdate(update)) {
      return new Response("Invalid Telegram update", { status: 400 });
    }

    const userConfig = readWebhookConfig();
    await processAdminUpdate(
      update,
      supportStore,
      createTelegramClient(adminConfig.telegramToken),
      createTelegramClient(userConfig.telegramToken),
      adminConfig.adminTelegramIds,
      mainMenu,
    );
    return new Response("ok");
  } catch (error) {
    console.error("Admin Telegram webhook error:", error);
    return new Response("Webhook processing failed", { status: 500 });
  }
};

export default handler;
