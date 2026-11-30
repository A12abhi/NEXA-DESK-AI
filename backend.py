"""Local NexaDesk API and frontend server.

Run with `python backend.py`, then open http://127.0.0.1:8000.
"""

import json
import mimetypes
import os
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse


ROOT = Path(__file__).resolve().parent
FRONTEND = ROOT / "frontend"
DATABASE = ROOT / "nexadesk.sqlite3"
MAX_REQUEST_BYTES = 64 * 1024


@contextmanager
def connect_database():
    connection = sqlite3.connect(DATABASE, timeout=10)
    connection.row_factory = sqlite3.Row
    try:
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def initialize_database():
    with connect_database() as connection:
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS tickets (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                description TEXT NOT NULL,
                category TEXT NOT NULL,
                impact TEXT NOT NULL,
                priority TEXT NOT NULL,
                status TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )


def predict_complaint(complaint):
    text = complaint.lower()
    if any(term in text for term in ("vpn", "wifi", " wi-fi", "network", "internet")):
        category = "Network"
    elif any(term in text for term in ("password", "login", "access", "sso")):
        category = "Access"
    elif any(term in text for term in ("laptop", "monitor", "keyboard", "hardware", "device")):
        category = "Hardware"
    elif any(term in text for term in ("app", "software", "install", "application")):
        category = "Software"
    else:
        category = "General support"

    priority = "High" if any(
        term in text for term in ("urgent", "down", "outage", "everyone", "whole company")
    ) else "Medium"
    estimated_hours = 1.5 if priority == "High" else 3.0
    return {
        "category": category,
        "priority": priority,
        "estimated_resolution_hours": estimated_hours,
        "method": "keyword heuristic (not a trained ML model)",
    }


class NexaDeskHandler(BaseHTTPRequestHandler):
    server_version = "NexaDeskLocal/1.0"

    def send_json(self, status, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def read_json(self):
        if self.headers.get_content_type() != "application/json":
            raise ValueError("Content-Type must be application/json.")
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError as error:
            raise ValueError("Invalid Content-Length.") from error
        if length <= 0 or length > MAX_REQUEST_BYTES:
            raise ValueError("Request body must be between 1 byte and 64 KB.")
        try:
            payload = json.loads(self.rfile.read(length))
        except (json.JSONDecodeError, UnicodeDecodeError) as error:
            raise ValueError("Request body must contain valid JSON.") from error
        if not isinstance(payload, dict):
            raise ValueError("JSON request body must be an object.")
        return payload

    @staticmethod
    def required_text(payload, key, limit):
        value = payload.get(key)
        if not isinstance(value, str) or not value.strip():
            raise ValueError(f"{key} is required.")
        value = value.strip()
        if len(value) > limit:
            raise ValueError(f"{key} must be {limit} characters or fewer.")
        return value

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/api/health":
            self.send_json(HTTPStatus.OK, {"status": "ok"})
            return
        if path == "/api/tickets":
            try:
                with connect_database() as connection:
                    tickets = connection.execute(
                        "SELECT * FROM tickets ORDER BY created_at DESC"
                    ).fetchall()
            except sqlite3.Error:
                self.log_error("Database operation failed")
                self.send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"error": "Database operation failed."})
                return
            self.send_json(HTTPStatus.OK, {"tickets": [dict(ticket) for ticket in tickets]})
            return
        self.serve_frontend(path)

    def do_POST(self):
        path = urlparse(self.path).path
        try:
            payload = self.read_json()
            if path == "/api/tickets":
                self.create_ticket(payload)
            elif path == "/api/chat":
                self.chat(payload)
            elif path == "/api/predictions":
                complaint = self.required_text(payload, "complaint", 5000)
                self.send_json(HTTPStatus.OK, predict_complaint(complaint))
            else:
                self.send_json(HTTPStatus.NOT_FOUND, {"error": "API endpoint not found."})
        except ValueError as error:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": str(error)})
        except sqlite3.Error:
            self.log_error("Database operation failed")
            self.send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"error": "Database operation failed."})

    def create_ticket(self, payload):
        title = self.required_text(payload, "title", 200)
        description = self.required_text(payload, "description", 5000)
        category = self.required_text(payload, "category", 80)
        impact = self.required_text(payload, "impact", 80)
        priority = predict_complaint(f"{title} {description}")["priority"]
        ticket = {
            "id": f"ND-{uuid.uuid4().hex[:8].upper()}",
            "title": title,
            "description": description,
            "category": category,
            "impact": impact,
            "priority": priority,
            "status": "Open",
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        with connect_database() as connection:
            connection.execute(
                """
                INSERT INTO tickets
                (id, title, description, category, impact, priority, status, created_at)
                VALUES (:id, :title, :description, :category, :impact, :priority, :status, :created_at)
                """,
                ticket,
            )
        self.send_json(HTTPStatus.CREATED, {"ticket": ticket})

    def chat(self, payload):
        message = self.required_text(payload, "message", 2000).lower()
        if any(term in message for term in ("vpn", "wifi", " wi-fi", "network")):
            reply = (
                "Check that your internet connection is stable, then restart the VPN client. "
                "If it still disconnects, create a ticket with when it started and any error message."
            )
        elif any(term in message for term in ("password", "login", "access", "sso")):
            reply = (
                "Try signing out and back in, then verify you are using the correct work account. "
                "If access is still denied, create a ticket and include the affected application."
            )
        else:
            reply = (
                "Please note when the issue started and any error message you see. "
                "If it continues, create a ticket so your IT team can investigate."
            )
        self.send_json(HTTPStatus.OK, {"reply": reply, "method": "basic troubleshooting rules"})

    def serve_frontend(self, request_path):
        relative = unquote(request_path).lstrip("/") or "index.html"
        file_path = (FRONTEND / relative).resolve()
        if not file_path.is_relative_to(FRONTEND.resolve()) or not file_path.is_file():
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        content = file_path.read_bytes()
        content_type = mimetypes.guess_type(file_path.name)[0] or "application/octet-stream"
        if content_type.startswith("text/") or content_type in ("application/javascript", "application/json"):
            content_type += "; charset=utf-8"
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def log_message(self, format_string, *args):
        print(f"{self.address_string()} - {format_string % args}")


if __name__ == "__main__":
    initialize_database()
    host = os.environ.get("NEXADESK_HOST", "127.0.0.1")
    port = int(os.environ.get("NEXADESK_PORT", "8000"))
    server = ThreadingHTTPServer((host, port), NexaDeskHandler)
    print(f"NexaDesk API and frontend running at http://{host}:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping NexaDesk server.")
    finally:
        server.server_close()
