"""Append-only attempts and immutable originals, outside the source checkout."""
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import stat
from datetime import datetime, timezone

from contract import MAX_DOCUMENT


class Store:
    def __init__(self):
        os.umask(0o077)
        self.root = Path.home() / "Library/Application Support/UniHub/manual-proof"
        self.root.mkdir(parents=True, exist_ok=True, mode=0o700)
        if self.root.is_symlink():
            raise ValueError("Private store must not be a symlink")
        os.chmod(self.root, 0o700)
        self.originals = self.root / "originals"
        self.originals.mkdir(exist_ok=True, mode=0o700)
        if self.originals.is_symlink():
            raise ValueError("Originals directory must not be a symlink")
        os.chmod(self.originals, 0o700)
        database = self.root / "observations.sqlite"
        # SQLite also opens sidecars; none may redirect outside the private store.
        for suffix in ("", "-journal", "-wal", "-shm"):
            path = database.with_name(database.name + suffix)
            if path.is_symlink():
                raise ValueError("Database files must not be symlinks")
            if path.exists():
                info = path.stat()
                if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
                    raise ValueError("Database files must be private regular files")
                os.chmod(path, 0o600)
        self.db = sqlite3.connect(database)
        try:
            # Keep schema changes and the backfill together if startup is interrupted.
            self.db.execute("BEGIN IMMEDIATE")
            self.db.execute("""CREATE TABLE IF NOT EXISTS observations (
                sequence INTEGER PRIMARY KEY, request_id TEXT UNIQUE NOT NULL,
                payload_hash TEXT NOT NULL, received_at TEXT NOT NULL,
                source_key TEXT NOT NULL, kind TEXT NOT NULL, coverage TEXT NOT NULL,
                payload TEXT NOT NULL, course_key TEXT)""")
            self.db.execute("""CREATE TABLE IF NOT EXISTS courses (
                course_key TEXT PRIMARY KEY, name TEXT NOT NULL, url TEXT NOT NULL,
                pinned INTEGER NOT NULL DEFAULT 0, last_seen TEXT NOT NULL)""")
            self.db.execute("""CREATE TABLE IF NOT EXISTS discoveries (
                sequence INTEGER PRIMARY KEY, payload TEXT NOT NULL)""")
            # Upgrade existing stores without dropping ATP observations or originals.
            columns = {row[1] for row in self.db.execute("PRAGMA table_info(observations)")}
            if "course_key" not in columns:
                self.db.execute("ALTER TABLE observations ADD COLUMN course_key TEXT")
                for sequence, encoded in self.db.execute("SELECT sequence,payload FROM observations").fetchall():
                    item = json.loads(encoded)
                    self.db.execute("UPDATE observations SET course_key=? WHERE sequence=?",
                                    (item["courseKey"], sequence))
            for key, retrieved in self.db.execute(
                    "SELECT course_key,MAX(received_at) FROM observations GROUP BY course_key").fetchall():
                self._remember_course(key, retrieved)
            self.db.commit()
        except BaseException:
            try:
                self.db.rollback()
            finally:
                self.db.close()
            raise

    def _remember_course(self, key, retrieved):
        self.db.execute("INSERT OR IGNORE INTO courses (course_key,name,url,last_seen) VALUES (?,?,?,?)",
                        (key, f"Course {key}", f"https://brightspace.rug.nl/d2l/home/{key}", retrieved))

    def discover(self, payload):
        incoming_time = datetime.fromisoformat(payload["retrievedAt"].replace("Z", "+00:00"))
        with self.db:
            for course in payload["courses"]:
                key = course["courseKey"]
                self._remember_course(key, payload["retrievedAt"])
                # Discovery never resets a local pin or removes an unseen course.
                name, seen = self.db.execute("SELECT name,last_seen FROM courses WHERE course_key=?", (key,)).fetchone()
                newer = incoming_time >= datetime.fromisoformat(seen.replace("Z", "+00:00"))
                if course["name"] != f"Course {key}" and (newer or name == f"Course {key}"):
                    name = course["name"]
                self.db.execute("UPDATE courses SET name=?,last_seen=? WHERE course_key=?",
                                (name, payload["retrievedAt"] if newer else seen, key))
            self.db.execute("INSERT INTO discoveries (payload) VALUES (?)",
                            (json.dumps(payload, ensure_ascii=False),))

    def pin(self, key, pinned):
        with self.db:
            changed = self.db.execute("UPDATE courses SET pinned=? WHERE course_key=?", (int(pinned), key))
            if changed.rowcount != 1:
                raise ValueError("Unknown course")

    def courses(self):
        last = self.db.execute("SELECT payload FROM discoveries ORDER BY sequence DESC LIMIT 1").fetchone()
        return {"courses": [{"courseKey": key, "name": name, "url": url,
                             "pinned": bool(pinned), "lastSeen": seen}
                            for key, name, url, pinned, seen in self.db.execute(
                                "SELECT course_key,name,url,pinned,last_seen FROM courses ORDER BY pinned DESC,name COLLATE NOCASE,course_key")],
                "lastDiscovery": json.loads(last[0]) if last else None}

    def save(self, request_id, item, raw):
        if item["parentKey"] is not None:
            parent = self.db.execute("SELECT 1 FROM observations WHERE source_key=? AND course_key=? AND kind='assignment' AND coverage!='blocked'",
                                     (item["parentKey"], item["courseKey"])).fetchone()
            if parent is None:
                raise ValueError("Related assignment has not been retained")
        encoded = json.dumps(item, sort_keys=True, ensure_ascii=False)
        digest = hashlib.sha256(encoded.encode()).hexdigest()
        previous = self.db.execute("SELECT payload_hash FROM observations WHERE request_id=?",
                                   (request_id,)).fetchone()
        if previous:
            if previous[0] != digest:
                raise ValueError("Request ID already used")
            return
        if raw is not None:
            destination = self.originals / (item["document"]["sha256"] + ".pdf")
            if destination.exists() or destination.is_symlink():
                self._read_original(item["document"]["sha256"])
            else:
                temp = self.originals / (request_id + ".part")
                try:
                    with temp.open("xb") as stream:
                        stream.write(raw)
                        stream.flush()
                        os.fsync(stream.fileno())
                    os.chmod(temp, 0o400)
                    os.replace(temp, destination)
                finally:
                    temp.unlink(missing_ok=True)
        with self.db:
            self._remember_course(item["courseKey"], item["retrievedAt"])
            self.db.execute("""INSERT INTO observations
                (request_id,payload_hash,received_at,source_key,kind,coverage,payload,course_key)
                VALUES (?,?,?,?,?,?,?,?)""", (request_id, digest,
                datetime.now(timezone.utc).isoformat(), item["sourceKey"], item["kind"],
                item["coverage"], encoded, item["courseKey"]))

    def snapshot(self):
        latest, retained, history = {}, {}, {}
        for received, encoded in self.db.execute(
                "SELECT received_at,payload FROM observations ORDER BY sequence"):
            item = json.loads(encoded)
            key = item["courseKey"] + ":" + item["kind"] + ":" + item["sourceKey"]
            latest[key] = dict(item, receivedAt=received)
            if item["coverage"] != "blocked":
                history.setdefault(key, []).append(dict(item, receivedAt=received))
                retained[key] = dict(item, receivedAt=received)
        return {"timezone": "Europe/Amsterdam", **self.courses(),
                "coverage": "partial" if retained else "blocked",
                "coverageScope": "Manually selected sources; full course contents have not been enumerated",
                "items": [{"latestAttempt": item, "lastRetained": retained.get(key),
                           "retainedVersions": history.get(key, []),
                           "stale": item["coverage"] == "blocked"}
                          for key, item in latest.items()]}

    def document(self, digest):
        # Only serve committed originals, never arbitrary filesystem paths.
        for (encoded,) in self.db.execute("SELECT payload FROM observations"):
            doc = json.loads(encoded).get("document")
            if doc and doc["sha256"] == digest:
                return self._read_original(digest)
        raise FileNotFoundError

    def _read_original(self, digest):
        path = self.originals / (digest + ".pdf")
        descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(descriptor, "rb") as stream:
            if not stat.S_ISREG(os.fstat(stream.fileno()).st_mode):
                raise OSError("Original is not a regular file")
            raw = stream.read(MAX_DOCUMENT + 1)
        if len(raw) > MAX_DOCUMENT or hashlib.sha256(raw).hexdigest() != digest:
            raise OSError("Retained original failed integrity validation")
        return raw
