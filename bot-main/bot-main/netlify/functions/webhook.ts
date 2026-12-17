import { timingSafeEqual } from "node:crypto";
import { supportStore } from "../../src/blobs.mjs";
import { readAdminBotConfig, readWebhookConfig } from "../../src/config.mjs";
import {
  createTelegramClient,
  processUpdate,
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
    const config = readWebhookConfig();
    const adminConfig = readAdminBotConfig();
    if (
      !secretsMatch(
        request.headers.get("x-telegram-bot-api-secret-token") ?? undefined,
        config.webhookSecret,
      )
    ) {
      return new Response("Forbidden", { status: 403 });
    }

    const body = await request.text();
    if (!body || body.length > 64_000) {
      return new Response("Invalid request body", { status: 400 });
    }

    const update: unknown = JSON.parse(body);
    if (!isUpdate(update)) {
      return new Response("Invalid Telegram update", { status: 400 });
    }

    await processUpdate(
      update,
      supportStore,
      createTelegramClient(config.telegramToken),
      createTelegramClient(adminConfig.telegramToken),
      adminConfig.adminTelegramIds,
      config.networkingClubCardNumber,
    );
    return new Response("ok");
  } catch (error) {
    console.error("Telegram webhook error:", error);
    return new Response("Webhook processing failed", { status: 500 });
  }
};

export default handler;
