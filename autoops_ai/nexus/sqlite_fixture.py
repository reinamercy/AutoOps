"""A disposable SQLite workload with an independent sentinel database."""
import sqlite3

GUARD_SQL = """CREATE TRIGGER lab_guard BEFORE INSERT ON records
BEGIN SELECT RAISE(ABORT, 'lab fixture write guard'); END"""
CONTRACT = {
    "enable_writes": ("writer_connection", 0),
    "release_maintenance_lock": ("maintenance_connection", 0),
    "remove_fixture_guard": ("records_schema", 0),
    "restore_page_cap": ("primary_database", None),
}


class Workload:
    def __init__(self, directory, instance):
        self.directory = directory
        self.instance = instance
        self.page_baseline = 112 + instance
        self.writer = sqlite3.connect(directory / "primary.db", timeout=.025)
        self.writer.execute("PRAGMA page_size = 1024")
        self.writer.execute("CREATE TABLE records (id TEXT PRIMARY KEY, payload BLOB NOT NULL)")
        self.writer.execute("INSERT INTO records VALUES (?, ?)", ("sentinel", b"primary"))
        for index in range(instance + 1):
            self.writer.execute("INSERT INTO records VALUES (?, zeroblob(?))", (f"seed-{index}", 512))
        self.writer.commit()
        self.writer.execute(f"PRAGMA max_page_count = {self.page_baseline}")
        self.maintenance = sqlite3.connect(directory / "primary.db", timeout=.025)
        self.control = sqlite3.connect(directory / "control.db", timeout=.025)
        self.control.execute("CREATE TABLE pins (value TEXT)")
        self.control.execute("INSERT INTO pins VALUES ('independent control')")
        self.control.commit()

    def close(self):
        for connection in (self.writer, self.maintenance, self.control):
            connection.close()

    def guard(self):
        row = self.writer.execute("SELECT sql FROM sqlite_schema WHERE type='trigger' AND name='lab_guard'").fetchone()
        return row[0] if row else None

    def values(self):
        return {
            "enable_writes": self.writer.execute("PRAGMA query_only").fetchone()[0],
            "release_maintenance_lock": int(self.maintenance.in_transaction),
            "remove_fixture_guard": int(self.guard() == GUARD_SQL),
            "restore_page_cap": self.writer.execute("PRAGMA max_page_count").fetchone()[0],
        }

    def expected_baselines(self):
        return {"enable_writes": 0, "release_maintenance_lock": 0,
                "remove_fixture_guard": 0, "restore_page_cap": self.page_baseline}

    def set_state(self, action, value):
        if action == "enable_writes":
            self.writer.execute("PRAGMA query_only = ON" if value else "PRAGMA query_only = OFF")
        elif action == "release_maintenance_lock":
            if value:
                self.maintenance.execute("BEGIN IMMEDIATE")
            else:
                self.maintenance.rollback()
        elif action == "remove_fixture_guard":
            if value:
                self.writer.execute(GUARD_SQL)
            else:
                if self.guard() != GUARD_SQL:
                    raise RuntimeError("fixture guard identity changed")
                self.writer.execute("DROP TRIGGER lab_guard")
        elif action == "restore_page_cap":
            self.writer.execute(f"PRAGMA max_page_count = {int(value)}")
        else:
            raise ValueError("unsupported mutation")

    def probe(self):
        def transaction():
            self.writer.execute("BEGIN")
            key = f"probe-{self.instance}"
            self.writer.execute("INSERT INTO records VALUES (?, zeroblob(8192))", (key,))
            row = self.writer.execute("SELECT length(payload) FROM records WHERE id = ?", (key,)).fetchone()
            return row == (8192,)
        try:
            primary_ok = transaction()
            error = None
        except sqlite3.Error as failure:
            primary_ok = False
            error = getattr(failure, "sqlite_errorname", type(failure).__name__)
        finally:
            if self.writer.in_transaction:
                self.writer.rollback()
        primary_data_ok = (self.writer.execute("SELECT payload FROM records WHERE id='sentinel'").fetchone()
                           == (b"primary",))
        control_data_ok = self.control.execute("SELECT value FROM pins").fetchall() == [("independent control",)]
        self.control.execute("BEGIN")
        try:
            self.control.execute("INSERT INTO pins VALUES ('probe control')")
            control_write_ok = self.control.execute("SELECT count(*) FROM pins").fetchone() == (2,)
        finally:
            self.control.rollback()
        return {"primary_ok": primary_ok, "error": error,
                "primary_sentinel_ok": primary_data_ok, "control_ok": control_data_ok and control_write_ok}
