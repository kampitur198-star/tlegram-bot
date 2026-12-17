import asyncio
import logging
import os
import re
from io import BytesIO
from typing import Optional

from aiogram import Bot, Dispatcher, F
from aiogram.enums import ParseMode
from aiogram.exceptions import TelegramAPIError
from aiogram.filters import CommandStart
from dotenv import load_dotenv
from aiogram.types import (
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    KeyboardButton,
    Message,
    ReplyKeyboardMarkup,
    ReplyKeyboardRemove,
)

from admin_bot import (
    PAYMENT_RECEIPT_QUESTION,
    create_admin_dispatcher,
    notify_admin,
)
from support_store import SupportStore

CHANNEL_LABEL = "GANIEV SNR CHANNEL"
NETWORKING_LABEL = "Networking Club"
NETWORKING_INFO_LABEL = "Networking Club nima?"
NETWORKING_JOIN_LABEL = "Networking Clubga qo‘shilish!"
BACK_LABEL = "Asosiy Menu"
ADMIN_CONTACT_LABEL = "Admin bilan aloqa!"
BROKER_LABEL = "Mening Brokerim"
INSTAGRAM_LABEL = "INSTAGRAM"
PAYMENT_DONE_LABEL = "To‘lov qildim✅"
PAYMENT_MAIN_MENU_LABEL = "Asosiy menyuga o‘tish"
DEFAULT_NETWORKING_CLUB_CARD_NUMBER = "5614 6819 1379 6045"

support_store: Optional[SupportStore] = None
support_admin_bot: Optional[Bot] = None
admin_telegram_ids: Optional[set[int]] = None

MAIN_MENU = ReplyKeyboardMarkup(
    keyboard=[
        [KeyboardButton(text=CHANNEL_LABEL), KeyboardButton(text=NETWORKING_LABEL)],
        [KeyboardButton(text=BROKER_LABEL), KeyboardButton(text=INSTAGRAM_LABEL)],
        [KeyboardButton(text=ADMIN_CONTACT_LABEL)],
    ],
    resize_keyboard=True,
)

NETWORKING_MENU = ReplyKeyboardMarkup(
    keyboard=[
        [
            KeyboardButton(text=NETWORKING_INFO_LABEL),
            KeyboardButton(text=NETWORKING_JOIN_LABEL),
        ],
        [KeyboardButton(text=BACK_LABEL)],
    ],
    resize_keyboard=True,
)

PAYMENT_KEYBOARD = ReplyKeyboardMarkup(
    keyboard=[
        [KeyboardButton(text=PAYMENT_DONE_LABEL)],
        [KeyboardButton(text=PAYMENT_MAIN_MENU_LABEL)],
    ],
    resize_keyboard=True,
)

dp = Dispatcher()


def _store() -> SupportStore:
    if support_store is None:
        raise RuntimeError("Yordam savollari ombori ishga tushirilmagan.")
    return support_store


def _clear_support_waiting(message: Message) -> None:
    if message.from_user is not None:
        _store().clear_waiting(message.from_user.id)


@dp.message(CommandStart())
async def start(message: Message) -> None:
    _clear_support_waiting(message)
    await message.answer("Assalomu alaykum!", reply_markup=MAIN_MENU)


async def send_link(message: Message, label: str, url: str) -> None:
    keyboard = InlineKeyboardMarkup(
        inline_keyboard=[[InlineKeyboardButton(text=label, url=url)]]
    )
    await message.answer("Havolani ochish uchun tugmani bosing:", reply_markup=keyboard)


@dp.message(F.text == CHANNEL_LABEL)
async def channel(message: Message) -> None:
    _clear_support_waiting(message)
    await send_link(
        message,
        "GANIEV SNR CHANNEL’ga o‘tish",
        "https://t.me/+FhvSLU4pJ1s3ZTYy",
    )


@dp.message(F.text == NETWORKING_LABEL)
async def networking_club(message: Message) -> None:
    _clear_support_waiting(message)
    await message.answer("Networking Club menyusi:", reply_markup=NETWORKING_MENU)


@dp.message(F.text == NETWORKING_INFO_LABEL)
async def networking_info(message: Message) -> None:
    _clear_support_waiting(message)
    await message.answer(
        "<b>🚀 NETWORKING CLUB</b>\n\n"
        "Treyding yo‘lida yolg‘iz harakatlanmang!\n\n"
        "Bu — treydingni o‘rganayotgan, o‘sishga intilayotgan va o‘ziga munosib "
        "jamoa izlayotgan insonlar uchun maxsus muhit.\n\n"
        "Klubda sizni:\n\n"
        "• 15 ta maxsus ta’lim darsi;\n\n"
        "• Bir maqsad sari harakatlanadigan treyderlar jamoasi;\n\n"
        "• Tajriba, bilim va g‘oya almashish imkoniyati kutmoqda.\n\n"
        "<b>Yolg‘iz o‘rganishdan — kuchli jamoa bilan rivojlanishga!</b>",
        parse_mode=ParseMode.HTML,
    )


@dp.message(F.text == NETWORKING_JOIN_LABEL)
async def networking_join(message: Message) -> None:
    _clear_support_waiting(message)
    card_number = (
        os.getenv("NETWORKING_CLUB_CARD_NUMBER", "").strip()
        or DEFAULT_NETWORKING_CLUB_CARD_NUMBER
    )
    if not re.fullmatch(r"(?=.*\d)[0-9 -]{4,40}", card_number):
        await message.answer("To‘lov kartasi noto‘g‘ri sozlangan. Adminga murojaat qiling.")
        return
    await message.answer(
        "Networking Clubga qo’shilish uchun quyidagi karta raqamiga\n\n"
        "1 oy uchun 250.000 so’m\n\n"
        "o’tkazing va pastdagi “To’lov qildim✅” tugmasini bosing.\n\n"
        f"Karta raqam: {card_number}\n\n"
        "To’lov vozvrat qlinmaydi ‼️",
        reply_markup=PAYMENT_KEYBOARD,
    )


@dp.message(F.text == BACK_LABEL)
async def back_to_main_menu(message: Message) -> None:
    _clear_support_waiting(message)
    await message.answer("Asosiy menyu:", reply_markup=MAIN_MENU)


@dp.message(F.text == BROKER_LABEL)
async def broker(message: Message) -> None:
    _clear_support_waiting(message)
    await send_link(
        message,
        "Mening Brokerim’ga o‘tish",
        "https://puvip.co/la-partners/MzQ8GrxA",
    )


@dp.message(F.text == INSTAGRAM_LABEL)
async def instagram(message: Message) -> None:
    _clear_support_waiting(message)
    await send_link(
        message,
        "Instagram’ni ochish",
        "https://www.instagram.com/eldorbek.ganiew?gwpx=MWFuZWU5b2g0cDZtZA==",
    )


@dp.message(F.text == ADMIN_CONTACT_LABEL)
async def admin_contact(message: Message) -> None:
    if message.from_user is None:
        return
    _store().clear_waiting(message.from_user.id)
    _store().set_waiting(message.from_user.id)
    await message.answer("Assalomu aleykum! Sizga nima yordam berishim mumkin?")


@dp.message(F.text == PAYMENT_MAIN_MENU_LABEL)
async def payment_main_menu(message: Message) -> None:
    _clear_support_waiting(message)
    await message.answer("Asosiy menyu:", reply_markup=MAIN_MENU)


@dp.message(F.text == PAYMENT_DONE_LABEL)
async def payment_done(message: Message) -> None:
    if message.from_user is None:
        return
    _store().clear_waiting(message.from_user.id)
    _store().set_payment_waiting(message.from_user.id)
    await message.answer(
        "To‘lov chekini shu yerga jo‘nating⬇️",
        reply_markup=ReplyKeyboardRemove(),
    )


@dp.message(F.text)
async def support_question(message: Message) -> None:
    user = message.from_user
    text = (message.text or "").strip()
    if user is None:
        return
    if _store().is_payment_waiting(user.id):
        await message.answer(
            "To‘lov chekini rasm qilib yuboring⬇️",
            reply_markup=ReplyKeyboardRemove(),
        )
        return
    if not _store().is_waiting(user.id):
        return
    if not text:
        await message.answer("Savolingizni yozib yuboring.")
        return

    question_id = _store().add_question(
        user_id=user.id,
        username=user.username or "",
        display_name=user.full_name,
        question=text,
    )
    question = _store().get_question(question_id)
    if question is None:
        raise RuntimeError("Saqlangan savolni topib bo‘lmadi.")

    if support_admin_bot is None or admin_telegram_ids is None:
        raise RuntimeError("Admin Telegram bot ishga tushirilmagan.")
    try:
        await notify_admin(support_admin_bot, admin_telegram_ids, question)
    except TelegramAPIError:
        logging.exception("Savol admin Telegram botiga yuborilmadi.")
        await message.answer(
            "Savolingiz saqlandi, lekin admin botga bildirishnoma yuborilmadi. "
            "Admin botda /start yuborilganini tekshiring; savol /inbox’da turadi."
        )
        return
    await message.answer("Savolingiz adminga yuborildi. Javobni shu chatda olasiz.")


@dp.message(F.photo)
async def support_photo(message: Message, bot: Bot) -> None:
    user = message.from_user
    photos = message.photo
    if user is None or not photos:
        return
    is_payment_receipt = _store().is_payment_waiting(user.id)
    if not is_payment_receipt and not _store().is_waiting(user.id):
        return

    photo_buffer = BytesIO()
    try:
        await bot.download(photos[-1].file_id, destination=photo_buffer)
    except TelegramAPIError:
        logging.exception("Foydalanuvchi rasmi yuklab olinmadi.")
        await message.answer("Rasmni qabul qilib bo‘lmadi. Iltimos, qayta yuboring.")
        return

    question_id = _store().add_question(
        user_id=user.id,
        username=user.username or "",
        display_name=user.full_name,
        question=(
            PAYMENT_RECEIPT_QUESTION
            if is_payment_receipt
            else (message.caption or "").strip() or "Rasm yuborildi"
        ),
    )
    question = _store().get_question(question_id)
    if question is None:
        raise RuntimeError("Saqlangan rasm savolini topib bo‘lmadi.")

    if support_admin_bot is None or admin_telegram_ids is None:
        raise RuntimeError("Admin Telegram bot ishga tushirilmagan.")
    try:
        await notify_admin(
            support_admin_bot,
            admin_telegram_ids,
            question,
            photo_buffer.getvalue(),
        )
    except TelegramAPIError:
        logging.exception("Rasm admin Telegram botiga yuborilmadi.")
        await message.answer(
            "Rasm adminga yuborilmadi. Admin botda /start yuborilganini "
            "tekshirib, rasmni qayta yuboring."
        )
        return
    if is_payment_receipt:
        _store().clear_payment_waiting(user.id)
        await message.answer(
            "Chek adminga yuborildi. Javobni shu chatda kuting.",
            reply_markup=ReplyKeyboardRemove(),
        )
        return
    await message.answer("Rasm adminga yuborildi. Yana xabar yuborishingiz mumkin.")


async def main() -> None:
    load_dotenv()
    token = os.getenv("TELEGRAM_BOT_TOKEN", "").strip()
    if not token or token == "put_your_bot_token_here":
        raise RuntimeError(
            "TELEGRAM_BOT_TOKEN ni muhit o‘zgaruvchisi yoki loyiha .env fayliga kiriting."
        )
    admin_token = os.getenv("ADMIN_BOT_TOKEN", "").strip()
    if not admin_token or admin_token == "put_your_admin_bot_token_here":
        raise RuntimeError("ADMIN_BOT_TOKEN ni .env fayliga kiriting.")
    if admin_token == token:
        raise RuntimeError("ADMIN_BOT_TOKEN asosiy bot tokenidan alohida bo‘lishi kerak.")
    admin_ids_raw = (
        os.getenv("ADMIN_TELEGRAM_IDS")
        or os.getenv("ADMIN_TELEGRAM_ID", "")
    ).strip()
    admin_id_parts = [value.strip() for value in admin_ids_raw.split(",")]
    if (
        not admin_id_parts
        or len(admin_id_parts) > 10
        or any(not re.fullmatch(r"[1-9]\d{0,19}", value) for value in admin_id_parts)
        or len(set(admin_id_parts)) != len(admin_id_parts)
    ):
        raise RuntimeError(
            "ADMIN_TELEGRAM_IDS ga vergul bilan ajratilgan 1–10 ta Telegram ID kiriting."
        )
    configured_admin_ids = {int(value) for value in admin_id_parts}

    if hasattr(os, "umask"):
        os.umask(0o077)
    global support_store
    global support_admin_bot
    global admin_telegram_ids
    store = SupportStore(os.getenv("SUPPORT_DB_PATH", ".data/support.sqlite3"))
    support_store = store

    async with Bot(token=token) as bot, Bot(token=admin_token) as admin_bot:
        support_admin_bot = admin_bot
        admin_telegram_ids = configured_admin_ids
        admin_dispatcher = create_admin_dispatcher(
            store,
            bot,
            admin_bot,
            configured_admin_ids,
            MAIN_MENU,
        )
        polling_tasks = [
            asyncio.create_task(dp.start_polling(bot)),
            asyncio.create_task(admin_dispatcher.start_polling(admin_bot)),
        ]
        try:
            await asyncio.gather(*polling_tasks)
        finally:
            for task in polling_tasks:
                if not task.done():
                    task.cancel()
            await asyncio.gather(*polling_tasks, return_exceptions=True)


if __name__ == "__main__":
    asyncio.run(main())
