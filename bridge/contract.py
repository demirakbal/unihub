"""Small, replaceable observation contract; no Brightspace network operations."""
import base64
import hashlib
import re
from datetime import datetime, timezone
from urllib.parse import parse_qs, urlsplit, urlunsplit

ORIGIN = "https://brightspace.rug.nl"
KINDS = {"announcement", "assignment", "criteria", "document"}
STATES = {"complete", "partial", "blocked"}
ERRORS = {"AUTH_REQUIRED", "NOT_RELEASED", "FORBIDDEN", "RATE_LIMITED",
          "UNSUPPORTED_TYPE", "PARSE_FAILED", "DOCUMENT_UNAVAILABLE"}
MAX_DOCUMENT = 12 * 1024 * 1024


def require(condition):
    if not condition:
        raise ValueError("Invalid observation")


def string(value, limit=1000, empty=False):
    require(isinstance(value, str) and len(value) <= limit)
    require(empty or bool(value.strip()))
    return value


def course_key(value):
    require(re.fullmatch(r"[1-9][0-9]{0,17}", string(value, 18)) is not None)
    return value


def source_identity(url, kind, course):
    """Use provider IDs, never a title or a hash of the URL as object identity."""
    parts = urlsplit(string(url, 2000))
    require(parts.scheme == "https" and parts.netloc == "brightspace.rug.nl")
    require(not parts.fragment and not parts.username and not parts.password)
    query = parse_qs(parts.query)
    if kind == "announcement":
        match = re.fullmatch(rf"/d2l/le/news/{course}/([0-9]+)/view", parts.path)
        require(match is not None and not query)
        return "news:" + match[1]
    if kind == "assignment":
        require(parts.path in {"/d2l/lms/dropbox/user/folder_submit_files.d2l",
                               "/d2l/lms/dropbox/user/folder_user_view_feedback.d2l"})
        require(set(query) <= {"db", "ou", "grpid", "isprv"})
        require(query.get("ou") == [course])
        require(len(query.get("db", [])) == 1 and query["db"][0].isdigit())
        return "dropbox:" + query["db"][0]
    match = re.fullmatch(rf"/d2l/le/lessons/{course}/topics/([0-9]+)", parts.path)
    require(match is not None and not query)
    return "topic:" + match[1]


def file_locator(url, course):
    parts = urlsplit(string(url, 2000))
    require(parts.scheme == "https" and parts.netloc == "brightspace.rug.nl")
    require(not parts.query and not parts.fragment)
    require(re.match(rf"^/content/enforced/{course}(?:[-/])", parts.path) is not None)
    require(".." not in parts.path and "%2e" not in parts.path.lower())
    return urlunsplit(parts)


def validate(payload):
    require(isinstance(payload, dict))
    require(set(payload) == {"version", "requestId", "observation"})
    require(type(payload["version"]) is int and payload["version"] == 1)
    require(re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}",
                         string(payload["requestId"])) is not None)
    item = payload["observation"]
    require(isinstance(item, dict))
    require(set(item) == {"kind", "courseKey", "sourceKey", "url", "retrievedAt",
                         "title", "text", "coverage", "errors", "assignment",
                         "parentKey", "document"})
    course = course_key(item["courseKey"])
    require(item["kind"] in KINDS)
    require(item["sourceKey"] == source_identity(item["url"], item["kind"], course))
    require(item["coverage"] in STATES)
    string(item["title"], 500)
    string(item["text"], 60000, empty=True)
    timestamp = datetime.fromisoformat(string(item["retrievedAt"]).replace("Z", "+00:00"))
    require(timestamp.tzinfo is not None)
    require(abs((datetime.now(timezone.utc) - timestamp).total_seconds()) < 86400)
    require(isinstance(item["errors"], list) and len(item["errors"]) <= 8)
    require(all(isinstance(e, str) and e in ERRORS for e in item["errors"]))
    require(item["coverage"] != "blocked" or bool(item["errors"]))
    if item["parentKey"] is not None:
        require(re.fullmatch(r"dropbox:\d+", string(item["parentKey"])) is not None)
    require(item["kind"] not in {"criteria", "document"} or item["parentKey"] is not None)
    if item["kind"] == "assignment":
        fields = item["assignment"]
        require(isinstance(fields, dict) and set(fields) == {"due", "availability", "submission"})
        for name, field in fields.items():
            require(isinstance(field, dict) and set(field) == {"raw", "value", "state"})
            string(field["raw"], 3000, empty=True)
            # No locale guessing or "Completed" -> "Submitted" conversion.
            require(field["value"] is None and field["state"] in {"unknown", "unparsed"})
            require(field["state"] == ("unparsed" if field["raw"].strip() else "unknown"))
            require(not field["raw"] or field["raw"] in item["text"])
    else:
        require(item["assignment"] is None)
    raw = None
    if item["document"] is not None:
        doc = item["document"]
        require(item["kind"] in {"criteria", "document"})
        require(isinstance(doc, dict) and set(doc) == {"url", "bytesBase64", "mime"})
        file_locator(doc["url"], course)
        require(doc["mime"] == "application/pdf")
        string(doc["bytesBase64"], MAX_DOCUMENT * 4 // 3 + 4)
        raw = base64.b64decode(doc["bytesBase64"], validate=True)
        require(0 < len(raw) <= MAX_DOCUMENT and raw.startswith(b"%PDF-"))
        require(b"%%EOF" in raw[-2048:])
        item = dict(item, document={"url": doc["url"], "mime": doc["mime"],
                    "sha256": hashlib.sha256(raw).hexdigest(), "size": len(raw),
                    "extraction": "not_attempted", "fidelity": "not_verified"})
    if item["coverage"] == "complete":
        # Complete means original byte transfer only, never complete course/criteria coverage.
        require(item["kind"] == "document" and raw is not None and not item["errors"])
    if item["coverage"] != "blocked":
        require(bool(item["text"].strip()) or raw is not None)
        require(not item["errors"])
        require(item["kind"] not in {"criteria", "document"} or raw is not None)
    return payload["requestId"], item, raw


def validate_discovery(payload):
    require(isinstance(payload, dict) and set(payload) == {
        "courses", "pageUrl", "retrievedAt", "coverage", "errors"})
    page = urlsplit(string(payload["pageUrl"], 2000))
    require(page.scheme == "https" and page.netloc == "brightspace.rug.nl")
    require(re.fullmatch(r"/d2l/home(?:/[1-9][0-9]{0,17})?/?", page.path) is not None)
    require(not page.query and not page.fragment)
    timestamp = datetime.fromisoformat(string(payload["retrievedAt"]).replace("Z", "+00:00"))
    require(timestamp.tzinfo is not None)
    require(abs((datetime.now(timezone.utc) - timestamp).total_seconds()) < 86400)
    require(payload["coverage"] in {"partial", "blocked"})
    require(isinstance(payload["errors"], list) and len(payload["errors"]) <= 8)
    require(all(isinstance(e, str) and e in ERRORS for e in payload["errors"]))
    require(isinstance(payload["courses"], list) and len(payload["courses"]) <= 500)
    require((payload["coverage"] == "partial" and bool(payload["courses"]) and not payload["errors"])
            or (payload["coverage"] == "blocked" and not payload["courses"] and bool(payload["errors"])))
    seen = set()
    for course in payload["courses"]:
        require(isinstance(course, dict) and set(course) == {"courseKey", "name", "url"})
        key = course_key(course["courseKey"])
        require(key not in seen)
        seen.add(key)
        string(course["name"], 500)
        require(course["url"] == f"{ORIGIN}/d2l/home/{key}")
    return payload


def validate_pin(payload):
    require(isinstance(payload, dict) and set(payload) == {"courseKey", "pinned"})
    course_key(payload["courseKey"])
    require(type(payload["pinned"]) is bool)
    return payload
