import logging
import re
from io import BytesIO
from typing import Any, Dict, Optional, Set, Tuple

from aiogram import Bot, Dispatcher, F, Router
from aiogram.exceptions import TelegramAPIError
from aiogram.filters import Command
from aiogram.types import BufferedInputFile, Message, ReplyKeyboardMarkup

from support_store import SupportStore

TELEGRAM_MESSAGE_LIMIT = 4000
PAYMENT_RECEIPT_QUESTION = "Networking Club to‘lov cheki"


def _telegram_length(text: str) -> int:
    return len(text.encode("utf-16-le")) // 2


def _truncate_telegram_text(text: str, limit: int) -> str:
    result = []
    length = 0
    for character in text:
        character_length = _telegram_length(character)
        if length + character_length > limit:
            break
        result.append(character)
        length += character_length
    return "".join(result)


def format_question(
    question: Dict[str, Any], limit: int = TELEGRAM_MESSAGE_LIMIT
) -> str:
    question_id = question["id"]
    name = question.get("display_name") or f"Telegram ID {question['user_id']}"
    username = f" (@{question['username']})" if question.get("username") else ""
    recipient = f"@{question['username']}" if question.get("username") else str(question["user_id"])
    prefix = f"🆕 Yangi savol #{question_id}\n{name}{username}\n\n"
    suffix = f"\n\nJavob: {recipient} javob matni"
    body = _truncate_telegram_text(
        str(question["question"]),
        limit - _telegram_length(prefix) - _telegram_length(suffix),
    )
    return f"{prefix}{body}{suffix}"


def _is_admin_private(message: Message, admin_ids: Set[int]) -> bool:
    return (
        message.chat.type == "private"
        and message.from_user is not None
        and message.from_user.id in admin_ids
    )


async def handle_admin_command(
    message: Message,
    command: str,
    store: SupportStore,
    admin_ids: Set[int],
) -> None:
    if command == "id":
        if message.chat.type == "private" and message.from_user is not None:
            await message.answer(f"Telegram ID’ingiz: {message.from_user.id}")
        return

    if not _is_admin_private(message, admin_ids):
        if command in {"start", "inbox"}:
            await message.answer("Bu admin botdan foydalanishga ruxsatingiz yo‘q.")
        return

    if command == "start":
        await message.answer(
            "Admin bot tayyor.\n"
            "/inbox — javob kutilayotgan savollar\n"
            "Javob: @username matn\n"
            "Rasmli javob: rasm izohiga @username yozing (matn ixtiyoriy).\n"
            "Chek tasdiqlansa, havolani @username havola shaklida yuboring."
        )
        return

    if command == "inbox":
        questions = [
            question
            for question in store.list_questions()
            if question["status"] == "open"
        ][:20]
        if not questions:
            await message.answer("Javob kutilayotgan savollar yo‘q.")
            return
        for question in questions:
            await message.answer(format_question(question))
        return

    await message.answer("/inbox yoki @username javob matni yuboring.")


def _parse_reply(
    text: Optional[str], allow_empty_answer: bool = False
) -> Optional[Tuple[str, str]]:
    if not text:
        return None
    match = re.fullmatch(
        r"(@?[A-Za-z0-9_]{5,32}|[1-9]\d{0,19}):?(?:\s+([\s\S]*))?",
        text.strip(),
    )
    if not match:
        return None
    answer = (match.group(2) or "").strip()
    if not answer and not allow_empty_answer:
        return None
    return match.group(1).lstrip("@"), answer


def _find_open_question(
    store: SupportStore, recipient: str
) -> Optional[Dict[str, Any]]:
    open_questions = [
        question
        for question in store.list_questions()
        if question["status"] == "open"
    ]
    question = next(
        (
            item
            for item in open_questions
            if item.get("username", "").casefold() == recipient.casefold()
        ),
        None,
    )
    if question is None and recipient.isdecimal():
        question = next(
            (item for item in open_questions if str(item["user_id"]) == recipient),
            None,
        )
    return question


async def handle_admin_answer(
    message: Message,
    store: SupportStore,
    user_bot: Bot,
    admin_ids: Set[int],
    main_menu_markup: Optional[ReplyKeyboardMarkup] = None,
) -> None:
    if not _is_admin_private(message, admin_ids):
        return
    parsed = _parse_reply(message.text)
    if parsed is None:
        await message.answer("Format: @username javob matni")
        return
    recipient, answer = parsed
    if _telegram_length(answer) > TELEGRAM_MESSAGE_LIMIT:
        await message.answer("Javob 4000 belgidan oshmasligi kerak.")
        return

    question = _find_open_question(store, recipient)
    if question is None:
        await message.answer("Bu username uchun javobsiz savol topilmadi.")
        return
    question_id = question["id"]
    if not store.claim_question(question_id, answer):
        await message.answer("Savolga javob berib bo‘linmoqda.")
        return

    send_options = (
        {"reply_markup": main_menu_markup}
        if question["question"] == PAYMENT_RECEIPT_QUESTION and main_menu_markup
        else {}
    )
    try:
        await user_bot.send_message(
            chat_id=question["user_id"],
            text=answer,
            **send_options,
        )
    except TelegramAPIError:
        store.release_question(question_id)
        logging.exception("Admin javobini foydalanuvchiga yuborib bo‘lmadi.")
        await message.answer("Javob yuborilmadi, savol ochiq qoldi.")
        return

    store.complete_question(question_id)
    await message.answer("Yuborildi.")


async def handle_admin_photo(
    message: Message,
    store: SupportStore,
    admin_bot: Bot,
    user_bot: Bot,
    admin_ids: Set[int],
    main_menu_markup: Optional[ReplyKeyboardMarkup] = None,
) -> None:
    if not _is_admin_private(message, admin_ids):
        return
    photos = message.photo
    parsed = _parse_reply(message.caption, allow_empty_answer=True)
    if not photos or parsed is None:
        await message.answer("Rasm izohiga @username yozing (matn ixtiyoriy).")
        return
    recipient, answer = parsed
    question = _find_open_question(store, recipient)
    if question is None:
        await message.answer("Bu username uchun javobsiz savol topilmadi.")
        return

    photo_buffer = BytesIO()
    try:
        await admin_bot.download(photos[-1].file_id, destination=photo_buffer)
    except TelegramAPIError:
        logging.exception("Admin rasmi yuklab olinmadi.")
        await message.answer("Rasmni yuklab bo‘lmadi, qayta yuboring.")
        return

    question_id = question["id"]
    if not store.claim_question(question_id, answer):
        await message.answer("Savolga javob berib bo‘linmoqda.")
        return
    send_options = (
        {"reply_markup": main_menu_markup}
        if question["question"] == PAYMENT_RECEIPT_QUESTION and main_menu_markup
        else {}
    )
    try:
        await user_bot.send_photo(
            question["user_id"],
            BufferedInputFile(photo_buffer.getvalue(), filename="answer.jpg"),
            caption=answer or None,
            **send_options,
        )
    except TelegramAPIError:
        store.release_question(question_id)
        logging.exception("Admin rasmi foydalanuvchiga yuborilmadi.")
        await message.answer("Rasm yuborilmadi, savol ochiq qoldi.")
        return

    store.complete_question(question_id)
    await message.answer("Rasm yuborildi.")


def create_admin_dispatcher(
    store: SupportStore,
    user_bot: Bot,
    admin_bot: Bot,
    admin_ids: Set[int],
    main_menu_markup: Optional[ReplyKeyboardMarkup] = None,
) -> Dispatcher:
    dispatcher = Dispatcher()
    router = Router()

    @router.message(Command("start"))
    async def start(message: Message) -> None:
        await handle_admin_command(message, "start", store, admin_ids)

    @router.message(Command("id"))
    async def show_id(message: Message) -> None:
        await handle_admin_command(message, "id", store, admin_ids)

    @router.message(Command("inbox"))
    async def inbox(message: Message) -> None:
        await handle_admin_command(message, "inbox", store, admin_ids)

    @router.message(F.text)
    async def answer(message: Message) -> None:
        await handle_admin_answer(
            message,
            store,
            user_bot,
            admin_ids,
            main_menu_markup,
        )

    @router.message(F.photo)
    async def photo_answer(message: Message) -> None:
        await handle_admin_photo(
            message,
            store,
            admin_bot,
            user_bot,
            admin_ids,
            main_menu_markup,
        )

    dispatcher.include_router(router)
    return dispatcher


async def notify_admin(
    admin_bot: Bot,
    admin_ids: Set[int],
    question: Dict[str, Any],
    photo: Optional[bytes] = None,
) -> None:
    delivered = 0
    failures = []
    for admin_id in admin_ids:
        try:
            if photo is None:
                await admin_bot.send_message(admin_id, format_question(question))
            else:
                await admin_bot.send_photo(
                    admin_id,
                    BufferedInputFile(photo, filename="question.jpg"),
                    caption=format_question(question, limit=1024),
                )
            delivered += 1
        except TelegramAPIError as error:
            logging.exception("Savol admin %s ga yuborilmadi.", admin_id)
            failures.append(error)
    if delivered == 0 and failures:
        raise failures[0]
