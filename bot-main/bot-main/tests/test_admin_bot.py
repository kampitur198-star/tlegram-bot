import os
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from typing import BinaryIO, Optional
from unittest.mock import patch

import bot
from admin_bot import (
    format_question,
    handle_admin_answer,
    handle_admin_command,
    handle_admin_photo,
    notify_admin,
)
from support_store import SupportStore


class FakeBot:
    def __init__(self) -> None:
        self.sent_messages = []
        self.sent_photos = []

    async def send_message(self, chat_id: int, text: str, **kwargs: object) -> None:
        self.sent_messages.append((chat_id, text, kwargs))

    async def send_photo(
        self, chat_id: int, photo: object, caption: Optional[str] = None, **kwargs: object
    ) -> None:
        self.sent_photos.append((chat_id, photo, caption, kwargs))

    async def download(self, file_id: str, destination: BinaryIO) -> BinaryIO:
        destination.write(b"test image")
        return destination


class FakeMessage:
    def __init__(
        self,
        user_id: int,
        text: str = "",
        caption: Optional[str] = None,
    ) -> None:
        self.from_user = SimpleNamespace(
            id=user_id,
            username="trader",
            full_name="Test User",
        )
        self.chat = SimpleNamespace(type="private")
        self.text = text
        self.photo = []
        self.caption = caption
        self.answers = []

    async def answer(self, text: str, **kwargs: object) -> None:
        self.answers.append((text, kwargs))


class AdminBotTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        self.temp_dir = tempfile.TemporaryDirectory()
        self.store = SupportStore(str(Path(self.temp_dir.name) / "support.sqlite3"))
        self.user_bot = FakeBot()
        self.admin_bot = FakeBot()

    async def asyncTearDown(self) -> None:
        self.temp_dir.cleanup()

    async def test_username_and_answer_routes_to_latest_question(self) -> None:
        old_question_id = self.store.add_question(456, "trader", "Ali", "Eski savol")
        latest_question_id = self.store.add_question(456, "trader", "Ali", "Yangi savol")
        allowed_admins = {123, 789}
        answer = FakeMessage(789, "@TRADER Javob tayyor")
        await handle_admin_answer(answer, self.store, self.user_bot, allowed_admins)
        self.assertEqual(self.user_bot.sent_messages[0][:2], (456, "Javob tayyor"))
        self.assertEqual(self.store.get_question(latest_question_id)["status"], "answered")
        self.assertEqual(self.store.get_question(old_question_id)["status"], "open")
        self.assertEqual(answer.answers[0][0], "Yuborildi.")

    async def test_username_reply_requires_known_open_question(self) -> None:
        message = FakeMessage(789, "@unknown Javob")

        await handle_admin_answer(message, self.store, self.user_bot, {789})

        self.assertEqual(self.user_bot.sent_messages, [])
        self.assertEqual(
            message.answers[0][0],
            "Bu username uchun javobsiz savol topilmadi.",
        )

    async def test_admin_can_send_a_photo_reply_by_username(self) -> None:
        question_id = self.store.add_question(456, "trader", "Ali", "Savol")
        message = FakeMessage(789, caption="@trader Mana kerakli rasm")
        message.photo = [SimpleNamespace(file_id="admin-photo-id")]

        await handle_admin_photo(
            message,
            self.store,
            self.admin_bot,
            self.user_bot,
            {789},
        )

        self.assertEqual(self.user_bot.sent_photos[0][0], 456)
        self.assertEqual(self.user_bot.sent_photos[0][2], "Mana kerakli rasm")
        self.assertEqual(self.store.get_question(question_id)["status"], "answered")
        self.assertEqual(message.answers[0][0], "Rasm yuborildi.")

        photo_only_question = self.store.add_question(456, "trader", "Ali", "Savol 2")
        photo_only = FakeMessage(789, caption="@trader")
        photo_only.photo = [SimpleNamespace(file_id="admin-photo-id-2")]
        await handle_admin_photo(
            photo_only,
            self.store,
            self.admin_bot,
            self.user_bot,
            {789},
        )

        self.assertIsNone(self.user_bot.sent_photos[1][2])
        self.assertEqual(
            self.store.get_question(photo_only_question)["status"],
            "answered",
        )

        receipt_question = self.store.add_question(
            456,
            "trader",
            "Ali",
            "Networking Club to‘lov cheki",
        )
        receipt_reply = FakeMessage(789, caption="@trader")
        receipt_reply.photo = [SimpleNamespace(file_id="admin-photo-receipt")]
        await handle_admin_photo(
            receipt_reply,
            self.store,
            self.admin_bot,
            self.user_bot,
            {789},
            bot.MAIN_MENU,
        )
        self.assertEqual(
            self.user_bot.sent_photos[2][3]["reply_markup"],
            bot.MAIN_MENU,
        )
        self.assertEqual(
            self.store.get_question(receipt_question)["status"],
            "answered",
        )

    async def test_admin_inbox_lists_open_questions(self) -> None:
        question_id = self.store.add_question(456, "trader", "Ali", "Savol")
        message = FakeMessage(123, "/inbox")

        await handle_admin_command(
            message,
            "inbox",
            self.store,
            {123, 789},
        )

        self.assertIn(f"Yangi savol #{question_id}", message.answers[0][0])
        self.assertIn("Javob: @trader javob matni", message.answers[0][0])

    async def test_question_is_notified_to_both_admins_with_username_format(self) -> None:
        question_id = self.store.add_question(456, "trader", "Ali", "Savol")
        question = self.store.get_question(question_id)

        await notify_admin(self.admin_bot, {123, 789}, question)

        self.assertEqual(
            [sent[0] for sent in self.admin_bot.sent_messages],
            [123, 789],
        )
        self.assertIn("Javob: @trader javob matni", self.admin_bot.sent_messages[0][1])

    async def test_support_question_notifies_admin_bot(self) -> None:
        previous_store = bot.support_store
        previous_admin_bot = bot.support_admin_bot
        previous_admin_ids = bot.admin_telegram_ids
        bot.support_store = self.store
        bot.support_admin_bot = self.admin_bot
        bot.admin_telegram_ids = {123, 789}
        try:
            user = SimpleNamespace(
                id=5678,
                username="new_user",
                full_name="New User",
            )
            contact_message = FakeMessage(user.id, bot.ADMIN_CONTACT_LABEL)
            contact_message.from_user = user
            await bot.admin_contact(contact_message)
            self.assertEqual(
                contact_message.answers[0][0],
                "Assalomu aleykum! Sizga nima yordam berishim mumkin?",
            )

            question_message = FakeMessage(user.id, "Savolim bor")
            question_message.from_user = user
            await bot.support_question(question_message)
            question = self.store.list_questions()[0]
            self.assertEqual(question["question"], "Savolim bor")
            self.assertEqual(
                [sent[0] for sent in self.admin_bot.sent_messages],
                [123, 789],
            )
            self.assertIn(
                f"Yangi savol #{question['id']}",
                self.admin_bot.sent_messages[0][1],
            )
            self.assertEqual(
                question_message.answers[0][0],
                "Savolingiz adminga yuborildi. Javobni shu chatda olasiz.",
            )
            self.assertTrue(self.store.is_waiting(user.id))

            next_question = FakeMessage(user.id, "Yana bir savol")
            next_question.from_user = user
            await bot.support_question(next_question)
            self.assertEqual(len(self.store.list_questions()), 2)
            self.assertEqual(
                [sent[0] for sent in self.admin_bot.sent_messages],
                [123, 789, 123, 789],
            )

            menu_message = FakeMessage(user.id, bot.CHANNEL_LABEL)
            menu_message.from_user = user
            await bot.channel(menu_message)
            self.assertFalse(self.store.is_waiting(user.id))
        finally:
            bot.support_store = previous_store
            bot.support_admin_bot = previous_admin_bot
            bot.admin_telegram_ids = previous_admin_ids

    async def test_support_photo_is_sent_to_both_admins_and_keeps_mode_active(self) -> None:
        previous_store = bot.support_store
        previous_admin_bot = bot.support_admin_bot
        previous_admin_ids = bot.admin_telegram_ids
        bot.support_store = self.store
        bot.support_admin_bot = self.admin_bot
        bot.admin_telegram_ids = {123, 789}
        try:
            user = SimpleNamespace(
                id=5678,
                username="new_user",
                full_name="New User",
            )
            self.store.set_waiting(user.id)
            photo_message = FakeMessage(user.id, caption="Hisobim rasmi")
            photo_message.from_user = user
            photo_message.photo = [SimpleNamespace(file_id="photo-file-id")]

            await bot.support_photo(photo_message, self.user_bot)

            question = self.store.list_questions()[0]
            self.assertEqual(question["question"], "Hisobim rasmi")
            self.assertEqual(
                [sent[0] for sent in self.admin_bot.sent_photos],
                [123, 789],
            )
            self.assertIn("@new_user", self.admin_bot.sent_photos[0][2])
            self.assertTrue(self.store.is_waiting(user.id))
            self.assertEqual(
                photo_message.answers[0][0],
                "Rasm adminga yuborildi. Yana xabar yuborishingiz mumkin.",
            )
        finally:
            bot.support_store = previous_store
            bot.support_admin_bot = previous_admin_bot
            bot.admin_telegram_ids = previous_admin_ids

    async def test_payment_receipt_is_sent_for_manual_admin_approval(self) -> None:
        previous_store = bot.support_store
        previous_admin_bot = bot.support_admin_bot
        previous_admin_ids = bot.admin_telegram_ids
        bot.support_store = self.store
        bot.support_admin_bot = self.admin_bot
        bot.admin_telegram_ids = {123, 789}
        try:
            user = SimpleNamespace(
                id=5678,
                username="new_user",
                full_name="New User",
            )
            join_message = FakeMessage(user.id, bot.NETWORKING_JOIN_LABEL)
            join_message.from_user = user
            with patch.dict(os.environ, {"NETWORKING_CLUB_CARD_NUMBER": ""}):
                await bot.networking_join(join_message)
            self.assertIn(
                "Networking Clubga qo’shilish uchun quyidagi karta raqamiga\n\n"
                "1 oy uchun 250.000 so’m\n\n"
                "o’tkazing va pastdagi “To’lov qildim✅” tugmasini bosing.\n\n"
                "Karta raqam: 5614 6819 1379 6045\n\n"
                "To’lov vozvrat qlinmaydi ‼️",
                join_message.answers[0][0],
            )
            self.assertEqual(
                [
                    row[0].text
                    for row in join_message.answers[0][1]["reply_markup"].keyboard
                ],
                [bot.PAYMENT_DONE_LABEL, bot.PAYMENT_MAIN_MENU_LABEL],
            )

            main_menu_click = FakeMessage(user.id, bot.PAYMENT_MAIN_MENU_LABEL)
            main_menu_click.from_user = user
            await bot.payment_main_menu(main_menu_click)
            self.assertEqual(
                main_menu_click.answers[0][1]["reply_markup"],
                bot.MAIN_MENU,
            )

            payment_click = FakeMessage(user.id, bot.PAYMENT_DONE_LABEL)
            payment_click.from_user = user
            await bot.payment_done(payment_click)
            self.assertTrue(self.store.is_payment_waiting(user.id))
            self.assertEqual(
                payment_click.answers[0][1]["reply_markup"].remove_keyboard,
                True,
            )
            self.assertEqual(
                payment_click.answers[0][0],
                "To‘lov chekini shu yerga jo‘nating⬇️",
            )

            receipt = FakeMessage(user.id, caption="To‘lov cheki")
            receipt.from_user = user
            receipt.photo = [SimpleNamespace(file_id="receipt-photo")]
            await bot.support_photo(receipt, self.user_bot)

            question = self.store.list_questions()[0]
            self.assertEqual(question["question"], "Networking Club to‘lov cheki")
            self.assertFalse(self.store.is_payment_waiting(user.id))
            self.assertEqual(
                [item[0] for item in self.admin_bot.sent_photos],
                [123, 789],
            )
            self.assertTrue(
                receipt.answers[0][1]["reply_markup"].remove_keyboard
            )

            admin_reply = FakeMessage(789, "@new_user https://t.me/club-invite")
            await handle_admin_answer(
                admin_reply,
                self.store,
                self.user_bot,
                {123, 789},
                bot.MAIN_MENU,
            )
            self.assertEqual(
                self.user_bot.sent_messages[-1][:2],
                (user.id, "https://t.me/club-invite"),
            )
            self.assertEqual(
                self.user_bot.sent_messages[-1][2]["reply_markup"],
                bot.MAIN_MENU,
            )
            self.assertEqual(
                self.store.get_question(question["id"])["status"],
                "answered",
            )
        finally:
            bot.support_store = previous_store
            bot.support_admin_bot = previous_admin_bot
            bot.admin_telegram_ids = previous_admin_ids

    def test_question_notification_fits_telegram_message_limit(self) -> None:
        formatted = format_question(
            {
                "id": 1,
                "user_id": 456,
                "username": "trader",
                "display_name": "Ali",
                "question": "😀" * 5000,
            }
        )
        self.assertLessEqual(len(formatted.encode("utf-16-le")) // 2, 4000)


if __name__ == "__main__":
    unittest.main()
