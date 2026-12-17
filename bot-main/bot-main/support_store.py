import sqlite3
from contextlib import closing
from pathlib import Path
from typing import Any, Dict, List, Optional


class SupportStore:
    def __init__(self, path: str) -> None:
        self.path = path
        Path(path).expanduser().parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.initialize()

    def _connect(self) -> sqlite3.Connection:
        connection = sqlite3.connect(self.path, timeout=15)
        connection.row_factory = sqlite3.Row
        return connection

    def initialize(self) -> None:
        with closing(self._connect()) as connection:
            connection.execute("PRAGMA journal_mode = WAL")
            with connection:
                connection.execute(
                    """
                    CREATE TABLE IF NOT EXISTS support_questions (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        user_id INTEGER NOT NULL,
                        username TEXT NOT NULL DEFAULT '',
                        display_name TEXT NOT NULL DEFAULT '',
                        question TEXT NOT NULL,
                        received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                        status TEXT NOT NULL DEFAULT 'open'
                            CHECK (status IN ('open', 'replying', 'answered')),
                        answer TEXT,
                        replied_at TEXT
                    )
                    """
                )
                connection.execute(
                    """
                    CREATE TABLE IF NOT EXISTS support_waiting_users (
                        user_id INTEGER PRIMARY KEY,
                        started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                    )
                    """
                )
                connection.execute(
                    """
                    CREATE TABLE IF NOT EXISTS support_payment_waiting_users (
                        user_id INTEGER PRIMARY KEY,
                        started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                    )
                    """
                )
                connection.execute(
                    """
                    CREATE INDEX IF NOT EXISTS support_questions_status_id
                    ON support_questions(status, id DESC)
                    """
                )
                connection.execute(
                    "UPDATE support_questions SET status = 'open' WHERE status = 'replying'"
                )

    def set_waiting(self, user_id: int) -> None:
        with closing(self._connect()) as connection:
            with connection:
                connection.execute(
                    "INSERT OR REPLACE INTO support_waiting_users(user_id) VALUES (?)",
                    (user_id,),
                )
                connection.execute(
                    "DELETE FROM support_payment_waiting_users WHERE user_id = ?",
                    (user_id,),
                )

    def set_payment_waiting(self, user_id: int) -> None:
        with closing(self._connect()) as connection:
            with connection:
                connection.execute(
                    "INSERT OR REPLACE INTO support_payment_waiting_users(user_id) VALUES (?)",
                    (user_id,),
                )
                connection.execute(
                    "DELETE FROM support_waiting_users WHERE user_id = ?",
                    (user_id,),
                )

    def clear_waiting(self, user_id: int) -> None:
        with closing(self._connect()) as connection:
            with connection:
                connection.execute(
                    "DELETE FROM support_waiting_users WHERE user_id = ?", (user_id,)
                )
                connection.execute(
                    "DELETE FROM support_payment_waiting_users WHERE user_id = ?",
                    (user_id,),
                )

    def is_waiting(self, user_id: int) -> bool:
        with closing(self._connect()) as connection:
            row = connection.execute(
                "SELECT 1 FROM support_waiting_users WHERE user_id = ?", (user_id,)
            ).fetchone()
            return row is not None

    def clear_payment_waiting(self, user_id: int) -> None:
        with closing(self._connect()) as connection:
            with connection:
                connection.execute(
                    "DELETE FROM support_payment_waiting_users WHERE user_id = ?",
                    (user_id,),
                )

    def is_payment_waiting(self, user_id: int) -> bool:
        with closing(self._connect()) as connection:
            row = connection.execute(
                "SELECT 1 FROM support_payment_waiting_users WHERE user_id = ?",
                (user_id,),
            ).fetchone()
            return row is not None

    def add_question(
        self, user_id: int, username: str, display_name: str, question: str
    ) -> int:
        with closing(self._connect()) as connection:
            with connection:
                cursor = connection.execute(
                    """
                    INSERT INTO support_questions
                        (user_id, username, display_name, question)
                    VALUES (?, ?, ?, ?)
                    """,
                    (user_id, username, display_name, question),
                )
                return int(cursor.lastrowid)

    def list_questions(self) -> List[Dict[str, Any]]:
        with closing(self._connect()) as connection:
            rows = connection.execute(
                """
                SELECT id, user_id, username, display_name, question, received_at,
                       status, answer, replied_at
                FROM support_questions
                ORDER BY CASE status WHEN 'open' THEN 0 ELSE 1 END, id DESC
                """
            ).fetchall()
            return [dict(row) for row in rows]

    def get_question(self, question_id: int) -> Optional[Dict[str, Any]]:
        with closing(self._connect()) as connection:
            row = connection.execute(
                "SELECT * FROM support_questions WHERE id = ?", (question_id,)
            ).fetchone()
            return dict(row) if row is not None else None

    def claim_question(self, question_id: int, answer: str) -> bool:
        with closing(self._connect()) as connection:
            with connection:
                cursor = connection.execute(
                    """
                    UPDATE support_questions
                    SET status = 'replying', answer = ?
                    WHERE id = ? AND status = 'open'
                    """,
                    (answer, question_id),
                )
                return cursor.rowcount == 1

    def release_question(self, question_id: int) -> None:
        with closing(self._connect()) as connection:
            with connection:
                connection.execute(
                    """
                    UPDATE support_questions
                    SET status = 'open', answer = NULL
                    WHERE id = ? AND status = 'replying'
                    """,
                    (question_id,),
                )

    def complete_question(self, question_id: int) -> None:
        with closing(self._connect()) as connection:
            with connection:
                connection.execute(
                    """
                    UPDATE support_questions
                    SET status = 'answered', replied_at = CURRENT_TIMESTAMP
                    WHERE id = ? AND status = 'replying'
                    """,
                    (question_id,),
                )
