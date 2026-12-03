#!/usr/bin/env python3
"""
Master Setup Script for Income Engine Autonomous CPA Backend.
Run once on your VPS:
    python3 master_setup.py
It will:
1. Install required Python packages (groq, aiosmtplib, fastapi, httpx, apscheduler, etc.).
2. Safely backup your existing main.py and replace it with the real autonomous backend.
3. Connect to PocketBase (v0.22 and v0.23+ supported) and create/update all collections:
   agent_goals, global_suppressions, postbacks, inbound_replies, plus agent & campaign tables.
4. Verify Python syntax of the generated backend.
"""

from __future__ import annotations

import getpass
import json
import os
import py_compile
import shutil
import subprocess
import sys
import urllib.error
import urllib.request
from datetime import datetime
from pathlib import Path

REQUIRED_PACKAGES = [
    "fastapi>=0.115.0",
    "uvicorn[standard]>=0.32.0",
    "groq>=0.11.0",
    "aiosmtplib>=3.0.2",
    "httpx>=0.27.2",
    "pydantic>=2.9.0",
    "python-dotenv>=1.0.1",
    "apscheduler>=3.10.4",
    "python-multipart>=0.0.12",
]


def _field(name: str, ftype: str, required: bool = False, values: list[str] | None = None, is_v23: bool = True) -> dict:
    if is_v23:
        obj: dict = {"name": name, "type": ftype, "required": required}
        if ftype == "select" and values:
            obj["values"] = values
            obj["maxSelect"] = 1
        return obj
    else:
        obj = {"name": name, "type": ftype, "required": required, "options": {}}
        if ftype == "select" and values:
            obj["options"] = {"maxSelect": 1, "values": values}
        return obj


COLLECTION_SPECS: list[tuple[str, list[tuple[str, str, bool, list[str] | None]]]] = [
    (
        "agent_goals",
        [
            ("goal_summary", "text", False, None),
            ("target_monthly_profit_usd", "number", False, None),
            ("daily_budget_usd", "number", False, None),
            ("max_daily_emails", "number", False, None),
            ("execution_mode", "text", False, None),
            ("run_state", "text", False, None),
            ("autopilot_interval_minutes", "number", False, None),
            ("last_cycle_at", "text", False, None),
        ],
    ),
    (
        "agent_decisions",
        [
            ("campaign_id", "text", False, None),
            ("campaign_name", "text", False, None),
            ("category", "text", False, None),
            ("tool_name", "text", False, None),
            ("policy_status", "text", False, None),
            ("policy_note", "text", False, None),
            ("what", "text", False, None),
            ("why", "text", False, None),
            ("result", "text", False, None),
            ("duration_ms", "number", False, None),
            ("raw_payload", "json", False, None),
        ],
    ),
    (
        "agent_messages",
        [
            ("role", "text", True, None),
            ("text", "text", True, None),
            ("timestamp_label", "text", False, None),
        ],
    ),
    (
        "agent_approvals",
        [
            ("campaign_id", "text", False, None),
            ("campaign_name", "text", False, None),
            ("title", "text", True, None),
            ("what", "text", False, None),
            ("why", "text", False, None),
            ("impact_estimate", "text", False, None),
            ("tool_name", "text", False, None),
            ("raw_payload", "json", False, None),
            ("status", "text", False, None),
        ],
    ),
    (
        "global_suppressions",
        [
            ("email", "text", True, None),
            ("reason", "text", False, None),
            ("source_campaign_id", "text", False, None),
        ],
    ),
    (
        "postbacks",
        [
            ("click_id", "text", False, None),
            ("offer_id", "text", False, None),
            ("campaign_id", "text", False, None),
            ("lead_email", "text", False, None),
            ("payout_usd", "number", False, None),
            ("tx_id", "text", False, None),
            ("status", "text", False, None),
            ("raw_params", "json", False, None),
        ],
    ),
    (
        "inbound_replies",
        [
            ("campaign_id", "text", False, None),
            ("lead_email", "text", True, None),
            ("lead_name", "text", False, None),
            ("company", "text", False, None),
            ("subject", "text", False, None),
            ("body_snippet", "text", False, None),
            ("classification", "text", False, None),
            ("ai_action", "text", False, None),
            ("sequence_paused", "bool", False, None),
            ("processed", "bool", False, None),
        ],
    ),
    (
        "senders",
        [
            ("label", "text", False, None),
            ("host", "text", False, None),
            ("port", "number", False, None),
            ("username", "text", False, None),
            ("password", "text", False, None),
            ("from_email", "text", False, None),
            ("from_name", "text", False, None),
            ("imap_host", "text", False, None),
            ("imap_port", "number", False, None),
            ("daily_cap", "number", False, None),
            ("starting_daily_limit", "number", False, None),
            ("daily_ramp_percentage", "number", False, None),
            ("ramp_mode", "text", False, None),
            ("daily_step_increment", "number", False, None),
            ("ramp_interval_days", "number", False, None),
            ("min_delay_seconds", "number", False, None),
            ("max_delay_seconds", "number", False, None),
            ("send_window_start", "text", False, None),
            ("send_window_end", "text", False, None),
            ("active_days", "json", False, None),
            ("warmup_enabled", "bool", False, None),
            ("warmup_started_at", "text", False, None),
            ("sent_today", "number", False, None),
            ("status", "text", False, None),
        ],
    ),
    (
        "domain_policies",
        [
            ("domain", "text", True, None),
            ("domain_daily_ceiling", "number", False, None),
            ("max_bounce_rate_pct", "number", False, None),
            ("max_complaint_rate_pct", "number", False, None),
            ("auto_pause_on_bounce", "bool", False, None),
            ("throttle_on_soft_bounce", "bool", False, None),
            ("require_dns_auth", "bool", False, None),
        ],
    ),
    (
        "offers",
        [
            ("name", "text", True, None),
            ("niche", "text", False, None),
            ("cpa_payout_usd", "number", False, None),
            ("tracking_url", "text", False, None),
            ("target_country", "text", False, None),
            ("notes", "text", False, None),
        ],
    ),
    (
        "campaigns",
        [
            ("offer_id", "text", False, None),
            ("offer_name", "text", True, None),
            ("niche", "text", False, None),
            ("cpa_payout_usd", "number", False, None),
            ("sender_id", "text", False, None),
            ("sender_label", "text", False, None),
            ("sender_email", "text", False, None),
            ("status", "text", False, None),
            ("status_reason", "text", False, None),
            ("warmup_day", "number", False, None),
            ("sent_today", "number", False, None),
            ("today_limit", "number", False, None),
            ("bounce_rate_pct", "number", False, None),
            ("open_rate_pct", "number", False, None),
            ("optimal_send_window", "text", False, None),
            ("avg_intent_score", "number", False, None),
            ("ab_dimension", "text", False, None),
            ("ab_variant_a", "text", False, None),
            ("ab_variant_b", "text", False, None),
            ("ab_ctr_a", "number", False, None),
            ("ab_ctr_b", "number", False, None),
            ("ab_open_a", "number", False, None),
            ("ab_open_b", "number", False, None),
            ("ab_winner", "text", False, None),
            ("ab_sample_size", "number", False, None),
            ("ab_min_sample", "number", False, None),
            ("smart_tags", "json", False, None),
            ("rotation_pool_id", "text", False, None),
            ("max_sequence_steps", "number", False, None),
        ],
    ),
    (
        "leads",
        [
            ("email", "text", True, None),
            ("first_name", "text", False, None),
            ("last_name", "text", False, None),
            ("company", "text", False, None),
            ("niche", "text", False, None),
            ("source_url", "text", False, None),
            ("buyer_stage", "text", False, None),
            ("sequence_step", "number", False, None),
            ("max_sequence_steps", "number", False, None),
            ("next_followup_at", "text", False, None),
            ("intent_score", "number", False, None),
            ("tags", "json", False, None),
            ("last_emailed_at", "text", False, None),
            ("last_offer_id", "text", False, None),
            ("sequence_paused", "bool", False, None),
            ("sequence_status", "text", False, None),
            ("click_id", "text", False, None),
        ],
    ),
    (
        "click_events",
        [
            ("click_id", "text", True, None),
            ("campaign_id", "text", False, None),
            ("offer_id", "text", False, None),
            ("lead_email", "text", False, None),
            ("destination_url", "text", False, None),
            ("variant", "text", False, None),
            ("sent_at", "text", False, None),
            ("opened_at", "text", False, None),
            ("clicked_at", "text", False, None),
            ("open_count", "number", False, None),
            ("click_count", "number", False, None),
        ],
    ),
    (
        "rotation_pools",
        [
            ("name", "text", True, None),
            ("strategy", "text", False, None),
            ("sender_ids", "json", False, None),
            ("active", "bool", False, None),
            ("last_sender_index", "number", False, None),
            ("total_sent", "number", False, None),
        ],
    ),
    (
        "app_settings",
        [
            ("smtp", "json", False, None),
            ("api_keys", "json", False, None),
        ],
    ),
]


MAIN_PY_CODE = r"""import asyncio
import base64
import csv
import email as email_stdlib
import html as html_stdlib
import imaplib
import io
import json
import logging
import math
import os
import time
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from email.header import decode_header
from email.message import EmailMessage
from typing import Any, Literal, Optional
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

import aiosmtplib
import httpx
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from dotenv import load_dotenv
from fastapi import FastAPI, File, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse, Response
from groq import AsyncGroq
from pydantic import BaseModel, Field

load_dotenv()

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("income_engine_api")

POCKETBASE_URL = os.getenv("POCKETBASE_URL", "http://127.0.0.1:8090").rstrip("/")
POCKETBASE_ADMIN_EMAIL = os.getenv("POCKETBASE_ADMIN_EMAIL", "")
POCKETBASE_ADMIN_PASSWORD = os.getenv("POCKETBASE_ADMIN_PASSWORD", "")
GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")
GROQ_MODEL = os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile")
PUBLIC_API_BASE = os.getenv("PUBLIC_API_BASE", "http://127.0.0.1:8080").rstrip("/")
AUTOPILOT_INTERVAL_MINUTES = max(
    1, int(os.getenv("AUTOPILOT_INTERVAL_MINUTES", "15") or "15")
)
COOLDOWN_DAYS = 14
HARD_MAX_BOUNCE_RATE_PCT = 3.0
DEFAULT_SEQUENCE_STEPS = 7
FOLLOWUP_CADENCE_DAYS = [2, 3, 3, 4, 4, 5, 5, 6, 7]
_TRANSPARENT_GIF_BYTES = base64.b64decode(
    "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
)


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def iso_now() -> str:
    return utc_now().isoformat()


def format_hhmm(iso_str: Optional[str] = None) -> str:
    if not iso_str:
        return datetime.now().strftime("%H:%M")
    try:
        dt = datetime.fromisoformat(iso_str.replace("Z", "+00:00"))
        return dt.astimezone().strftime("%H:%M")
    except Exception:
        return str(iso_str)[:16]


def format_time_ago(iso_str: Optional[str]) -> str:
    if not iso_str:
        return "Just now"
    try:
        dt = datetime.fromisoformat(iso_str.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        diff = max(0, int((utc_now() - dt).total_seconds()))
        if diff < 60:
            return "Just now"
        if diff < 3600:
            return f"{diff // 60}m ago"
        if diff < 86400:
            return f"{diff // 3600}h ago"
        return f"{diff // 86400}d ago"
    except Exception:
        return "Recently"


def pb_escape(val: str) -> str:
    return str(val).replace("\\", "\\\\").replace('"', '\\"')


# ---------------------------------------------------------------------------
# PocketBase Client (compatible with both <0.23 admins and >=0.23 _superusers)
# ---------------------------------------------------------------------------
class PocketBaseClient:
    def __init__(self, base_url: str, admin_email: str, admin_password: str) -> None:
        self.base_url = base_url.rstrip("/")
        self.admin_email = admin_email
        self.admin_password = admin_password
        self.token: Optional[str] = None
        self._auth_lock = asyncio.Lock()
        self._schema_lock = asyncio.Lock()
        self._leads_schema_ensured = False
        self.http = httpx.AsyncClient(timeout=20.0)

    async def close(self) -> None:
        await self.http.aclose()

    async def authenticate(self, force: bool = False) -> Optional[str]:
        if self.token and not force:
            return self.token
        if not self.admin_email or not self.admin_password:
            return None

        async with self._auth_lock:
            if self.token and not force:
                return self.token
            payload = {"identity": self.admin_email, "password": self.admin_password}
            endpoints = [
                "/api/collections/_superusers/auth-with-password",
                "/api/admins/auth-with-password",
            ]
            for ep in endpoints:
                try:
                    resp = await self.http.post(f"{self.base_url}{ep}", json=payload)
                    if resp.status_code == 200:
                        data = resp.json()
                        self.token = data.get("token")
                        if self.token:
                            return self.token
                except Exception as exc:
                    logger.warning("PocketBase auth attempt on %s failed: %s", ep, exc)
            return None

    async def _request(
        self,
        method: str,
        path: str,
        *,
        params: Optional[dict[str, Any]] = None,
        json_body: Optional[dict[str, Any]] = None,
    ) -> httpx.Response:
        token = await self.authenticate()
        headers: dict[str, str] = {}
        if token:
            headers["Authorization"] = token

        resp = await self.http.request(
            method,
            f"{self.base_url}{path}",
            params=params,
            json=json_body,
            headers=headers,
        )
        if resp.status_code == 401 and self.admin_email and self.admin_password:
            token = await self.authenticate(force=True)
            if token:
                headers["Authorization"] = token
            resp = await self.http.request(
                method,
                f"{self.base_url}{path}",
                params=params,
                json=json_body,
                headers=headers,
            )
        return resp

    async def health(self) -> bool:
        try:
            resp = await self.http.get(f"{self.base_url}/api/health", timeout=5.0)
            return resp.status_code == 200
        except Exception:
            return False

    async def list_records(
        self,
        collection: str,
        *,
        filter_expr: str = "",
        sort: str = "-created",
        per_page: int = 200,
    ) -> list[dict[str, Any]]:
        params: dict[str, Any] = {"page": 1, "perPage": per_page}
        if filter_expr:
            params["filter"] = filter_expr
        if sort:
            params["sort"] = sort

        resp = await self._request(
            "GET", f"/api/collections/{collection}/records", params=params
        )
        if resp.status_code == 400 and sort == "-created":
            params.pop("sort", None)
            resp = await self._request(
                "GET", f"/api/collections/{collection}/records", params=params
            )
        if resp.status_code >= 400:
            logger.warning(
                "PB list_records(%s) -> %s: %s", collection, resp.status_code, resp.text
            )
            return []
        data = resp.json()
        return data.get("items", []) or []

    async def list_all_records(
        self,
        collection: str,
        *,
        filter_expr: str = "",
        sort: str = "-created",
        per_page: int = 500,
    ) -> list[dict[str, Any]]:
        all_items: list[dict[str, Any]] = []
        page = 1
        while page <= 100:
            params: dict[str, Any] = {"page": page, "perPage": per_page}
            if filter_expr:
                params["filter"] = filter_expr
            if sort:
                params["sort"] = sort

            resp = await self._request(
                "GET", f"/api/collections/{collection}/records", params=params
            )
            if resp.status_code == 400 and sort == "-created":
                params.pop("sort", None)
                sort = ""
                resp = await self._request(
                    "GET", f"/api/collections/{collection}/records", params=params
                )
            if resp.status_code >= 400:
                logger.warning(
                    "PB list_all_records(%s) -> %s: %s", collection, resp.status_code, resp.text
                )
                break
            data = resp.json()
            items = data.get("items", []) or []
            all_items.extend(items)
            total_pages = int(data.get("totalPages") or 1)
            if page >= total_pages or not items:
                break
            page += 1
        return all_items

    async def get_record(self, collection: str, record_id: str) -> Optional[dict[str, Any]]:
        resp = await self._request(
            "GET", f"/api/collections/{collection}/records/{record_id}"
        )
        if resp.status_code >= 400:
            return None
        return resp.json()

    async def create_record(
        self, collection: str, payload: dict[str, Any]
    ) -> Optional[dict[str, Any]]:
        resp = await self._request(
            "POST", f"/api/collections/{collection}/records", json_body=payload
        )
        if resp.status_code >= 400:
            logger.warning(
                "PB create_record(%s) -> %s: %s", collection, resp.status_code, resp.text
            )
            return None
        return resp.json()

    async def update_record(
        self, collection: str, record_id: str, payload: dict[str, Any]
    ) -> Optional[dict[str, Any]]:
        resp = await self._request(
            "PATCH", f"/api/collections/{collection}/records/{record_id}", json_body=payload
        )
        if resp.status_code >= 400:
            logger.warning(
                "PB update_record(%s/%s) -> %s: %s",
                collection,
                record_id,
                resp.status_code,
                resp.text,
            )
            return None
        return resp.json()

    async def delete_record(self, collection: str, record_id: str) -> bool:
        resp = await self._request(
            "DELETE", f"/api/collections/{collection}/records/{record_id}"
        )
        return resp.status_code < 400

    async def _get_collection_meta(self, name: str) -> Optional[dict[str, Any]]:
        resp = await self._request("GET", f"/api/collections/{name}")
        if resp.status_code == 200:
            parsed = resp.json()
            if isinstance(parsed, dict) and parsed.get("name") == name:
                return parsed
        list_resp = await self._request(
            "GET", "/api/collections", params={"perPage": 200}
        )
        if list_resp.status_code == 200:
            for item in list_resp.json().get("items", []) or []:
                if isinstance(item, dict) and item.get("name") == name:
                    return item
        return None

    async def _ensure_collection_fields(
        self, collection_name: str, desired_fields: list[tuple[str, str, bool]]
    ) -> bool:
        col_data = await self._get_collection_meta(collection_name)
        if col_data is None:
            return False

        fields_key = (
            "fields"
            if "fields" in col_data and isinstance(col_data["fields"], list)
            else "schema"
        )
        current_fields = list(col_data.get(fields_key) or [])
        existing_names = {
            f.get("name") for f in current_fields if isinstance(f, dict)
        }
        missing = [spec for spec in desired_fields if spec[0] not in existing_names]
        if not missing:
            return True

        additions: list[dict[str, Any]] = []
        for fname, ftype, req in missing:
            if fields_key == "fields":
                additions.append({"name": fname, "type": ftype, "required": req})
            else:
                additions.append(
                    {"name": fname, "type": ftype, "required": req, "options": {}}
                )

        col_id = str(col_data.get("id") or collection_name)
        patch_resp = await self._request(
            "PATCH",
            f"/api/collections/{col_id}",
            json_body={fields_key: current_fields + additions},
        )
        if patch_resp.status_code < 400:
            logger.info(
                "Ensured fields %s exist on PocketBase '%s' collection.",
                [m[0] for m in missing],
                collection_name,
            )
            return True
        logger.warning(
            "Could not patch PocketBase '%s' schema (%s): %s",
            collection_name,
            patch_resp.status_code,
            patch_resp.text,
        )
        return False

    async def _ensure_rotation_pools_collection(self) -> bool:
        existing = await self._get_collection_meta("rotation_pools")
        if existing is not None:
            return True

        # Detect schema key style from leads or default to 'fields'
        ref = await self._get_collection_meta("leads")
        fields_key = (
            "fields"
            if not ref or ("fields" in ref and isinstance(ref["fields"], list))
            else "schema"
        )
        specs = [
            ("name", "text", True),
            ("strategy", "text", False),
            ("sender_ids", "json", False),
            ("active", "bool", False),
            ("last_sender_index", "number", False),
            ("total_sent", "number", False),
        ]
        built = [
            (
                {"name": n, "type": t, "required": r}
                if fields_key == "fields"
                else {"name": n, "type": t, "required": r, "options": {}}
            )
            for n, t, r in specs
        ]
        payload = {
            "name": "rotation_pools",
            "type": "base",
            fields_key: built,
            "listRule": "",
            "viewRule": "",
            "createRule": "",
            "updateRule": "",
            "deleteRule": "",
        }
        resp = await self._request("POST", "/api/collections", json_body=payload)
        if resp.status_code < 400:
            logger.info("Created PocketBase 'rotation_pools' collection.")
            return True
        logger.warning(
            "Could not create PocketBase 'rotation_pools' collection (%s): %s",
            resp.status_code,
            resp.text,
        )
        return False

    async def ensure_schema_extensions(self) -> bool:
        if self._leads_schema_ensured:
            return True

        async with self._schema_lock:
            if self._leads_schema_ensured:
                return True
            try:
                ok_leads = await self._ensure_collection_fields(
                    "leads",
                    [
                        ("source_url", "text", False),
                        ("buyer_stage", "text", False),
                        ("sequence_step", "number", False),
                        ("max_sequence_steps", "number", False),
                        ("next_followup_at", "text", False),
                    ],
                )
                await self._ensure_collection_fields(
                    "click_events",
                    [
                        ("sent_at", "text", False),
                        ("opened_at", "text", False),
                        ("clicked_at", "text", False),
                        ("open_count", "number", False),
                        ("click_count", "number", False),
                    ],
                )
                await self._ensure_collection_fields(
                    "campaigns",
                    [
                        ("rotation_pool_id", "text", False),
                        ("max_sequence_steps", "number", False),
                    ],
                )
                await self._ensure_rotation_pools_collection()
                if ok_leads:
                    self._leads_schema_ensured = True
                return ok_leads
            except Exception as exc:
                logger.warning("Skipping PocketBase schema extension check: %s", exc)
                return False

    async def ensure_leads_source_url_field(self) -> bool:
        return await self.ensure_schema_extensions()


pb = PocketBaseClient(POCKETBASE_URL, POCKETBASE_ADMIN_EMAIL, POCKETBASE_ADMIN_PASSWORD)


# ---------------------------------------------------------------------------
# Warm-up & Domain Policy Helpers
# ---------------------------------------------------------------------------
def get_sender_domain(sender: dict[str, Any]) -> str:
    from_email = str(sender.get("from_email") or "").strip().lower()
    if "@" in from_email:
        return from_email.split("@", 1)[1]
    host = str(sender.get("host") or "").strip().lower()
    return host or "default"


def get_warmup_day(started_at: Optional[str]) -> int:
    if not started_at:
        return 0
    try:
        dt = datetime.fromisoformat(str(started_at).replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        days = int((utc_now() - dt).total_seconds() // 86400)
        return max(0, days)
    except Exception:
        return 0


def calc_effective_daily_limit(sender: dict[str, Any]) -> int:
    daily_cap = max(1, int(sender.get("daily_cap") or 50))
    if not sender.get("warmup_enabled"):
        return daily_cap

    start_limit = max(1, int(sender.get("starting_daily_limit") or 20))
    interval_days = max(1, int(sender.get("ramp_interval_days") or 1))
    day = get_warmup_day(sender.get("warmup_started_at"))
    step_index = day // interval_days

    if sender.get("ramp_mode") == "linear":
        step_inc = max(0, int(sender.get("daily_step_increment") or 5))
        return min(daily_cap, int(round(start_limit + step_inc * step_index)))

    ramp_pct = max(0.0, float(sender.get("daily_ramp_percentage") or 20.0))
    return min(daily_cap, int(round(start_limit * math.pow(1.0 + ramp_pct / 100.0, step_index))))


def append_tracking_params(dest_url: str, click_id: str) -> str:
    if not dest_url:
        return ""
    try:
        parsed = urlparse(dest_url)
        q = dict(parse_qsl(parsed.query, keep_blank_values=True))
        if "s1" not in q and "subid" not in q:
            q["s1"] = click_id
        return urlunparse(parsed._replace(query=urlencode(q)))
    except Exception:
        sep = "&" if "?" in dest_url else "?"
        return f"{dest_url}{sep}s1={click_id}"


def _clamp_sequence_steps(val: Any) -> int:
    try:
        num = int(val)
    except Exception:
        num = DEFAULT_SEQUENCE_STEPS
    if num <= 0:
        return DEFAULT_SEQUENCE_STEPS
    return max(1, min(10, num))


def _followup_delay_days(completed_step: int) -> int:
    idx = max(0, min(len(FOLLOWUP_CADENCE_DAYS) - 1, completed_step - 1))
    return FOLLOWUP_CADENCE_DAYS[idx]


def _infer_buyer_stage(
    lead: dict[str, Any], offer_niche: str = "", offer_name: str = ""
) -> tuple[str, str]:
    existing = str(lead.get("buyer_stage") or "").strip().title()
    if existing in ("Awareness", "Comparison", "Decision"):
        return existing, "Preserved existing buyer_stage signal"

    raw_tags = lead.get("tags")
    tags_str = " ".join(str(t) for t in raw_tags) if isinstance(raw_tags, list) else str(raw_tags or "")
    hay = " ".join(
        [
            str(lead.get("email") or ""),
            str(lead.get("company") or ""),
            str(lead.get("niche") or ""),
            str(lead.get("source_url") or ""),
            tags_str,
            offer_niche,
            offer_name,
        ]
    ).lower()

    decision_kw = (
        "quote", "pricing", "book", "schedule", "emergency", "repair",
        "install", "hire", "buy", "consultation", "estimate", "discount",
        "deal", "contractor", "service",
    )
    comparison_kw = (
        "compare", "best", "review", "top", "agency", "solutions",
        "partners", "directory", "guide", "alternatives", "vs", "audit",
    )
    for kw in decision_kw:
        if kw in hay:
            return "Decision", f"Matched high-intent buying signal '{kw}'"
    for kw in comparison_kw:
        if kw in hay:
            return "Comparison", f"Matched active evaluation signal '{kw}'"
    return "Awareness", "Early discovery profile — leading with value & curiosity"


def _serialize_rotation_pool(rec: dict[str, Any]) -> dict[str, Any]:
    strategy = str(rec.get("strategy") or "round_robin").strip()
    if strategy not in ("round_robin", "domain_balanced", "least_used"):
        strategy = "round_robin"
    sender_ids_raw = rec.get("sender_ids")
    sender_ids = (
        [str(s) for s in sender_ids_raw if str(s).strip()]
        if isinstance(sender_ids_raw, list)
        else []
    )
    try:
        last_idx = int(rec.get("last_sender_index")) if rec.get("last_sender_index") is not None else -1
    except Exception:
        last_idx = -1
    try:
        total_sent = max(0, int(rec.get("total_sent") or 0))
    except Exception:
        total_sent = 0
    return {
        "id": str(rec.get("id") or ""),
        "name": str(rec.get("name") or "Untitled Pool"),
        "strategy": strategy,
        "sender_ids": sender_ids,
        "active": rec.get("active") is not False,
        "last_sender_index": last_idx,
        "total_sent": total_sent,
        "created_at": str(rec.get("created_at") or rec.get("created") or iso_now()),
        "updated_at": str(rec.get("updated_at") or rec.get("updated") or ""),
    }


def _select_next_pool_sender(
    members: list[dict[str, Any]],
    strategy: str,
    last_sender_index: int,
    prev_domain: str,
    domain_last_step: dict[str, int],
    step_num: int,
    domain_policies: dict[str, dict[str, Any]],
    goal: dict[str, Any],
) -> tuple[Optional[dict[str, Any]], int, str]:
    goal_cap = max(1, int(goal.get("max_daily_emails") or 200))
    eligible: list[tuple[int, dict[str, Any], str, int]] = []
    for idx, s in enumerate(members):
        if str(s.get("status") or "active").lower() == "paused":
            continue
        if not str(s.get("host") or "").strip():
            continue
        dom = get_sender_domain(s)
        dom_pol = domain_policies.get(dom, {})
        eff_limit = calc_effective_daily_limit(s)
        dom_ceiling = max(1, int(dom_pol.get("domain_daily_ceiling") or 250))
        hard_cap = min(eff_limit, goal_cap, dom_ceiling)
        sent_today = int(s.get("sent_today") or 0)
        if sent_today < hard_cap:
            eligible.append((idx, s, dom, hard_cap))

    if not eligible:
        return None, last_sender_index, prev_domain

    if strategy == "domain_balanced":
        chosen_tuple = min(
            eligible,
            key=lambda item: (
                1 if item[2] == prev_domain else 0,
                domain_last_step.get(item[2], 0),
                int(item[1].get("sent_today") or 0),
                item[0],
            ),
        )
    elif strategy == "least_used":
        chosen_tuple = min(
            eligible,
            key=lambda item: (
                round(int(item[1].get("sent_today") or 0) / max(1, item[3]), 6),
                1 if item[2] == prev_domain else 0,
                item[0],
            ),
        )
    else:
        # round_robin: pick first eligible strictly after last_sender_index, wrapping around
        total = len(members)
        eligible_by_idx = {item[0]: item for item in eligible}
        chosen_tuple = eligible[0]
        start_idx = last_sender_index if last_sender_index >= 0 else -1
        for offset in range(1, total + 1):
            probe = (start_idx + offset) % total
            if probe in eligible_by_idx:
                chosen_tuple = eligible_by_idx[probe]
                break

    chosen_idx, chosen_sender, chosen_domain, _ = chosen_tuple
    domain_last_step[chosen_domain] = step_num
    return chosen_sender, chosen_idx, chosen_domain


def _parse_iso_dt(raw: Any) -> Optional[datetime]:
    val = str(raw or "").strip()
    if not val:
        return None
    try:
        dt = datetime.fromisoformat(val.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except Exception:
        return None


def compute_engagement_maturity(
    events: list[dict[str, Any]], campaign_id: str = ""
) -> dict[str, Any]:
    now = utc_now()
    parsed_rows: list[tuple[datetime, Optional[datetime], Optional[datetime]]] = []
    for ev in events:
        sent_dt = _parse_iso_dt(ev.get("sent_at") or ev.get("created"))
        if not sent_dt:
            continue
        open_dt = _parse_iso_dt(ev.get("opened_at"))
        click_dt = _parse_iso_dt(ev.get("clicked_at"))
        if not open_dt and int(ev.get("open_count") or 0) > 0:
            open_dt = _parse_iso_dt(ev.get("updated")) or sent_dt
        if not click_dt and int(ev.get("click_count") or 0) > 0:
            click_dt = _parse_iso_dt(ev.get("updated")) or sent_dt
        if click_dt and not open_dt:
            open_dt = click_dt
        parsed_rows.append((sent_dt, open_dt, click_dt))

    cohorts: list[dict[str, Any]] = []
    for hours in (2, 6, 12):
        horizon_secs = hours * 3600.0
        eligible = 0
        opens = 0
        clicks = 0
        for sent_dt, open_dt, click_dt in parsed_rows:
            if (now - sent_dt).total_seconds() >= 0:
                eligible += 1
            if open_dt is not None and 0 <= (open_dt - sent_dt).total_seconds() <= horizon_secs:
                opens += 1
            if click_dt is not None and 0 <= (click_dt - sent_dt).total_seconds() <= horizon_secs:
                clicks += 1

        open_rate = round((opens / eligible) * 100, 1) if eligible > 0 else 0.0
        click_rate = round((clicks / eligible) * 100, 1) if eligible > 0 else 0.0
        ctor = round((clicks / opens) * 100, 1) if opens > 0 else 0.0
        cohorts.append(
            {
                "window": f"{hours}h",
                "hours": hours,
                "eligible": eligible,
                "opens": opens,
                "clicks": clicks,
                "open_rate_pct": open_rate,
                "click_rate_pct": click_rate,
                "ctor_pct": ctor,
            }
        )

    total_sent = len(parsed_rows)
    total_opened = sum(1 for _, o, _ in parsed_rows if o is not None)
    total_clicked = sum(1 for _, _, c in parsed_rows if c is not None)

    peak_window = "6h"
    if total_sent > 0:
        # Find window with largest incremental gain in opens/clicks
        prev_o = 0
        best_gain = -1
        for c in cohorts:
            gain = int(c["opens"]) - prev_o
            prev_o = int(c["opens"])
            if gain >= best_gain:
                best_gain = gain
                peak_window = str(c["window"])

    if total_sent == 0:
        recommendation = "Send your first wave to capture real 2h, 6h, and 12h engagement maturity benchmarks."
    else:
        c2, c6, c12 = cohorts[0], cohorts[1], cohorts[2]
        recommendation = (
            f"Peak engagement velocity settles by the {peak_window} mark "
            f"({c2['open_rate_pct']}% at 2h -> {c6['open_rate_pct']}% at 6h -> {c12['open_rate_pct']}% at 12h). "
            "Wait at least 6h–12h after wave launch before evaluating A/B winners."
        )

    return {
        "campaign_id": campaign_id,
        "total_sent": total_sent,
        "total_opened": total_opened,
        "total_clicked": total_clicked,
        "overall_open_rate_pct": round((total_opened / total_sent) * 100, 1) if total_sent else 0.0,
        "overall_click_rate_pct": round((total_clicked / total_sent) * 100, 1) if total_sent else 0.0,
        "cohorts": cohorts,
        "peak_window": peak_window,
        "recommendation": recommendation,
        "source": "live" if total_sent > 0 else "empty",
    }


# ---------------------------------------------------------------------------
# Deterministic Policy Engine (LLM cannot bypass these checks)
# ---------------------------------------------------------------------------
class PolicyEngine:
    @staticmethod
    async def is_globally_suppressed(email_addr: str) -> Optional[dict[str, Any]]:
        cleaned = email_addr.strip().lower()
        if not cleaned:
            return {"reason": "empty_email"}
        records = await pb.list_records(
            "global_suppressions",
            filter_expr=f'email = "{pb_escape(cleaned)}"',
            per_page=1,
        )
        return records[0] if records else None

    @staticmethod
    async def add_global_suppression(
        email_addr: str, reason: str, source_campaign_id: str = ""
    ) -> dict[str, Any]:
        cleaned = email_addr.strip().lower()
        existing = await PolicyEngine.is_globally_suppressed(cleaned)
        if existing:
            return existing
        created = await pb.create_record(
            "global_suppressions",
            {
                "email": cleaned,
                "reason": reason,
                "source_campaign_id": source_campaign_id,
            },
        )
        return created or {"email": cleaned, "reason": reason}

    @staticmethod
    async def check_lead_eligibility(
        lead: dict[str, Any],
        target_offer_id: str,
        campaign: dict[str, Any],
        sender: Optional[dict[str, Any]],
        goal: dict[str, Any],
        domain_policy: Optional[dict[str, Any]],
    ) -> tuple[bool, str]:
        lead_email = str(lead.get("email") or "").strip().lower()
        if not lead_email or "@" not in lead_email:
            return False, "Invalid email address"

        # 1. Global Suppression Check
        suppressed = await PolicyEngine.is_globally_suppressed(lead_email)
        if suppressed:
            return (
                False,
                f"Blocked by Global Suppression ({suppressed.get('reason', 'suppressed')})",
            )

        # 2. Sequence Paused or Halted Status Check
        raw_seq_status = str(lead.get("sequence_status") or "new").strip().lower()
        if lead.get("sequence_paused") or raw_seq_status in (
            "skipped",
            "paused",
            "suppressed",
            "bounced",
            "completed",
            "replied_not_interested",
            "replied_bounce",
        ):
            return False, f"Sequence halted ({raw_seq_status or 'paused'})"

        # 3. Multi-Touch Follow-Up Cadence (Same Offer) OR 14-Day Cross-Offer Cooldown
        last_emailed_at = lead.get("last_emailed_at")
        last_offer_id = str(lead.get("last_offer_id") or "")
        target_id_str = str(target_offer_id or "")
        if last_emailed_at and last_offer_id and last_offer_id != target_id_str:
            try:
                last_dt = _parse_iso_dt(last_emailed_at)
                if last_dt is not None:
                    days_since = (utc_now() - last_dt).total_seconds() / 86400.0
                    if days_since < COOLDOWN_DAYS:
                        remaining = max(1, int(math.ceil(COOLDOWN_DAYS - days_since)))
                        return (
                            False,
                            f"14-day cross-offer cooldown active ({remaining}d remaining before promoting another offer)",
                        )
            except Exception:
                pass
        elif last_offer_id == target_id_str and (
            last_emailed_at or int(lead.get("sequence_step") or 0) > 0
        ):
            max_steps = _clamp_sequence_steps(
                lead.get("max_sequence_steps") or campaign.get("max_sequence_steps") or DEFAULT_SEQUENCE_STEPS
            )
            current_step = max(
                int(lead.get("sequence_step") or 0),
                1 if last_emailed_at else 0,
            )
            if current_step >= max_steps:
                return False, f"Completed {max_steps}-touch sequence for this offer"
            next_due = _parse_iso_dt(lead.get("next_followup_at"))
            if next_due is None:
                last_dt = _parse_iso_dt(last_emailed_at)
                if last_dt is not None:
                    next_due = last_dt + timedelta(days=_followup_delay_days(current_step))
            if next_due is not None and next_due > utc_now():
                return (
                    False,
                    f"Follow-up Step {current_step + 1}/{max_steps} scheduled for {next_due.strftime('%b %d')}",
                )

        # 4. Bounce Auto-Kill Guardrail (>= 3.0% or domain max)
        max_bounce = float(
            (domain_policy or {}).get("max_bounce_rate_pct") or HARD_MAX_BOUNCE_RATE_PCT
        )
        camp_bounce = float(campaign.get("bounce_rate_pct") or 0.0)
        if camp_bounce >= max_bounce:
            return False, f"Bounce rate {camp_bounce:.1f}% >= {max_bounce:.1f}% safety limit"

        # 5. Daily Warm-up & Goal Cap Check
        if sender:
            eff_limit = calc_effective_daily_limit(sender)
            sent_today = int(sender.get("sent_today") or campaign.get("sent_today") or 0)
            goal_cap = max(1, int(goal.get("max_daily_emails") or 200))
            dom_ceiling = max(1, int((domain_policy or {}).get("domain_daily_ceiling") or 250))
            hard_cap = min(eff_limit, goal_cap, dom_ceiling)
            if sent_today >= hard_cap:
                return False, f"Reached safe daily limit ({sent_today}/{hard_cap})"

        return True, "Allowed by Policy Engine"

    @staticmethod
    async def enforce_bounce_kill_switches(
        campaigns: list[dict[str, Any]],
        domain_policies: dict[str, dict[str, Any]],
    ) -> list[dict[str, Any]]:
        triggered_decisions: list[dict[str, Any]] = []
        for camp in campaigns:
            if camp.get("status") == "protected":
                continue
            sender_email = str(camp.get("sender_email") or "")
            dom = sender_email.split("@", 1)[1].lower() if "@" in sender_email else "default"
            pol = domain_policies.get(dom, {})
            threshold = float(pol.get("max_bounce_rate_pct") or HARD_MAX_BOUNCE_RATE_PCT)
            bounce = float(camp.get("bounce_rate_pct") or 0.0)
            if bounce >= threshold and pol.get("auto_pause_on_bounce", True):
                reason = f"Auto-paused: Bounce rate {bounce:.1f}% exceeded {threshold:.1f}% safety cap"
                await pb.update_record(
                    "campaigns",
                    camp["id"],
                    {"status": "protected", "status_reason": reason},
                )
                dec = await log_decision(
                    campaign_id=camp["id"],
                    campaign_name=str(camp.get("offer_name") or camp["id"]),
                    category="guardrail",
                    tool_name="policy_auto_kill_switch",
                    policy_status="blocked_by_policy",
                    policy_note=f"Deterministic guardrail paused campaign at {bounce:.1f}% bounce",
                    what=f"Auto-paused {camp.get('offer_name')} to protect domain reputation",
                    why=f"Bounce rate reached {bounce:.1f}%, crossing the {threshold:.1f}% threshold.",
                    result="Sending halted immediately · Domain reputation protected",
                    duration_ms=12,
                    raw_payload={"campaign_id": camp["id"], "bounce_rate_pct": bounce},
                )
                triggered_decisions.append(dec)
        return triggered_decisions

    @staticmethod
    def clamp_daily_limit(
        requested_limit: int,
        sender: Optional[dict[str, Any]],
        goal: dict[str, Any],
        domain_policy: Optional[dict[str, Any]],
    ) -> tuple[int, Literal["allowed", "modified_by_policy", "blocked_by_policy"], str]:
        goal_max = max(1, int(goal.get("max_daily_emails") or 200))
        budget_usd = max(1.0, float(goal.get("daily_budget_usd") or 40.0))
        # Rough operational email + LLM compute cost guardrail (~$0.05/email max budget ceiling)
        budget_email_cap = max(10, int(budget_usd * 20))
        sender_cap = calc_effective_daily_limit(sender) if sender else goal_max
        dom_cap = max(1, int((domain_policy or {}).get("domain_daily_ceiling") or 250))

        ceiling = min(goal_max, budget_email_cap, sender_cap, dom_cap)
        requested_clean = max(0, int(requested_limit))

        if requested_clean == 0:
            return 0, "allowed", "Campaign paused / 0 daily limit"
        if requested_clean > ceiling:
            return (
                ceiling,
                "modified_by_policy",
                f"Clamped requested {requested_clean}/day down to safe cap {ceiling}/day (warm-up={sender_cap}, goal={goal_max}, domain={dom_cap})",
            )
        return (
            requested_clean,
            "allowed",
            f"Within warm-up ({sender_cap}/day), goal ({goal_max}/day), and budget guardrails",
        )


# ---------------------------------------------------------------------------
# Logging & State Builders
# ---------------------------------------------------------------------------
async def log_decision(
    *,
    campaign_id: str,
    campaign_name: str,
    category: Literal["reply", "ab_test", "budget", "guardrail", "personalization"],
    tool_name: str,
    policy_status: Literal["allowed", "modified_by_policy", "blocked_by_policy"],
    policy_note: str,
    what: str,
    why: str,
    result: str,
    duration_ms: int,
    raw_payload: dict[str, Any],
) -> dict[str, Any]:
    payload = {
        "campaign_id": campaign_id,
        "campaign_name": campaign_name,
        "category": category,
        "tool_name": tool_name,
        "policy_status": policy_status,
        "policy_note": policy_note,
        "what": what,
        "why": why,
        "result": result,
        "duration_ms": int(duration_ms),
        "raw_payload": raw_payload,
    }
    rec = await pb.create_record("agent_decisions", payload)
    return rec or payload


async def append_chat_message(role: Literal["user", "agent"], text: str) -> dict[str, Any]:
    payload = {
        "role": role,
        "text": text,
        "timestamp_label": format_hhmm(),
    }
    rec = await pb.create_record("agent_messages", payload)
    return rec or payload


async def ensure_goal_record() -> dict[str, Any]:
    goals = await pb.list_records("agent_goals", per_page=1)
    if goals:
        return goals[0]
    created = await pb.create_record(
        "agent_goals",
        {
            "goal_summary": "Scale profitable CPA offers while keeping bounce rates under 3%",
            "target_monthly_profit_usd": 5000,
            "daily_budget_usd": 40,
            "max_daily_emails": 200,
            "execution_mode": "supervised",
            "run_state": "working",
            "autopilot_interval_minutes": AUTOPILOT_INTERVAL_MINUTES,
        },
    )
    return created or {
        "id": "default_goal",
        "goal_summary": "Scale profitable CPA offers while keeping bounce rates under 3%",
        "target_monthly_profit_usd": 5000,
        "daily_budget_usd": 40,
        "max_daily_emails": 200,
        "execution_mode": "supervised",
        "run_state": "working",
    }


def serialize_goal(g: dict[str, Any], has_pending: bool = False) -> dict[str, Any]:
    run_state = g.get("run_state") or "working"
    if has_pending and run_state != "paused":
        run_state = "awaiting_approval"
    return {
        "id": g.get("id", "default_goal"),
        "goalSummary": g.get("goal_summary")
        or "Scale profitable CPA offers while keeping bounce rates under 3%",
        "targetMonthlyProfitUsd": int(g.get("target_monthly_profit_usd") or 5000),
        "dailyBudgetUsd": float(g.get("daily_budget_usd") or 40),
        "maxDailyEmails": int(g.get("max_daily_emails") or 200),
        "executionMode": (
            "autopilot" if g.get("execution_mode") == "autopilot" else "supervised"
        ),
        "runState": run_state,
    }


async def build_agent_state() -> dict[str, Any]:
    (
        goal_raw,
        campaigns_raw,
        decisions_raw,
        messages_raw,
        approvals_raw,
        replies_raw,
        postbacks_raw,
        suppressions_raw,
        senders_raw,
    ) = await asyncio.gather(
        ensure_goal_record(),
        pb.list_records("campaigns", per_page=100),
        pb.list_records("agent_decisions", sort="-created", per_page=60),
        pb.list_records("agent_messages", sort="created", per_page=60),
        pb.list_records("agent_approvals", filter_expr='status = "pending"', per_page=5),
        pb.list_records("inbound_replies", sort="-created", per_page=200),
        pb.list_records("postbacks", sort="-created", per_page=500),
        pb.list_records("global_suppressions", per_page=500),
        pb.list_records("senders", per_page=100),
    )

    senders_by_id = {s["id"]: s for s in senders_raw if "id" in s}

    # Index replies & postbacks by campaign_id
    replies_by_camp: dict[str, list[dict[str, Any]]] = {}
    for rep in replies_raw:
        cid = str(rep.get("campaign_id") or "")
        replies_by_camp.setdefault(cid, []).append(rep)

    postbacks_by_camp: dict[str, list[dict[str, Any]]] = {}
    total_verified_revenue = 0.0
    for pbk in postbacks_raw:
        if pbk.get("status") == "reversed":
            continue
        payout = float(pbk.get("payout_usd") or 0.0)
        total_verified_revenue += payout
        cid = str(pbk.get("campaign_id") or "")
        postbacks_by_camp.setdefault(cid, []).append(pbk)

    campaigns_out: list[dict[str, Any]] = []
    for c in campaigns_raw:
        cid = c["id"]
        c_replies = replies_by_camp.get(cid, [])
        c_postbacks = postbacks_by_camp.get(cid, [])
        sender = senders_by_id.get(str(c.get("sender_id") or ""))

        interested_n = sum(1 for r in c_replies if r.get("classification") == "interested")
        question_n = sum(1 for r in c_replies if r.get("classification") == "question")
        not_int_n = sum(1 for r in c_replies if r.get("classification") == "not_interested")
        ooo_n = sum(1 for r in c_replies if r.get("classification") == "out_of_office")

        ctr_a = float(c.get("ab_ctr_a") or 0.0)
        ctr_b = float(c.get("ab_ctr_b") or 0.0)
        winner = c.get("ab_winner") or "Testing"
        lift_pct = 0
        if ctr_a > 0 and ctr_b > 0:
            if winner == "A":
                lift_pct = int(round(((ctr_a - ctr_b) / ctr_b) * 100))
            else:
                lift_pct = int(round(((ctr_b - ctr_a) / ctr_a) * 100))

        verified_rev = sum(float(p.get("payout_usd") or 0.0) for p in c_postbacks)
        cpa_payout = float(c.get("cpa_payout_usd") or 0.0)
        warmup_day = (
            get_warmup_day(sender.get("warmup_started_at"))
            if sender
            else int(c.get("warmup_day") or 0)
        )
        today_limit = int(
            c.get("today_limit")
            or (calc_effective_daily_limit(sender) if sender else 20)
        )
        smart_tags_raw = c.get("smart_tags")
        smart_tags = smart_tags_raw if isinstance(smart_tags_raw, list) else []

        campaigns_out.append(
            {
                "id": cid,
                "offerId": c.get("offer_id") or "",
                "offerName": c.get("offer_name") or "Untitled Offer",
                "niche": c.get("niche") or "General",
                "cpaPayoutUsd": cpa_payout,
                "status": c.get("status")
                if c.get("status") in ("running", "warming", "protected")
                else "warming",
                "statusReason": c.get("status_reason") or "Managed by Autonomous Agent",
                "senderLabel": c.get("sender_label")
                or (sender.get("label") if sender else "Primary Inbox"),
                "senderEmail": c.get("sender_email")
                or (sender.get("from_email") if sender else ""),
                "warmupDay": warmup_day,
                "sentToday": int(c.get("sent_today") or 0),
                "todayLimit": today_limit,
                "bounceRatePct": float(c.get("bounce_rate_pct") or 0.0),
                "openRatePct": float(c.get("open_rate_pct") or 0.0),
                "replyCounts": {
                    "total": len(c_replies),
                    "interested": interested_n,
                    "question": question_n,
                    "notInterested": not_int_n,
                    "outOfOffice": ooo_n,
                },
                "abTest": {
                    "dimension": c.get("ab_dimension") or "Subject Line",
                    "variantA": c.get("ab_variant_a") or "Control Copy",
                    "variantB": c.get("ab_variant_b") or "Personalized Hook",
                    "ctrA": ctr_a,
                    "ctrB": ctr_b,
                    "openA": float(c.get("ab_open_a") or 0.0),
                    "openB": float(c.get("ab_open_b") or 0.0),
                    "winner": winner if winner in ("A", "B", "Testing") else "Testing",
                    "liftPct": lift_pct,
                    "sampleSize": int(c.get("ab_sample_size") or 0),
                    "minSample": int(c.get("ab_min_sample") or 100),
                },
                "smartTags": smart_tags,
                "recentReplies": [
                    {
                        "id": r["id"],
                        "leadName": r.get("lead_name") or r.get("lead_email") or "Lead",
                        "leadEmail": r.get("lead_email") or "",
                        "company": r.get("company") or "Prospect",
                        "classification": r.get("classification") or "question",
                        "snippet": r.get("body_snippet") or "",
                        "aiAction": r.get("ai_action") or "Sequence paused automatically",
                        "timeAgo": format_time_ago(r.get("created")),
                    }
                    for r in c_replies[:8]
                ],
                "optimalSendWindow": c.get("optimal_send_window") or "09:00–11:30 Local",
                "estMonthlyRevenueUsd": int(round(verified_rev or (cpa_payout * max(0, interested_n)))),
                "verifiedConversions": len(c_postbacks),
                "verifiedRevenueUsd": round(verified_rev, 2),
                "avgIntentScore": int(c.get("avg_intent_score") or 75),
            }
        )

    decisions_out = [
        {
            "id": d["id"],
            "timestamp": format_time_ago(d.get("created")),
            "campaignId": d.get("campaign_id") or "",
            "campaignName": d.get("campaign_name") or "Portfolio",
            "category": d.get("category") or "budget",
            "toolName": d.get("tool_name") or "autonomous_loop",
            "policyStatus": d.get("policy_status") or "allowed",
            "policyNote": d.get("policy_note") or "",
            "what": d.get("what") or "",
            "why": d.get("why") or "",
            "result": d.get("result") or "",
            "durationMs": int(d.get("duration_ms") or 0),
            "rawPayload": d.get("raw_payload") if isinstance(d.get("raw_payload"), dict) else {},
        }
        for d in decisions_raw
    ]

    messages_out = [
        {
            "id": m["id"],
            "role": "user" if m.get("role") == "user" else "agent",
            "text": m.get("text") or "",
            "timestamp": m.get("timestamp_label") or format_hhmm(m.get("created")),
        }
        for m in messages_raw
    ]

    pending_out = None
    if approvals_raw:
        ap = approvals_raw[0]
        pending_out = {
            "id": ap["id"],
            "campaignId": ap.get("campaign_id") or "",
            "campaignName": ap.get("campaign_name") or "Campaign",
            "title": ap.get("title") or "Pending Action",
            "what": ap.get("what") or "",
            "why": ap.get("why") or "",
            "impactEstimate": ap.get("impact_estimate") or "",
            "toolName": ap.get("tool_name") or "allocate_offer_campaign",
            "rawPayload": ap.get("raw_payload") if isinstance(ap.get("raw_payload"), dict) else {},
        }

    return {
        "goal": serialize_goal(goal_raw, has_pending=bool(pending_out)),
        "campaigns": campaigns_out,
        "decisions": decisions_out,
        "messages": messages_out,
        "pendingApproval": pending_out,
        "suppressionCount": len(suppressions_raw),
        "verifiedRevenueUsd": round(total_verified_revenue, 2),
    }


# ---------------------------------------------------------------------------
# Reply Classifier & IMAP Poller (Auto-Pause Sequences on Reply)
# ---------------------------------------------------------------------------
async def classify_reply_with_groq(subject: str, body: str) -> tuple[str, str]:
    text = f"{subject}\n{body}".strip()
    lower = text.lower()

    # Deterministic bounce/auto-responder detection first
    if any(
        kw in lower
        for kw in (
            "delivery status notification",
            "undeliverable",
            "address not found",
            "mailbox unavailable",
            "550 5.1.",
            "mailer-daemon",
        )
    ):
        return "bounce", "Added to Global Suppression and halted sequence immediately."

    if GROQ_API_KEY:
        try:
            client = AsyncGroq(api_key=GROQ_API_KEY)
            resp = await client.chat.completions.create(
                model=GROQ_MODEL,
                temperature=0.1,
                response_format={"type": "json_object"},
                messages=[
                    {
                        "role": "system",
                        "content": (
                            "Classify an inbound cold-email reply into strictly one of: "
                            "interested, question, out_of_office, not_interested, bounce. "
                            'Return JSON: {"classification": "...", "ai_action": "short next step"}.'
                        ),
                    },
                    {"role": "user", "content": f"Subject: {subject}\nBody:\n{body[:1500]}"},
                ],
            )
            parsed = json.loads(resp.choices[0].message.content or "{}")
            cls = str(parsed.get("classification") or "question").strip().lower()
            if cls not in (
                "interested",
                "question",
                "out_of_office",
                "not_interested",
                "bounce",
            ):
                cls = "question"
            action = str(
                parsed.get("ai_action")
                or "Paused automated sequence and logged intent."
            )
            return cls, action
        except Exception as exc:
            logger.warning("Groq reply classification failed, using rules: %s", exc)

    if any(kw in lower for kw in ("unsubscribe", "remove me", "not interested", "stop emailing")):
        return "not_interested", "Paused sequence and added lead to Global Suppression."
    if any(kw in lower for kw in ("out of office", "ooo", "on vacation", "auto-reply")):
        return "out_of_office", "Paused automated follow-ups until return date."
    if any(kw in lower for kw in ("interested", "send link", "quote", "call me", "yes", "pricing")):
        return "interested", "Paused sequence and flagged hot lead for immediate follow-up."
    return "question", "Paused automated follow-ups and queued personalized answer."


async def process_inbound_reply(
    *,
    lead_email: str,
    subject: str,
    body_snippet: str,
    lead_name: str = "",
    company: str = "",
    campaign_id: str = "",
) -> dict[str, Any]:
    cleaned_email = lead_email.strip().lower()
    classification, ai_action = await classify_reply_with_groq(subject, body_snippet)

    # Locate matching lead(s) in PocketBase & AUTO-PAUSE active sequences
    leads = await pb.list_records(
        "leads",
        filter_expr=f'email = "{pb_escape(cleaned_email)}"',
        per_page=10,
    )
    resolved_campaign_id = campaign_id
    for lead in leads:
        if not resolved_campaign_id and lead.get("last_offer_id"):
            camps = await pb.list_records(
                "campaigns",
                filter_expr=f'offer_id = "{pb_escape(str(lead["last_offer_id"]))}"',
                per_page=1,
            )
            if camps:
                resolved_campaign_id = camps[0]["id"]
        if not lead_name:
            lead_name = f"{lead.get('first_name', '')} {lead.get('last_name', '')}".strip()
        if not company:
            company = str(lead.get("company") or "")
        await pb.update_record(
            "leads",
            lead["id"],
            {
                "sequence_paused": True,
                "sequence_status": f"replied_{classification}",
            },
        )

    # Global Suppression for negative opt-outs or hard bounces
    if classification in ("not_interested", "bounce"):
        await PolicyEngine.add_global_suppression(
            cleaned_email, classification, resolved_campaign_id
        )

    camp_name = "Portfolio"
    if resolved_campaign_id:
        camp = await pb.get_record("campaigns", resolved_campaign_id)
        if camp:
            camp_name = str(camp.get("offer_name") or resolved_campaign_id)

    reply_rec = await pb.create_record(
        "inbound_replies",
        {
            "campaign_id": resolved_campaign_id,
            "lead_email": cleaned_email,
            "lead_name": lead_name or cleaned_email.split("@")[0],
            "company": company or "Prospect",
            "subject": subject[:200],
            "body_snippet": body_snippet[:500],
            "classification": classification,
            "ai_action": ai_action,
            "sequence_paused": True,
            "processed": True,
        },
    )

    await log_decision(
        campaign_id=resolved_campaign_id,
        campaign_name=camp_name,
        category="reply",
        tool_name="check_unread_replies",
        policy_status="allowed",
        policy_note="Auto-paused active follow-up sequence on reply",
        what=f"Classified reply from {cleaned_email} as '{classification}'",
        why=f"Inbound message: \"{body_snippet[:90]}\"",
        result=f"Sequence paused automatically · {ai_action}",
        duration_ms=95,
        raw_payload={"lead_email": cleaned_email, "classification": classification},
    )
    return reply_rec or {"lead_email": cleaned_email, "classification": classification}


def _sync_fetch_imap_unseen(
    host: str, port: int, username: str, password: str, limit: int = 10
) -> list[dict[str, str]]:
    fetched: list[dict[str, str]] = []
    mail = imaplib.IMAP4_SSL(host, port)
    try:
        mail.login(username, password)
        mail.select("INBOX")
        status, data = mail.search(None, "UNSEEN")
        if status != "OK" or not data or not data[0]:
            return fetched
        msg_ids = data[0].split()[-limit:]
        for mid in msg_ids:
            res, msg_data = mail.fetch(mid, "(RFC822)")
            if res != "OK" or not msg_data or not isinstance(msg_data[0], tuple):
                continue
            raw_bytes = msg_data[0][1]
            parsed = email_stdlib.message_from_bytes(raw_bytes)
            from_hdr = email_stdlib.utils.parseaddr(parsed.get("From", ""))[1]
            subj_parts = decode_header(parsed.get("Subject", ""))
            subject = "".join(
                part.decode(enc or "utf-8", errors="ignore")
                if isinstance(part, bytes)
                else str(part)
                for part, enc in subj_parts
            )
            body = ""
            if parsed.is_multipart():
                for part in parsed.walk():
                    if part.get_content_type() == "text/plain":
                        payload = part.get_payload(decode=True)
                        if payload:
                            body = payload.decode(errors="ignore")
                            break
            else:
                payload = parsed.get_payload(decode=True)
                if payload:
                    body = payload.decode(errors="ignore")
            if from_hdr:
                fetched.append(
                    {
                        "lead_email": from_hdr,
                        "subject": subject or "(No Subject)",
                        "body": (body or "").strip()[:500],
                    }
                )
    finally:
        try:
            mail.logout()
        except Exception:
            pass
    return fetched


async def poll_all_inboxes_for_replies() -> int:
    senders = await pb.list_records("senders", per_page=50)
    processed_count = 0
    for sender in senders:
        imap_host = str(sender.get("imap_host") or "").strip()
        if not imap_host:
            smtp_host = str(sender.get("host") or "").strip()
            if smtp_host.startswith("smtp."):
                imap_host = "imap." + smtp_host[5:]
        username = str(sender.get("username") or sender.get("from_email") or "").strip()
        password = str(sender.get("password") or "").strip()
        if not imap_host or not username or not password:
            continue
        imap_port = int(sender.get("imap_port") or 993)
        try:
            messages = await asyncio.to_thread(
                _sync_fetch_imap_unseen, imap_host, imap_port, username, password
            )
            for m in messages:
                await process_inbound_reply(
                    lead_email=m["lead_email"],
                    subject=m["subject"],
                    body_snippet=m["body"],
                )
                processed_count += 1
        except Exception as exc:
            logger.warning("IMAP poll skipped for %s (%s): %s", username, imap_host, exc)
    return processed_count


# ---------------------------------------------------------------------------
# Real Email Dispatch (aiosmtplib + Click Tracking)
# ---------------------------------------------------------------------------
async def send_smtp_email(
    sender: dict[str, Any],
    to_email: str,
    subject: str,
    body_text: str,
    html_body: Optional[str] = None,
) -> tuple[bool, str]:
    host = str(sender.get("host") or "").strip()
    port = int(sender.get("port") or 587)
    username = str(sender.get("username") or "").strip()
    password = str(sender.get("password") or "").strip()
    from_email = str(sender.get("from_email") or username).strip()
    from_name = str(sender.get("from_name") or sender.get("label") or "").strip()

    if not host or not from_email:
        return False, "Sender SMTP host or from_email missing"

    msg = EmailMessage()
    msg["From"] = f"{from_name} <{from_email}>" if from_name else from_email
    msg["To"] = to_email
    msg["Subject"] = subject
    msg.set_content(body_text)
    if html_body:
        msg.add_alternative(html_body, subtype="html")

    try:
        use_tls = port == 465
        await aiosmtplib.send(
            msg,
            hostname=host,
            port=port,
            username=username or None,
            password=password or None,
            use_tls=use_tls,
            start_tls=not use_tls,
            timeout=20,
        )
        return True, "Sent via SMTP"
    except Exception as exc:
        return False, str(exc)


# ---------------------------------------------------------------------------
# Offline Fallback Helpers (pure string logic, zero regex — used only if
# GROQ_API_KEY is missing or an LLM request fails)
# ---------------------------------------------------------------------------
def _fallback_parse_email_local_part(email_addr: str) -> dict[str, str]:
    cleaned = str(email_addr or "").strip().lower()
    if "@" not in cleaned:
        return {"first_name": "", "company_name": "", "business_niche": ""}

    local = cleaned.split("@", 1)[0]
    for sep in (".", "_", "-"):
        local = local.replace(sep, " ")
    tokens = [tok.rstrip("0123456789") for tok in local.split() if tok.rstrip("0123456789")]
    if not tokens:
        return {"first_name": "", "company_name": "", "business_niche": ""}

    generic_prefixes = {
        "info", "sales", "support", "admin", "contact", "hello", "hi",
        "office", "team", "mail", "email", "help", "billing", "noreply",
    }
    meaningful = [t for t in tokens if t not in generic_prefixes] or tokens
    first_name = meaningful[0].title() if len(meaningful) >= 2 and meaningful[0].isalpha() else ""
    company_name = " ".join(meaningful).title()
    return {
        "first_name": first_name,
        "company_name": company_name,
        "business_niche": "",
    }


_BROAD_DIRECTORY_DOMAINS = {
    "yelp.com", "yellowpages.com", "bbb.org", "thumbtack.com", "angi.com",
    "angieslist.com", "homeadvisor.com", "google.com", "maps.google.com",
    "facebook.com", "linkedin.com", "instagram.com", "nextdoor.com",
    "houzz.com", "chamberofcommerce.com", "mapquest.com", "manta.com",
}

_DISTINCT_URL_NICHE_TOPICS = {
    "tennis", "golf", "soccer", "baseball", "basketball", "hockey", "fishing",
    "hunting", "automotive", "autorepair", "auto", "repair", "mechanic", "tires",
    "dealership", "fitness", "weight", "gym", "yoga", "nutrition", "supplements",
    "roofing", "roof", "plumbing", "plumber", "hvac", "painting", "paintings",
    "remodeling", "landscaping", "bathtub", "refinishing", "cleaning", "solar",
    "dental", "dentist", "legal", "attorney", "lawyer", "realty", "realestate",
    "mortgage", "insurance", "software", "saas", "crypto", "casino", "jewelry",
    "fashion", "bakery", "pizza", "restaurant", "pets", "veterinary", "wedding",
    "photography", "salon", "spa",
}


def _extract_source_domain(source_url: str) -> str:
    raw = str(source_url or "").strip().lower()
    if not raw:
        return ""
    candidate = raw if "://" in raw else f"https://{raw}"
    try:
        parsed = urlparse(candidate)
        host = (parsed.netloc or parsed.path.split("/", 1)[0]).strip().lower()
    except Exception:
        host = raw.split("/", 1)[0].strip().lower()
    if "@" in host:
        host = host.split("@", 1)[1]
    if ":" in host:
        host = host.split(":", 1)[0]
    if host.startswith("www."):
        host = host[4:]
    return host


def _extract_domain_tokens(domain_host: str) -> set[str]:
    if not domain_host:
        return set()
    parts = [p for p in domain_host.split(".") if p]
    if len(parts) >= 2 and parts[-1] in {
        "com", "net", "org", "co", "io", "ai", "biz", "info", "us", "uk", "ca", "au",
    }:
        parts = parts[:-1]
    if len(parts) >= 2 and parts[-1] in {"co", "com"}:
        parts = parts[:-1]
    tokens: set[str] = set()
    stop_tokens = {
        "www", "shop", "store", "pro", "club", "site", "online", "web",
        "home", "best", "top", "info", "blog", "news", "page", "hub", "app",
        "the", "and", "for", "official",
    }
    for part in parts:
        cleaned = part.replace("-", " ").replace("_", " ")
        for tok in cleaned.split():
            if len(tok) >= 3 and tok not in stop_tokens:
                tokens.add(tok)
    return tokens


def _fallback_check_relevance(
    business_niche: str, offer_niche: str, offer_name: str, source_url: str = ""
) -> dict[str, Any]:
    bn = str(business_niche or "").strip().lower()
    on = str(offer_niche or "").strip().lower()
    of_name = str(offer_name or "").strip().lower()
    src_host = _extract_source_domain(source_url)

    if not on or on in ("general", "b2b", "business", "all", "other"):
        return {
            "action": "send",
            "relevant": True,
            "relevance_score": 70,
            "website_niche": src_host or "",
            "reason": f"Broad offer '{offer_name or offer_niche}' accepts lead niche '{business_niche or 'Unknown'}'",
        }

    target_words = {
        w
        for w in f"{on} {of_name}".replace("/", " ").replace("&", " ").replace("-", " ").split()
        if len(w) >= 3
    }

    website_aligned = False
    is_broad_directory = False
    if src_host:
        is_broad_directory = (
            src_host in _BROAD_DIRECTORY_DOMAINS
            or "directory" in src_host
            or "yellowpages" in src_host
        )
        if not is_broad_directory:
            dom_tokens = _extract_domain_tokens(src_host)
            conflicting_topics = (dom_tokens & _DISTINCT_URL_NICHE_TOPICS) - target_words
            if conflicting_topics and not (dom_tokens & target_words):
                topic_str = ", ".join(sorted(conflicting_topics))
                return {
                    "action": "skip",
                    "relevant": False,
                    "relevance_score": 10,
                    "website_niche": topic_str,
                    "reason": (
                        f"Website Niche Analysis: source website '{src_host}' indicates unrelated niche ({topic_str}) "
                        f"and does not align with '{offer_niche}' offer intent"
                    ),
                }
            if dom_tokens & target_words:
                website_aligned = True

    if not bn:
        if website_aligned:
            return {
                "action": "send",
                "relevant": True,
                "relevance_score": 90,
                "website_niche": src_host,
                "reason": f"Website Niche Analysis: source website '{src_host}' aligns with campaign offer niche '{offer_niche}'",
            }
        return {
            "action": "skip",
            "relevant": False,
            "relevance_score": 25,
            "website_niche": src_host or "",
            "reason": f"No identifiable business niche to match target offer niche '{offer_niche}'",
        }

    if bn in on or on in bn or bn in of_name:
        return {
            "action": "send",
            "relevant": True,
            "relevance_score": 92,
            "website_niche": src_host or "",
            "reason": (
                f"Lead niche '{business_niche}' and source website '{src_host}' align with '{offer_niche}'"
                if website_aligned
                else f"Lead niche '{business_niche}' matches campaign offer niche '{offer_niche}'"
            ),
        }

    bn_words = {w for w in bn.replace("/", " ").replace("&", " ").split() if len(w) >= 3}
    if bn_words & target_words:
        return {
            "action": "send",
            "relevant": True,
            "relevance_score": 85,
            "website_niche": src_host or "",
            "reason": f"Lead niche '{business_niche}' overlaps with '{offer_niche}'",
        }

    return {
        "action": "skip",
        "relevant": False,
        "relevance_score": 15,
        "website_niche": src_host or "",
        "reason": f"Mismatch: sending '{offer_niche}' offer to '{business_niche}' lead",
    }


# ---------------------------------------------------------------------------
# Groq Autonomous Agent (Tool-Calling Loop + Personalization at Scale)
# ---------------------------------------------------------------------------
AGENT_TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "get_portfolio_snapshot",
            "description": "Fetch live CPA campaigns, warm-up caps, bounce rates, S2S postback revenue, and suppression stats.",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "allocate_offer_campaign",
            "description": "Scale daily email limit or pause/resume an offer campaign. Automatically gated by PolicyEngine & Supervised approval.",
            "parameters": {
                "type": "object",
                "properties": {
                    "campaign_id": {"type": "string"},
                    "new_today_limit": {"type": "integer"},
                    "status": {"type": "string", "enum": ["running", "warming", "protected"]},
                    "reason": {"type": "string"},
                },
                "required": ["campaign_id", "reason"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "evaluate_and_promote_winners",
            "description": "Evaluate A/B split test metrics on a campaign and promote the higher CTR variant (A or B) to 100% traffic.",
            "parameters": {
                "type": "object",
                "properties": {
                    "campaign_id": {"type": "string"},
                    "winner": {"type": "string", "enum": ["A", "B"]},
                    "reason": {"type": "string"},
                },
                "required": ["campaign_id", "winner", "reason"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "check_unread_replies",
            "description": "Poll configured IMAP inboxes for unread replies, classify intent, and auto-pause sequences.",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "infer_lead_context",
            "description": (
                "Use LLM reasoning to read a raw email address like 'mikeschultzpaintings@gmail.com' or "
                "'jmbathtubrefinishing@gmail.com' like a human and dynamically infer first_name, company_name, and business_niche."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "email": {
                        "type": "string",
                        "description": "The lead's email address to analyze.",
                    },
                    "first_name": {
                        "type": "string",
                        "description": "Optional existing first name if known.",
                    },
                    "company_name": {
                        "type": "string",
                        "description": "Optional existing company name if known.",
                    },
                    "business_niche": {
                        "type": "string",
                        "description": "Optional existing business niche if known.",
                    },
                },
                "required": ["email"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "check_relevance",
            "description": (
                "Compare a lead's inferred business_niche and optional source_url website against the campaign's offer_niche "
                "using Website Niche Analysis and LLM reasoning. Flags niche or source website mismatches "
                "(e.g., Fitness offer vs tennis-pro-shop.com, or Roofing offer vs Plumbing lead) as action='skip' and logs the reason."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "business_niche": {"type": "string"},
                    "offer_niche": {"type": "string"},
                    "offer_name": {"type": "string"},
                    "company_name": {"type": "string"},
                    "lead_email": {"type": "string"},
                    "source_url": {
                        "type": "string",
                        "description": "Optional source website URL or domain where the lead was scraped from, used for Website Niche Analysis.",
                    },
                    "campaign_id": {"type": "string"},
                },
                "required": ["business_niche", "offer_niche"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "write_icebreaker",
            "description": (
                "Write a hyper-personalized, friendly opening sentence referencing the lead's inferred first_name, "
                "company_name, and business_niche before sending an email."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "first_name": {"type": "string"},
                    "company_name": {"type": "string"},
                    "business_niche": {"type": "string"},
                    "offer_name": {"type": "string"},
                    "offer_niche": {"type": "string"},
                    "ab_hook": {"type": "string"},
                    "lead_email": {"type": "string"},
                    "campaign_id": {"type": "string"},
                },
                "required": ["company_name", "business_niche"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "run_personalization_pipeline",
            "description": (
                "Run the complete 3-step AI Personalization Pipeline for a lead email, optional source_url, and target offer_niche: "
                "1) infer_lead_context(email) -> first_name, company_name, business_niche; "
                "2) check_relevance(business_niche, offer_niche, source_url); "
                "3) if relevant, write_icebreaker(first_name, company_name, business_niche, offer_niche). "
                "Returns a clean JSON summary of the inference, relevance score, and icebreaker."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "email": {
                        "type": "string",
                        "description": "The lead's email address.",
                    },
                    "offer_niche": {
                        "type": "string",
                        "description": "The target offer niche (e.g., 'Fitness / Lose Weight', 'Home Painting', 'Roofing').",
                    },
                    "source_url": {
                        "type": "string",
                        "description": "Optional source website URL or domain where the lead was scraped from.",
                    },
                    "offer_name": {
                        "type": "string",
                        "description": "Optional offer name for tailored icebreaker context.",
                    },
                    "ab_hook": {
                        "type": "string",
                        "description": "Optional A/B hook or angle.",
                    },
                    "campaign_id": {
                        "type": "string",
                        "description": "Optional campaign ID for decision logging.",
                    },
                },
                "required": ["email", "offer_niche"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "generate_and_dispatch_wave",
            "description": (
                "Dispatch personalized CPA emails or scheduled 7-10 touch follow-ups across a multi-sender rotation pool. "
                "Executes infer_lead_context -> check_relevance (with source_url Website Niche Analysis) -> buyer-stage email copywriting "
                "under Global Suppression, 14-day cross-offer cooldown, bounce thresholds, and per-inbox warm-up caps."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "campaign_id": {"type": "string"},
                    "max_leads": {"type": "integer"},
                    "max_sequence_steps": {"type": "integer"},
                    "rotation_pool_id": {"type": "string"},
                },
                "required": ["campaign_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "update_goal_guardrails",
            "description": "Update user's monthly profit target, daily budget USD, or max daily email cap.",
            "parameters": {
                "type": "object",
                "properties": {
                    "target_monthly_profit_usd": {"type": "integer"},
                    "daily_budget_usd": {"type": "number"},
                    "max_daily_emails": {"type": "integer"},
                    "goal_summary": {"type": "string"},
                },
                "required": [],
            },
        },
    },
]


class GroqAutonomousAgent:
    async def _llm_infer_lead_context(
        self,
        email_addr: str,
        existing_first: str = "",
        existing_company: str = "",
        existing_niche: str = "",
    ) -> dict[str, Any]:
        cleaned = str(email_addr or "").strip().lower()
        first_out = str(existing_first or "").strip()
        company_out = str(existing_company or "").strip()
        niche_out = str(existing_niche or "").strip()
        reasoning = "Used provided lead metadata"
        confidence = "high"

        needs_inference = not (first_out and company_out and niche_out)
        if needs_inference and GROQ_API_KEY and "@" in cleaned:
            try:
                client = AsyncGroq(api_key=GROQ_API_KEY)
                resp = await client.chat.completions.create(
                    model=GROQ_MODEL,
                    temperature=0.1,
                    response_format={"type": "json_object"},
                    messages=[
                        {
                            "role": "system",
                            "content": (
                                "You are a human-level B2B lead intelligence analyst. "
                                "Read the email address string naturally like a human—without brittle rules—to infer: "
                                "1) first_name (if a person's first name or initials appear, e.g., 'mikeschultzpaintings@gmail.com' -> 'Mike'; if none/generic like info@, return ''), "
                                "2) company_name (cleanly formatted business name, e.g., 'mikeschultzpaintings@gmail.com' -> 'Mike Schultz Paintings', 'jmbathtubrefinishing@gmail.com' -> 'JM Bathtub Refinishing'), "
                                "3) business_niche (concise trade/industry label, e.g., 'Residential & Commercial Painting', 'Bathtub Refinishing', 'Plumbing', 'Roofing', 'Home Remodeling'; return '' if completely unidentifiable like random letters or personal gmail with no business clues). "
                                "Return strict JSON: "
                                '{"first_name": "...", "company_name": "...", "business_niche": "...", "confidence": "high|medium|low", "reasoning": "brief explanation"}.'
                            ),
                        },
                        {
                            "role": "user",
                            "content": (
                                f"Email address: {cleaned}\n"
                                f"Existing first_name (keep if non-empty): {first_out}\n"
                                f"Existing company_name (keep if non-empty): {company_out}\n"
                                f"Existing business_niche (keep if non-empty): {niche_out}"
                            ),
                        },
                    ],
                )
                parsed = json.loads(resp.choices[0].message.content or "{}")
                if not first_out:
                    first_out = str(parsed.get("first_name") or "").strip()
                if not company_out:
                    company_out = str(parsed.get("company_name") or "").strip()
                if not niche_out:
                    niche_out = str(parsed.get("business_niche") or "").strip()
                confidence = str(parsed.get("confidence") or "medium").strip().lower()
                reasoning = str(parsed.get("reasoning") or "Inferred via Groq LLM reasoning").strip()
                return {
                    "email": cleaned,
                    "first_name": first_out,
                    "company_name": company_out,
                    "business_niche": niche_out,
                    "confidence": confidence,
                    "reasoning": reasoning,
                }
            except Exception as exc:
                logger.warning("Groq infer_lead_context fallback for %s: %s", cleaned, exc)

        if needs_inference:
            fb = _fallback_parse_email_local_part(cleaned)
            first_out = first_out or fb["first_name"]
            company_out = company_out or fb["company_name"]
            niche_out = niche_out or fb["business_niche"]
            confidence = "low" if not GROQ_API_KEY else "medium"
            reasoning = (
                "Fallback local-part parsing (configure GROQ_API_KEY for full AI context inference)"
                if not GROQ_API_KEY
                else "Fallback after transient Groq API error"
            )

        return {
            "email": cleaned,
            "first_name": first_out,
            "company_name": company_out,
            "business_niche": niche_out,
            "confidence": confidence,
            "reasoning": reasoning,
        }

    async def _llm_check_relevance(
        self,
        *,
        business_niche: str,
        offer_niche: str,
        offer_name: str = "",
        company_name: str = "",
        lead_email: str = "",
        source_url: Optional[str] = None,
    ) -> dict[str, Any]:
        bn = str(business_niche or "").strip()
        on = str(offer_niche or "").strip()
        of_name = str(offer_name or "").strip()
        src_url = str(source_url or "").strip()
        src_domain = _extract_source_domain(src_url)

        if GROQ_API_KEY:
            try:
                website_analysis_rules = (
                    "Website Niche Analysis (mandatory whenever source_url is provided): "
                    "1) Inspect the source_url domain, subdomain, and path (for example, 'tennis-pro-shop.com' vs 'fitness-blender.com') to infer the source website's likely content and primary industry niche ('website_niche'). "
                    "2) Compare the source URL's likely content and niche directly with the campaign's offer_niche and offer_name. "
                    "3) Even if the email string looks clean or a keyword matched during scraping, if the source URL's likely content indicates an unrelated niche (for example, offer_niche='Fitness / Lose Weight' vs source_url='tennis-pro-shop.com' or 'autorepair-hub.com'), "
                    "you MUST set action='skip', relevant=false, and explain in 'reason' that Website Niche Analysis found the source website's likely content does not align with the campaign's offer niche. "
                    "4) Only set action='send' if BOTH the lead's business_niche fits AND the source URL's likely content aligns with the offer's industry niche or is a broad local business directory (such as yelp.com, yellowpages.com, bbb.org, google.com, facebook.com, linkedin.com)."
                )
                if not src_url:
                    website_analysis_rules = (
                        "Website Niche Analysis: If source_url is not provided, set website_niche='' and evaluate relevance strictly from Lead Business Niche, Company, and Email."
                    )

                client = AsyncGroq(api_key=GROQ_API_KEY)
                resp = await client.chat.completions.create(
                    model=GROQ_MODEL,
                    temperature=0.1,
                    response_format={"type": "json_object"},
                    messages=[
                        {
                            "role": "system",
                            "content": (
                                "You are a strict B2B CPA campaign relevance filter and Website Niche Analyst protecting domain reputation. "
                                "Compare the lead's inferred business_niche (and company_name/email) against the campaign's offer_niche and offer_name. "
                                "Set action='send' ONLY if the offer genuinely fits the lead's trade/industry or closely adjacent trade, OR if the campaign offer_niche is explicitly broad/general B2B. "
                                "Set action='skip' whenever they do not align (for example: sending a 'Roofing' offer to a 'Plumbing' lead, or sending a home-services offer to an unrelated/unknown inbox). "
                                f"{website_analysis_rules} "
                                "Return strict JSON: "
                                '{"action": "send"|"skip", "relevant": true|false, "relevance_score": 0-100, "website_niche": "inferred website niche or empty string", "reason": "clear 1-sentence reason"}.'
                            ),
                        },
                        {
                            "role": "user",
                            "content": (
                                f"Lead Email: {lead_email}\n"
                                f"Lead Company: {company_name or 'Unknown'}\n"
                                f"Lead Business Niche: {bn or 'Unknown'}\n"
                                f"Source Website URL: {src_url or '(not provided)'}\n"
                                f"Source Website Domain: {src_domain or '(not provided)'}\n"
                                f"Campaign Offer Name: {of_name or 'Partner Offer'}\n"
                                f"Campaign Offer Niche: {on or 'General'}"
                            ),
                        },
                    ],
                )
                parsed = json.loads(resp.choices[0].message.content or "{}")
                action_raw = str(parsed.get("action") or "").strip().lower()
                relevant = bool(parsed.get("relevant")) if "relevant" in parsed else (action_raw == "send")
                action = "send" if (action_raw == "send" or (action_raw != "skip" and relevant)) else "skip"
                relevant = action == "send"
                try:
                    raw_score = parsed.get("relevance_score")
                    score = max(0, min(100, int(raw_score if raw_score is not None else (88 if relevant else 15))))
                except Exception:
                    score = 88 if relevant else 15
                website_niche = str(parsed.get("website_niche") or src_domain or "").strip()
                reason = str(
                    parsed.get("reason")
                    or (
                        f"Matched '{bn}' with '{on or of_name}'"
                        if relevant
                        else f"Skipped: '{bn or src_domain or src_url or 'Unknown'}' does not match '{on or of_name}'"
                    )
                ).strip()
                return {
                    "action": action,
                    "relevant": relevant,
                    "relevance_score": score,
                    "reason": reason,
                    "business_niche": bn,
                    "offer_niche": on,
                    "source_url": src_url,
                    "source_domain": src_domain,
                    "website_niche": website_niche,
                }
            except Exception as exc:
                logger.warning("Groq check_relevance fallback: %s", exc)

        fb = _fallback_check_relevance(bn, on, of_name, source_url=src_url)
        fb["business_niche"] = bn
        fb["offer_niche"] = on
        fb["source_url"] = src_url
        fb["source_domain"] = src_domain
        return fb

    async def _llm_write_icebreaker(
        self,
        *,
        first_name: str,
        company_name: str,
        business_niche: str,
        offer_name: str = "",
        offer_niche: str = "",
        ab_hook: str = "",
    ) -> dict[str, Any]:
        fn = str(first_name or "").strip()
        comp = str(company_name or "").strip()
        niche = str(business_niche or "").strip() or str(offer_niche or "local services").strip()

        if GROQ_API_KEY:
            try:
                client = AsyncGroq(api_key=GROQ_API_KEY)
                resp = await client.chat.completions.create(
                    model=GROQ_MODEL,
                    temperature=0.6,
                    response_format={"type": "json_object"},
                    messages=[
                        {
                            "role": "system",
                            "content": (
                                "You write hyper-personalized, friendly cold-email opening sentences for B2B service businesses. "
                                "Write ONE specific, warm, natural opening line that starts with the person's first name if provided "
                                "(e.g., 'Hi Mike — I saw Mike Schultz Paintings is doing great residential work in the area...') "
                                "and genuinely references their company name and business niche without hype or spam words. "
                                'Return strict JSON: {"icebreaker": "..."}.'
                            ),
                        },
                        {
                            "role": "user",
                            "content": (
                                f"First Name: {fn or '(unknown)'}\n"
                                f"Company Name: {comp or '(their local team)'}\n"
                                f"Business Niche: {niche}\n"
                                f"Offer Context: {offer_name} ({offer_niche})\n"
                                f"A/B Hook: {ab_hook}"
                            ),
                        },
                    ],
                )
                parsed = json.loads(resp.choices[0].message.content or "{}")
                line = str(parsed.get("icebreaker") or "").strip()
                if line:
                    return {
                        "icebreaker": line,
                        "first_name": fn,
                        "company_name": comp,
                        "business_niche": niche,
                    }
            except Exception as exc:
                logger.warning("Groq write_icebreaker fallback: %s", exc)

        greeting = f"Hi {fn} — " if fn else "Hi there — "
        if comp and niche:
            line = f"{greeting}I saw {comp} is doing great {niche.lower()} work in the area and wanted to reach out directly."
        elif comp:
            line = f"{greeting}I came across {comp} locally and wanted to share a quick idea for your team."
        else:
            line = f"{greeting}I noticed your focus on {niche.lower()} projects in the area and wanted to connect."
        return {
            "icebreaker": line,
            "first_name": fn,
            "company_name": comp,
            "business_niche": niche,
        }

    async def execute_tool(
        self, tool_name: str, args: dict[str, Any], goal: dict[str, Any]
    ) -> dict[str, Any]:
        started = time.perf_counter()

        if tool_name == "get_portfolio_snapshot":
            state = await build_agent_state()
            return {
                "goal": state["goal"],
                "suppression_count": state["suppressionCount"],
                "verified_revenue_usd": state["verifiedRevenueUsd"],
                "campaigns": [
                    {
                        "id": c["id"],
                        "offerName": c["offerName"],
                        "niche": c["niche"],
                        "status": c["status"],
                        "sentToday": c["sentToday"],
                        "todayLimit": c["todayLimit"],
                        "bounceRatePct": c["bounceRatePct"],
                        "abWinner": c["abTest"]["winner"],
                        "ctrA": c["abTest"]["ctrA"],
                        "ctrB": c["abTest"]["ctrB"],
                        "verifiedConversions": c["verifiedConversions"],
                        "verifiedRevenueUsd": c["verifiedRevenueUsd"],
                    }
                    for c in state["campaigns"]
                ],
            }

        if tool_name == "update_goal_guardrails":
            patch: dict[str, Any] = {}
            for k in (
                "target_monthly_profit_usd",
                "daily_budget_usd",
                "max_daily_emails",
                "goal_summary",
            ):
                if k in args and args[k] is not None:
                    patch[k] = args[k]
            if patch:
                await pb.update_record("agent_goals", goal["id"], patch)
                goal.update(patch)
            dur = int((time.perf_counter() - started) * 1000)
            await log_decision(
                campaign_id="",
                campaign_name="Portfolio Goal",
                category="budget",
                tool_name=tool_name,
                policy_status="allowed",
                policy_note="Updated goal & budget guardrails in PocketBase",
                what="Updated autonomous profit goal and safety guardrails",
                why="Requested via Agent Command Center",
                result=f"Target ${goal.get('target_monthly_profit_usd')}/mo · ${goal.get('daily_budget_usd')}/day",
                duration_ms=dur,
                raw_payload=patch,
            )
            return {"ok": True, "updated": patch}

        if tool_name == "check_unread_replies":
            count = await poll_all_inboxes_for_replies()
            dur = int((time.perf_counter() - started) * 1000)
            if count == 0:
                await log_decision(
                    campaign_id="",
                    campaign_name="Inbox Monitor",
                    category="reply",
                    tool_name=tool_name,
                    policy_status="allowed",
                    policy_note="IMAP check complete",
                    what="Checked configured IMAP inboxes for unread replies",
                    why="Routine reply triage & sequence-pause protection",
                    result="No new unread replies requiring triage",
                    duration_ms=dur,
                    raw_payload={"processed_count": 0},
                )
            return {"ok": True, "processed_replies": count}

        if tool_name == "allocate_offer_campaign":
            cid = str(args.get("campaign_id") or "")
            camp = await pb.get_record("campaigns", cid)
            if not camp:
                return {"ok": False, "error": f"Campaign {cid} not found"}

            sender = (
                await pb.get_record("senders", str(camp.get("sender_id") or ""))
                if camp.get("sender_id")
                else None
            )
            dom = get_sender_domain(sender) if sender else "default"
            dom_pols = await pb.list_records(
                "domain_policies", filter_expr=f'domain = "{pb_escape(dom)}"', per_page=1
            )
            dom_policy = dom_pols[0] if dom_pols else None

            requested_limit = args.get("new_today_limit")
            current_limit = int(camp.get("today_limit") or 20)
            reason = str(args.get("reason") or "Agent portfolio optimization")

            # Supervised approval gate when scaling limit upward
            if (
                goal.get("execution_mode") == "supervised"
                and requested_limit is not None
                and int(requested_limit) > current_limit
            ):
                clamped, _, pol_note = PolicyEngine.clamp_daily_limit(
                    int(requested_limit), sender, goal, dom_policy
                )
                if clamped > current_limit:
                    existing_pending = await pb.list_records(
                        "agent_approvals", filter_expr='status = "pending"', per_page=1
                    )
                    if not existing_pending:
                        await pb.create_record(
                            "agent_approvals",
                            {
                                "campaign_id": cid,
                                "campaign_name": camp.get("offer_name") or cid,
                                "title": f"Scale {camp.get('offer_name')} to {clamped}/day",
                                "what": f"Increase daily limit from {current_limit} to {clamped}",
                                "why": f"{reason} ({pol_note})",
                                "impact_estimate": f"Est. +{max(1, clamped - current_limit)} safe daily sends",
                                "tool_name": "allocate_offer_campaign",
                                "raw_payload": {
                                    "campaign_id": cid,
                                    "new_today_limit": clamped,
                                },
                                "status": "pending",
                            },
                        )
                        await pb.update_record(
                            "agent_goals", goal["id"], {"run_state": "awaiting_approval"}
                        )
                    return {
                        "ok": True,
                        "status": "awaiting_approval",
                        "proposed_limit": clamped,
                    }

            update_patch: dict[str, Any] = {}
            policy_status: Literal["allowed", "modified_by_policy", "blocked_by_policy"] = "allowed"
            policy_note = "Inside all warm-up & budget guardrails"

            if requested_limit is not None:
                clamped, policy_status, policy_note = PolicyEngine.clamp_daily_limit(
                    int(requested_limit), sender, goal, dom_policy
                )
                update_patch["today_limit"] = clamped
            if args.get("status") in ("running", "warming", "protected"):
                update_patch["status"] = args["status"]
                update_patch["status_reason"] = reason

            if update_patch:
                await pb.update_record("campaigns", cid, update_patch)

            dur = int((time.perf_counter() - started) * 1000)
            await log_decision(
                campaign_id=cid,
                campaign_name=str(camp.get("offer_name") or cid),
                category="budget",
                tool_name=tool_name,
                policy_status=policy_status,
                policy_note=policy_note,
                what=f"Updated {camp.get('offer_name')} allocation ({update_patch})",
                why=reason,
                result=f"New daily limit: {update_patch.get('today_limit', current_limit)}/day",
                duration_ms=dur,
                raw_payload=update_patch,
            )
            return {"ok": True, "updated": update_patch, "policy_note": policy_note}

        if tool_name == "evaluate_and_promote_winners":
            cid = str(args.get("campaign_id") or "")
            winner = "A" if args.get("winner") == "A" else "B"
            reason = str(args.get("reason") or "Higher click-through & engagement")
            camp = await pb.get_record("campaigns", cid)
            if not camp:
                return {"ok": False, "error": f"Campaign {cid} not found"}
            await pb.update_record("campaigns", cid, {"ab_winner": winner})
            dur = int((time.perf_counter() - started) * 1000)
            await log_decision(
                campaign_id=cid,
                campaign_name=str(camp.get("offer_name") or cid),
                category="ab_test",
                tool_name=tool_name,
                policy_status="allowed",
                policy_note="A/B promotion validated",
                what=f"Promoted Variant {winner} on {camp.get('offer_name')}",
                why=reason,
                result=f"100% of upcoming leads routed to Variant {winner}",
                duration_ms=dur,
                raw_payload={"campaign_id": cid, "winner": winner},
            )
            return {"ok": True, "winner": winner}

        if tool_name == "infer_lead_context":
            email_val = str(args.get("email") or "").strip().lower()
            if not email_val or "@" not in email_val:
                return {"ok": False, "error": "Valid email address is required"}
            inferred = await self._llm_infer_lead_context(
                email_val,
                existing_first=str(args.get("first_name") or ""),
                existing_company=str(args.get("company_name") or ""),
                existing_niche=str(args.get("business_niche") or ""),
            )
            dur = int((time.perf_counter() - started) * 1000)
            if not args.get("_quiet"):
                await log_decision(
                    campaign_id=str(args.get("campaign_id") or ""),
                    campaign_name="Context Inference",
                    category="personalization",
                    tool_name=tool_name,
                    policy_status="allowed",
                    policy_note=f"LLM semantic context inference ({inferred.get('confidence', 'medium')})",
                    what=f"Inferred lead context from {email_val}",
                    why=inferred.get("reasoning") or "Parsed email local-part naturally",
                    result=(
                        f"first_name='{inferred['first_name'] or '—'}' · "
                        f"company='{inferred['company_name'] or '—'}' · "
                        f"niche='{inferred['business_niche'] or '—'}'"
                    ),
                    duration_ms=dur,
                    raw_payload=inferred,
                )
            return {"ok": True, **inferred}

        if tool_name == "check_relevance":
            business_niche = str(args.get("business_niche") or "").strip()
            offer_niche = str(args.get("offer_niche") or "").strip()
            offer_name = str(args.get("offer_name") or "").strip()
            company_name = str(args.get("company_name") or "").strip()
            lead_email = str(args.get("lead_email") or "").strip().lower()
            source_url = str(args.get("source_url") or "").strip()
            cid = str(args.get("campaign_id") or "")

            rel = await self._llm_check_relevance(
                business_niche=business_niche,
                offer_niche=offer_niche,
                offer_name=offer_name,
                company_name=company_name,
                lead_email=lead_email,
                source_url=source_url,
            )
            dur = int((time.perf_counter() - started) * 1000)
            is_skip = rel["action"] == "skip"
            await log_decision(
                campaign_id=cid,
                campaign_name=offer_name or offer_niche or "Relevance Filter",
                category="personalization",
                tool_name=tool_name,
                policy_status="blocked_by_policy" if is_skip else "allowed",
                policy_note="AI relevance gate active (niche + source_url validation)" if source_url else "AI relevance gate active (niche alignment check)",
                what=(
                    f"Skipped {lead_email or company_name or 'lead'} — niche/URL mismatch"
                    if is_skip
                    else f"Approved {lead_email or company_name or 'lead'} for {offer_name or offer_niche}"
                ),
                why=rel["reason"],
                result=(
                    f"skip (score {rel['relevance_score']}/100)"
                    if is_skip
                    else f"send (score {rel['relevance_score']}/100)"
                ),
                duration_ms=dur,
                raw_payload=rel,
            )
            return {"ok": True, **rel}

        if tool_name == "write_icebreaker":
            first_name = str(args.get("first_name") or "").strip()
            company_name = str(args.get("company_name") or "").strip()
            business_niche = str(args.get("business_niche") or "").strip()
            offer_name = str(args.get("offer_name") or "").strip()
            offer_niche = str(args.get("offer_niche") or "").strip()
            ab_hook = str(args.get("ab_hook") or "").strip()
            lead_email = str(args.get("lead_email") or "").strip().lower()
            cid = str(args.get("campaign_id") or "")

            ice = await self._llm_write_icebreaker(
                first_name=first_name,
                company_name=company_name,
                business_niche=business_niche,
                offer_name=offer_name,
                offer_niche=offer_niche,
                ab_hook=ab_hook,
            )
            dur = int((time.perf_counter() - started) * 1000)
            if not args.get("_quiet"):
                await log_decision(
                    campaign_id=cid,
                    campaign_name=offer_name or "Icebreaker Generator",
                    category="personalization",
                    tool_name=tool_name,
                    policy_status="allowed",
                    policy_note="Hyper-personalized opener crafted",
                    what=f"Wrote custom icebreaker for {company_name or lead_email or 'lead'}",
                    why=f"Tailored to inferred niche '{business_niche or offer_niche}'",
                    result=ice["icebreaker"][:140],
                    duration_ms=dur,
                    raw_payload={"lead_email": lead_email, **ice},
                )
            return {"ok": True, **ice}

        if tool_name == "run_personalization_pipeline":
            email_val = str(args.get("email") or "").strip().lower()
            offer_niche = str(args.get("offer_niche") or "").strip()
            source_url = str(args.get("source_url") or "").strip()
            offer_name = str(args.get("offer_name") or "").strip()
            ab_hook = str(args.get("ab_hook") or "").strip()
            cid = str(args.get("campaign_id") or "").strip()

            if not email_val or "@" not in email_val:
                return {"ok": False, "error": "Valid email address is required"}
            if not offer_niche:
                return {"ok": False, "error": "offer_niche is required"}

            suppressed = await PolicyEngine.is_globally_suppressed(email_val)

            # Step 1: Infer Lead Context via LLM
            inferred = await self._llm_infer_lead_context(email_val)
            first_name = str(inferred.get("first_name") or "").strip()
            company_name = str(inferred.get("company_name") or "").strip()
            business_niche = str(inferred.get("business_niche") or "").strip()

            # Step 2: Check Relevance against offer_niche (and source_url if provided)
            rel = await self._llm_check_relevance(
                business_niche=business_niche,
                offer_niche=offer_niche,
                offer_name=offer_name,
                company_name=company_name,
                lead_email=email_val,
                source_url=source_url,
            )

            # Step 3: If relevant (and not globally suppressed), generate Icebreaker
            is_relevant = bool(rel.get("relevant")) and rel.get("action") != "skip"
            icebreaker_text = ""
            if is_relevant and not suppressed:
                ice = await self._llm_write_icebreaker(
                    first_name=first_name,
                    company_name=company_name,
                    business_niche=business_niche or offer_niche,
                    offer_name=offer_name,
                    offer_niche=offer_niche,
                    ab_hook=ab_hook,
                )
                icebreaker_text = str(ice.get("icebreaker") or "").strip()

            dur = int((time.perf_counter() - started) * 1000)
            summary = {
                "ok": True,
                "email": email_val,
                "source_url": source_url or None,
                "offer_niche": offer_niche,
                "globally_suppressed": bool(suppressed),
                "inference": {
                    "first_name": first_name,
                    "company_name": company_name,
                    "business_niche": business_niche,
                    "confidence": inferred.get("confidence", "medium"),
                    "reasoning": inferred.get("reasoning", ""),
                },
                "relevance": {
                    "action": rel.get("action", "skip"),
                    "relevant": is_relevant,
                    "relevance_score": int(rel.get("relevance_score") or 0),
                    "reason": rel.get("reason", ""),
                    "source_url": source_url or "",
                },
                "icebreaker": icebreaker_text or None,
                "status": (
                    "blocked_by_suppression"
                    if suppressed
                    else ("ready" if is_relevant else "skipped_low_relevance")
                ),
            }

            await log_decision(
                campaign_id=cid,
                campaign_name=offer_name or offer_niche or "Personalization Pipeline",
                category="personalization",
                tool_name=tool_name,
                policy_status=(
                    "blocked_by_policy" if (suppressed or not is_relevant) else "allowed"
                ),
                policy_note="3-step AI pipeline: infer_lead_context -> check_relevance -> write_icebreaker",
                what=f"Ran personalization pipeline for {email_val} ({offer_niche})",
                why=rel.get("reason") or "Evaluated lead context and offer fit",
                result=(
                    f"Blocked by Global Suppression ({suppressed.get('reason', 'suppressed')})"
                    if suppressed
                    else (
                        f"Score {summary['relevance']['relevance_score']}/100 · {icebreaker_text[:110]}"
                        if is_relevant
                        else f"Skipped (score {summary['relevance']['relevance_score']}/100)"
                    )
                ),
                duration_ms=dur,
                raw_payload=summary,
            )
            return summary

        if tool_name == "generate_and_dispatch_wave":
            await pb.ensure_schema_extensions()
            cid = str(args.get("campaign_id") or "")
            max_leads = min(20, max(1, int(args.get("max_leads") or 5)))
            camp = await pb.get_record("campaigns", cid)
            if not camp:
                return {"ok": False, "error": f"Campaign {cid} not found"}

            max_sequence_steps = _clamp_sequence_steps(
                args.get("max_sequence_steps")
                or camp.get("max_sequence_steps")
                or DEFAULT_SEQUENCE_STEPS
            )

            all_senders = await pb.list_records("senders", per_page=100)
            senders_by_id = {
                str(s.get("id")): s for s in all_senders if s.get("id")
            }
            pol_rows = await pb.list_records("domain_policies", per_page=100)
            dom_policies = {
                str(p.get("domain") or "").strip().lower(): p for p in pol_rows
            }

            pool_id = str(
                args.get("rotation_pool_id") or camp.get("rotation_pool_id") or ""
            ).strip()
            active_pool: Optional[dict[str, Any]] = None
            if pool_id:
                active_pool = await pb.get_record("rotation_pools", pool_id)
            if active_pool is None:
                pools = await pb.list_records("rotation_pools", per_page=50)
                active_pool = next(
                    (p for p in pools if p.get("active") is not False), None
                )

            pool_members: list[dict[str, Any]] = []
            pool_strategy = "round_robin"
            pool_last_idx = -1
            if active_pool:
                pool_strategy = str(active_pool.get("strategy") or "round_robin")
                if pool_strategy not in ("round_robin", "domain_balanced", "least_used"):
                    pool_strategy = "round_robin"
                pool_last_idx = int(active_pool.get("last_sender_index") or -1)
                raw_ids = active_pool.get("sender_ids")
                if isinstance(raw_ids, list):
                    for sid in raw_ids:
                        s_obj = senders_by_id.get(str(sid))
                        if s_obj and s_obj.get("host"):
                            pool_members.append(s_obj)

            if not pool_members and camp.get("sender_id"):
                camp_sender = senders_by_id.get(str(camp.get("sender_id"))) or await pb.get_record(
                    "senders", str(camp.get("sender_id") or "")
                )
                if camp_sender:
                    pool_members.append(camp_sender)

            if not pool_members:
                pool_members = [
                    s
                    for s in all_senders
                    if str(s.get("status") or "active").lower() != "paused"
                    and str(s.get("host") or "").strip()
                ]

            leads = await pb.list_all_records("leads", sort="-created")
            offer_id = str(camp.get("offer_id") or cid)
            offer = await pb.get_record("offers", offer_id) if camp.get("offer_id") else None
            dest_url = str((offer or {}).get("tracking_url") or "")
            offer_name = str(camp.get("offer_name") or (offer or {}).get("name") or "Partner Offer")
            offer_niche = str(camp.get("niche") or (offer or {}).get("niche") or "General")
            ab_hook = str(
                camp.get("ab_variant_b")
                if camp.get("ab_winner") == "B"
                else camp.get("ab_variant_a") or ""
            )

            sent_count = 0
            blocked_count = 0
            skipped_low_relevance = 0
            blocked_reasons: list[str] = []
            prev_domain = ""
            domain_last_step: dict[str, int] = {}
            rotations_used: list[str] = []

            for lead in leads:
                if sent_count >= max_leads:
                    break

                chosen_sender, next_pool_idx, chosen_dom = _select_next_pool_sender(
                    pool_members,
                    pool_strategy,
                    pool_last_idx,
                    prev_domain,
                    domain_last_step,
                    sent_count + 1,
                    dom_policies,
                    goal,
                )
                dom_policy = dom_policies.get(chosen_dom) if chosen_sender else None

                # Deterministic Guardrails FIRST (Global Suppression, cadence, cooldown, bounce, warm-up caps)
                allowed, why_msg = await PolicyEngine.check_lead_eligibility(
                    lead, offer_id, camp, chosen_sender, goal, dom_policy
                )
                if not allowed:
                    blocked_count += 1
                    blocked_reasons.append(why_msg)
                    continue

                if not chosen_sender or not chosen_sender.get("host"):
                    blocked_count += 1
                    blocked_reasons.append("No eligible SMTP sender with remaining warm-up capacity")
                    continue

                lead_email_clean = str(lead.get("email") or "").strip().lower()
                lead_source_url = str(
                    lead.get("source_url")
                    or lead.get("website")
                    or lead.get("scraped_from")
                    or lead.get("url")
                    or lead.get("domain")
                    or ""
                ).strip()

                # Determine follow-up touch step for this offer
                lead_last_offer = str(lead.get("last_offer_id") or "")
                lead_seq_step = max(
                    int(lead.get("sequence_step") or 0),
                    1 if (lead_last_offer == offer_id and lead.get("last_emailed_at")) else 0,
                )
                touch_step = (
                    min(max_sequence_steps, lead_seq_step + 1)
                    if lead_last_offer == offer_id
                    else 1
                )

                # Pipeline Step 1: Infer Context & Buyer Stage
                ctx = await self.execute_tool(
                    "infer_lead_context",
                    {
                        "email": lead_email_clean,
                        "first_name": str(lead.get("first_name") or ""),
                        "company_name": str(lead.get("company") or ""),
                        "business_niche": str(lead.get("niche") or ""),
                        "campaign_id": cid,
                        "_quiet": True,
                    },
                    goal,
                )
                inferred_first = str(ctx.get("first_name") or "")
                inferred_company = str(ctx.get("company_name") or "")
                inferred_niche = str(ctx.get("business_niche") or "")
                buyer_stage, _ = _infer_buyer_stage(
                    {
                        **lead,
                        "company": inferred_company or lead.get("company"),
                        "niche": inferred_niche or lead.get("niche"),
                    },
                    offer_niche=offer_niche,
                    offer_name=offer_name,
                )

                inferred_patch: dict[str, Any] = {}
                if inferred_first and not str(lead.get("first_name") or "").strip():
                    inferred_patch["first_name"] = inferred_first
                if inferred_company and not str(lead.get("company") or "").strip():
                    inferred_patch["company"] = inferred_company
                if inferred_niche and not str(lead.get("niche") or "").strip():
                    inferred_patch["niche"] = inferred_niche
                if buyer_stage and not str(lead.get("buyer_stage") or "").strip():
                    inferred_patch["buyer_stage"] = buyer_stage

                # Pipeline Step 2: Check Relevance (including Source Website URL validation)
                rel = await self.execute_tool(
                    "check_relevance",
                    {
                        "business_niche": inferred_niche,
                        "offer_niche": offer_niche,
                        "offer_name": offer_name,
                        "company_name": inferred_company,
                        "lead_email": lead_email_clean,
                        "source_url": lead_source_url,
                        "campaign_id": cid,
                    },
                    goal,
                )
                if rel.get("action") == "skip" or not rel.get("relevant"):
                    blocked_count += 1
                    skipped_low_relevance += 1
                    blocked_reasons.append(
                        f"{lead_email_clean}: skip ({rel.get('reason', 'niche mismatch')})"
                    )
                    if lead.get("id"):
                        await pb.update_record(
                            "leads",
                            lead["id"],
                            {**inferred_patch, "sequence_status": "skipped", "sequence_paused": True},
                        )
                    continue

                # Pipeline Step 3: Write Icebreaker
                ice = await self.execute_tool(
                    "write_icebreaker",
                    {
                        "first_name": inferred_first,
                        "company_name": inferred_company,
                        "business_niche": inferred_niche or offer_niche,
                        "offer_name": offer_name,
                        "offer_niche": offer_niche,
                        "ab_hook": ab_hook,
                        "lead_email": lead_email_clean,
                        "campaign_id": cid,
                        "_quiet": True,
                    },
                    goal,
                )
                icebreaker_line = str(ice.get("icebreaker") or "")

                click_id = uuid.uuid4().hex[:14]
                tracked_link = (
                    f"{PUBLIC_API_BASE}/api/click/{click_id}" if dest_url else ""
                )
                pixel_url = f"{PUBLIC_API_BASE}/api/open/{click_id}"
                subject, body_text = await self._generate_personalized_email(
                    first_name=inferred_first,
                    company_name=inferred_company,
                    business_niche=inferred_niche or offer_niche,
                    icebreaker=icebreaker_line,
                    offer_name=offer_name,
                    offer_niche=offer_niche,
                    ab_hook=ab_hook,
                    tracked_link=tracked_link,
                    sequence_step=touch_step,
                    max_sequence_steps=max_sequence_steps,
                    buyer_stage=buyer_stage,
                )

                escaped_lines = "<br/>".join(
                    html_stdlib.escape(line) for line in body_text.splitlines()
                )
                html_body = (
                    "<html><body>"
                    f"<div style=\"font-family:sans-serif;font-size:14px;line-height:1.5;\">{escaped_lines}</div>"
                    f"<img src=\"{html_stdlib.escape(pixel_url)}\" width=\"1\" height=\"1\" alt=\"\" style=\"display:none;\" />"
                    "</body></html>"
                )

                ok, send_msg = await send_smtp_email(
                    chosen_sender,
                    str(lead["email"]),
                    subject,
                    body_text,
                    html_body=html_body,
                )
                if ok:
                    sent_count += 1
                    pool_last_idx = next_pool_idx
                    prev_domain = chosen_dom
                    rotations_used.append(
                        str(chosen_sender.get("from_email") or chosen_sender.get("label") or chosen_dom)
                    )

                    now_ts = iso_now()
                    await pb.create_record(
                        "click_events",
                        {
                            "click_id": click_id,
                            "campaign_id": cid,
                            "offer_id": offer_id,
                            "lead_email": lead_email_clean,
                            "destination_url": dest_url,
                            "variant": camp.get("ab_winner") or "A",
                            "sent_at": now_ts,
                            "opened_at": "",
                            "clicked_at": "",
                            "open_count": 0,
                            "click_count": 0,
                        },
                    )

                    next_followup = (
                        (utc_now() + timedelta(days=_followup_delay_days(touch_step))).isoformat()
                        if touch_step < max_sequence_steps
                        else ""
                    )
                    next_seq_status = (
                        "completed" if touch_step >= max_sequence_steps else f"step_{touch_step}"
                    )
                    await pb.update_record(
                        "leads",
                        lead["id"],
                        {
                            **inferred_patch,
                            "buyer_stage": buyer_stage,
                            "sequence_step": touch_step,
                            "max_sequence_steps": max_sequence_steps,
                            "next_followup_at": next_followup,
                            "last_emailed_at": now_ts,
                            "last_offer_id": offer_id,
                            "click_id": click_id,
                            "sequence_status": next_seq_status,
                            "sequence_paused": False,
                        },
                    )
                    next_sent = int(camp.get("sent_today") or 0) + 1
                    camp["sent_today"] = next_sent
                    await pb.update_record("campaigns", cid, {"sent_today": next_sent})
                    chosen_sender["sent_today"] = int(chosen_sender.get("sent_today") or 0) + 1
                    await pb.update_record(
                        "senders", chosen_sender["id"], {"sent_today": chosen_sender["sent_today"]}
                    )
                else:
                    blocked_count += 1
                    blocked_reasons.append(f"SMTP error: {send_msg}")

            if active_pool and sent_count > 0:
                await pb.update_record(
                    "rotation_pools",
                    active_pool["id"],
                    {
                        "last_sender_index": pool_last_idx,
                        "total_sent": int(active_pool.get("total_sent") or 0) + sent_count,
                    },
                )

            dur = int((time.perf_counter() - started) * 1000)
            policy_blocked = max(0, blocked_count - skipped_low_relevance)
            unique_inboxes = len(set(rotations_used))
            await log_decision(
                campaign_id=cid,
                campaign_name=offer_name,
                category="personalization",
                tool_name=tool_name,
                policy_status="allowed" if sent_count > 0 else "blocked_by_policy",
                policy_note=(
                    f"Pipeline + Multi-Touch ({max_sequence_steps} steps) + Pool Rotation ({pool_strategy}, {unique_inboxes} inboxes)"
                ),
                what=f"Dispatched AI-personalized wave for {offer_name}",
                why="Executed Infer Context -> Check Relevance -> Buyer-Stage Sequence Copy across rotated SMTP senders",
                result=f"{sent_count} sent across {max(1, unique_inboxes)} inbox(es) · {skipped_low_relevance} skipped by relevance gate · {policy_blocked} policy-blocked",
                duration_ms=dur,
                raw_payload={
                    "sent": sent_count,
                    "blocked": blocked_count,
                    "skipped_low_relevance": skipped_low_relevance,
                    "unique_inboxes": unique_inboxes,
                    "pool_strategy": pool_strategy,
                    "reasons": blocked_reasons[:8],
                },
            )
            return {
                "ok": True,
                "sent": sent_count,
                "blocked": blocked_count,
                "skipped_low_relevance": skipped_low_relevance,
                "unique_inboxes": unique_inboxes,
                "reasons": blocked_reasons[:8],
            }

        return {"ok": False, "error": f"Unknown tool {tool_name}"}

    async def _generate_personalized_email(
        self,
        *,
        first_name: str,
        company_name: str,
        business_niche: str,
        icebreaker: str,
        offer_name: str,
        offer_niche: str,
        ab_hook: str,
        tracked_link: str,
        sequence_step: int = 1,
        max_sequence_steps: int = DEFAULT_SEQUENCE_STEPS,
        buyer_stage: str = "Awareness",
    ) -> tuple[str, str]:
        fn = first_name or "there"
        comp = company_name or "your team"
        niche_label = business_niche or offer_niche or "local services"
        cta_line = f"Learn more here: {tracked_link}" if tracked_link else ""
        step = max(1, min(10, int(sequence_step or 1)))
        total_steps = _clamp_sequence_steps(max_sequence_steps)
        stage = buyer_stage if buyer_stage in ("Awareness", "Comparison", "Decision") else "Awareness"

        if step == 1:
            step_guidance = (
                f"Touch 1 of {total_steps} (First Outreach · Buyer Stage: {stage}). "
                "Begin with the exact provided hyper-personalized icebreaker sentence, then align the CTA with the buyer stage "
                "(Awareness = low-friction benchmark/insight, Comparison = side-by-side ROI fit, Decision = direct fast-start offer)."
            )
        elif step <= 4:
            step_guidance = (
                f"Touch {step} of {total_steps} (Value-Add Follow-Up · Buyer Stage: {stage}). "
                "Write a short, friendly follow-up referencing your earlier note and sharing one concrete efficiency/ROI insight for their niche."
            )
        elif step < total_steps:
            step_guidance = (
                f"Touch {step} of {total_steps} (Social Proof & Objection Check · Buyer Stage: {stage}). "
                "Keep it brief (under 75 words), address time/risk concerns naturally, and offer an easy 1-click look."
            )
        else:
            step_guidance = (
                f"Touch {step} of {total_steps} (Respectful Breakup / Final Check-In). "
                "Politely close the loop with zero pressure and invite them to reply 'no' if timing is not right."
            )

        if GROQ_API_KEY:
            try:
                client = AsyncGroq(api_key=GROQ_API_KEY)
                resp = await client.chat.completions.create(
                    model=GROQ_MODEL,
                    temperature=0.5,
                    response_format={"type": "json_object"},
                    messages=[
                        {
                            "role": "system",
                            "content": (
                                "You write concise, natural B2B/CPA cold emails under 90 words with zero spam words. "
                                f"{step_guidance} "
                                'Return JSON: {"subject": "...", "body": "..."}. Include the exact tracking URL if provided.'
                            ),
                        },
                        {
                            "role": "user",
                            "content": (
                                f"Lead first name: {fn}\nCompany: {comp}\nNiche: {niche_label}\n"
                                f"Buyer Stage: {stage}\nSequence Step: {step}/{total_steps}\n"
                                f"Opening Icebreaker (use verbatim on Touch 1): {icebreaker}\n"
                                f"Offer: {offer_name} ({offer_niche})\nAngle/Hook: {ab_hook}\nTracking Link: {tracked_link}"
                            ),
                        },
                    ],
                )
                parsed = json.loads(resp.choices[0].message.content or "{}")
                subj = str(parsed.get("subject") or f"Quick idea for {comp}").strip()
                body = str(parsed.get("body") or "").strip()
                if body:
                    return subj, body
            except Exception as exc:
                logger.warning("Groq copy generation fallback: %s", exc)

        if step == 1:
            subj = (
                f"{comp} + {offer_name} benchmark"
                if stage == "Comparison"
                else (f"Quick slot for {comp}" if stage == "Decision" else f"Quick question for {comp}")
            )
            stage_line = (
                f"Teams comparing {niche_label.lower()} options use {offer_name} to lift qualified conversions cleanly."
                if stage == "Comparison"
                else (
                    f"If {comp} is actively evaluating {offer_name} this week, you can lock in partner terms with zero upfront risk."
                    if stage == "Decision"
                    else f"We put together a brief {niche_label.lower()} breakdown around {offer_name} with zero upfront risk."
                )
            )
            body = (
                f"{icebreaker}\n\n"
                f"{stage_line}\n\n"
                f"{cta_line}\n\n"
                "Worth a quick look this week? Reply 'no' anytime and I will remove you immediately."
            )
            return subj, body

        if step <= 4:
            subj = f"Re: Quick idea for {comp}"
            body = (
                f"Hi {fn} — bumping my earlier note for {comp}.\n\n"
                f"Several {niche_label.lower()} teams found {offer_name} helped capture demand they were previously leaving on the table.\n\n"
                f"{cta_line}\n\n"
                "Happy to keep it brief — reply 'no' anytime if this isn't on your radar."
            )
            return subj, body

        if step < total_steps:
            subj = f"{comp} — quick follow-up (#{step})"
            body = (
                f"Hi {fn} — just checking back once more for {comp}.\n\n"
                f"We kept onboarding friction-free for {niche_label.lower()} partners testing {offer_name} ({stage.lower()} stage).\n\n"
                f"{cta_line}\n\n"
                "Let me know if timing works, or reply 'no' and I will close your thread."
            )
            return subj, body

        subj = f"Closing the loop for {comp}"
        body = (
            f"Hi {fn} — this is my final note so I don't crowd your inbox.\n\n"
            f"If {offer_name} becomes a priority for {comp} later this quarter, the link stays open below.\n\n"
            f"{cta_line}\n\n"
            "Wishing your team a strong month ahead."
        )
        return subj, body

    async def run_loop(self, user_prompt: Optional[str] = None) -> str:
        goal = await ensure_goal_record()
        if goal.get("run_state") == "paused" and not user_prompt:
            return "Agent is paused by user."

        # Step 1: Deterministic Policy Bounce Kill-Switches BEFORE LLM runs
        campaigns = await pb.list_records("campaigns", per_page=100)
        pol_list = await pb.list_records("domain_policies", per_page=50)
        dom_policies = {str(p.get("domain") or "").lower(): p for p in pol_list}
        await PolicyEngine.enforce_bounce_kill_switches(campaigns, dom_policies)

        if not GROQ_API_KEY:
            reply_count = await poll_all_inboxes_for_replies()
            msg = (
                f"Deterministic policy cycle finished ({reply_count} replies checked). "
                "Add GROQ_API_KEY to .env to enable LLM tool-calling reasoning."
            )
            await append_chat_message("agent", msg)
            return msg

        client = AsyncGroq(api_key=GROQ_API_KEY)
        system_prompt = (
            "You are a senior autonomous CPA email-marketing strategist managing parallel offers. "
            "Goal -> Plan -> Act -> Observe -> Optimize. "
            "Always inspect the live portfolio first with get_portfolio_snapshot before recommending or making changes. "
            "For Personalization at Scale, before sending any email, ALWAYS enforce the 3-step sequence in order: "
            "1) infer_lead_context (read the email string like a human to infer first_name, company_name, business_niche), "
            "2) check_relevance (pass business_niche, offer_niche, and optional source_url for Website Niche Analysis comparing the source URL's likely content with the campaign's offer niche, skipping mismatches like Roofing vs Plumbing or Fitness vs tennis-pro-shop.com), "
            "3) write_icebreaker (craft a hyper-personalized first sentence referencing the inferred company and niche). "
            "When asked to run or test personalization on an email and offer niche (with or without a source_url), call run_personalization_pipeline directly. "
            "Calling generate_and_dispatch_wave executes this 3-step pipeline automatically under PolicyEngine guardrails "
            "(Global Suppression, 14-day cross-offer cooldown, warm-up caps, and <3% bounce limits). "
            "Promote clear A/B winners, check unread replies, and respond in 2-4 crisp, reassuring sentences explaining what you checked and did."
        )
        task_text = (
            user_prompt
            or "Run your scheduled autonomous optimization cycle across all active offers."
        )

        conversation: list[dict[str, Any]] = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": task_text},
        ]

        final_reply = "Optimization cycle completed."
        for _ in range(6):
            resp = await client.chat.completions.create(
                model=GROQ_MODEL,
                messages=conversation,
                tools=AGENT_TOOLS,
                tool_choice="auto",
                temperature=0.2,
            )
            choice = resp.choices[0].message
            tool_calls = choice.tool_calls or []
            if not tool_calls:
                final_reply = (choice.content or final_reply).strip()
                break

            conversation.append(
                {
                    "role": "assistant",
                    "content": choice.content or "",
                    "tool_calls": [
                        {
                            "id": tc.id,
                            "type": "function",
                            "function": {
                                "name": tc.function.name,
                                "arguments": tc.function.arguments,
                            },
                        }
                        for tc in tool_calls
                    ],
                }
            )
            for tc in tool_calls:
                try:
                    parsed_args = json.loads(tc.function.arguments or "{}")
                except Exception:
                    parsed_args = {}
                tool_result = await self.execute_tool(tc.function.name, parsed_args, goal)
                conversation.append(
                    {
                        "role": "tool",
                        "tool_call_id": tc.id,
                        "name": tc.function.name,
                        "content": json.dumps(tool_result),
                    }
                )
        else:
            final_reply = "Completed multi-step portfolio optimization and logged all policy-checked actions."

        await pb.update_record("agent_goals", goal["id"], {"last_cycle_at": iso_now()})
        await append_chat_message("agent", final_reply)
        return final_reply


agent = GroqAutonomousAgent()
scheduler = AsyncIOScheduler()


async def scheduled_autopilot_tick() -> None:
    try:
        goal = await ensure_goal_record()
        if goal.get("execution_mode") == "autopilot" and goal.get("run_state") == "working":
            logger.info("Running scheduled Autopilot optimization cycle...")
            await agent.run_loop()
    except Exception as exc:
        logger.error("Scheduled autopilot tick failed: %s", exc)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    scheduler.add_job(
        scheduled_autopilot_tick,
        "interval",
        minutes=AUTOPILOT_INTERVAL_MINUTES,
        id="autopilot_tick",
        replace_existing=True,
    )
    scheduler.start()
    try:
        await pb.ensure_leads_source_url_field()
    except Exception as exc:
        logger.warning("Startup leads schema check deferred: %s", exc)
    logger.info("Income Engine API started (PocketBase=%s)", POCKETBASE_URL)
    try:
        yield
    finally:
        scheduler.shutdown(wait=False)
        await pb.close()


app = FastAPI(title="Income Engine Autonomous CPA API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Request Schemas
# ---------------------------------------------------------------------------
class GoalPatchBody(BaseModel):
    goalSummary: Optional[str] = None
    targetMonthlyProfitUsd: Optional[int] = None
    dailyBudgetUsd: Optional[float] = None
    maxDailyEmails: Optional[int] = None
    executionMode: Optional[Literal["supervised", "autopilot"]] = None
    runState: Optional[Literal["working", "awaiting_approval", "paused"]] = None


class CommandBody(BaseModel):
    prompt: str = Field(..., min_length=1)


class ApprovalResolveBody(BaseModel):
    approved: bool


class AbPromoteBody(BaseModel):
    variant: Literal["A", "B"]


class ReplyIngestBody(BaseModel):
    lead_email: str
    subject: str = ""
    body_snippet: str
    lead_name: str = ""
    company: str = ""
    campaign_id: str = ""


class SuppressionBody(BaseModel):
    email: str
    reason: str = "manual"
    source_campaign_id: str = ""


# ---------------------------------------------------------------------------
# Health & Autonomous Agent Endpoints
# ---------------------------------------------------------------------------
@app.get("/api/health")
async def get_health() -> dict[str, Any]:
    pb_ok = await pb.health()
    return {
        "status": "ok",
        "pocketbase": "connected" if pb_ok else "unreachable",
        "groq_configured": bool(GROQ_API_KEY),
        "autopilot_running": scheduler.running,
    }


@app.get("/api/agent/state")
async def get_agent_state_route() -> dict[str, Any]:
    return await build_agent_state()


@app.put("/api/agent/goal")
async def update_agent_goal_route(body: GoalPatchBody) -> dict[str, Any]:
    goal = await ensure_goal_record()
    patch: dict[str, Any] = {}
    if body.goalSummary is not None:
        patch["goal_summary"] = body.goalSummary
    if body.targetMonthlyProfitUsd is not None:
        patch["target_monthly_profit_usd"] = body.targetMonthlyProfitUsd
    if body.dailyBudgetUsd is not None:
        patch["daily_budget_usd"] = body.dailyBudgetUsd
    if body.maxDailyEmails is not None:
        patch["max_daily_emails"] = body.maxDailyEmails
    if body.executionMode is not None:
        patch["execution_mode"] = body.executionMode
    if body.runState is not None:
        patch["run_state"] = body.runState

    updated = await pb.update_record("agent_goals", goal["id"], patch) if patch else goal
    approvals = await pb.list_records(
        "agent_approvals", filter_expr='status = "pending"', per_page=1
    )
    return serialize_goal(updated or goal, has_pending=bool(approvals))


@app.post("/api/agent/command")
async def post_agent_command(body: CommandBody) -> dict[str, Any]:
    await append_chat_message("user", body.prompt.strip())
    reply_text = await agent.run_loop(user_prompt=body.prompt.strip())
    return {"replyText": reply_text, "state": await build_agent_state()}


@app.post("/api/agent/cycle")
async def post_agent_cycle() -> dict[str, Any]:
    reply_text = await agent.run_loop()
    return {"replyText": reply_text, "state": await build_agent_state()}


@app.post("/api/agent/approvals/{approval_id}")
async def resolve_approval_route(
    approval_id: str, body: ApprovalResolveBody
) -> dict[str, Any]:
    approval = await pb.get_record("agent_approvals", approval_id)
    if not approval:
        raise HTTPException(status_code=404, detail="Approval request not found")

    goal = await ensure_goal_record()
    await pb.update_record("agent_goals", goal["id"], {"run_state": "working"})

    if body.approved:
        await pb.update_record("agent_approvals", approval_id, {"status": "approved"})
        raw_payload = (
            approval.get("raw_payload")
            if isinstance(approval.get("raw_payload"), dict)
            else {}
        )
        cid = str(approval.get("campaign_id") or raw_payload.get("campaign_id") or "")
        new_lim = raw_payload.get("new_today_limit")
        if cid and new_lim is not None:
            await pb.update_record(
                "campaigns",
                cid,
                {"today_limit": int(new_lim), "status_reason": "Approved by user in Supervised Mode"},
            )
        await log_decision(
            campaign_id=cid,
            campaign_name=str(approval.get("campaign_name") or "Campaign"),
            category="budget",
            tool_name=str(approval.get("tool_name") or "allocate_offer_campaign"),
            policy_status="allowed",
            policy_note="Approved by user in Supervised Mode",
            what=f"Executed: {approval.get('title')}",
            why=str(approval.get("why") or ""),
            result=str(approval.get("impact_estimate") or "Applied"),
            duration_ms=45,
            raw_payload=raw_payload,
        )
        reply_text = f"Approved! {approval.get('campaign_name')} updated as requested."
    else:
        await pb.update_record("agent_approvals", approval_id, {"status": "skipped"})
        await log_decision(
            campaign_id=str(approval.get("campaign_id") or ""),
            campaign_name=str(approval.get("campaign_name") or "Campaign"),
            category="budget",
            tool_name=str(approval.get("tool_name") or "allocate_offer_campaign"),
            policy_status="blocked_by_policy",
            policy_note="Skipped by user in Supervised Mode",
            what=f"Skipped: {approval.get('title')}",
            why="User opted not to execute this scaling change.",
            result="Limits unchanged",
            duration_ms=20,
            raw_payload={"skipped": True},
        )
        reply_text = "Skipped — current campaign limits remain unchanged."

    await append_chat_message("agent", reply_text)
    return {"replyText": reply_text, "state": await build_agent_state()}


# ---------------------------------------------------------------------------
# Multi-Offer Campaign Endpoints
# ---------------------------------------------------------------------------
@app.get("/api/campaigns")
async def list_campaigns_route() -> list[dict[str, Any]]:
    state = await build_agent_state()
    return state["campaigns"]


@app.post("/api/campaigns")
async def create_campaign_route(request: Request) -> dict[str, Any]:
    body = await request.json()
    rec = await pb.create_record("campaigns", body)
    if not rec:
        raise HTTPException(status_code=400, detail="Could not create campaign in PocketBase")
    return rec


@app.post("/api/campaigns/{campaign_id}/toggle")
async def toggle_campaign_route(campaign_id: str) -> dict[str, Any]:
    camp = await pb.get_record("campaigns", campaign_id)
    if not camp:
        raise HTTPException(status_code=404, detail="Campaign not found")
    next_status = "running" if camp.get("status") == "protected" else "protected"
    next_reason = (
        "Resumed manually — monitoring bounce rate under 3.0%"
        if next_status == "running"
        else "Paused manually from Multi-Offer Dashboard"
    )
    await pb.update_record(
        "campaigns",
        campaign_id,
        {"status": next_status, "status_reason": next_reason},
    )
    await log_decision(
        campaign_id=campaign_id,
        campaign_name=str(camp.get("offer_name") or campaign_id),
        category="guardrail",
        tool_name="allocate_offer_campaign",
        policy_status="allowed",
        policy_note="Manual campaign toggle applied",
        what=f"{'Resumed' if next_status == 'running' else 'Paused'} {camp.get('offer_name')}",
        why=next_reason,
        result="Campaign state saved in PocketBase",
        duration_ms=30,
        raw_payload={"campaign_id": campaign_id, "status": next_status},
    )
    return await build_agent_state()


@app.post("/api/campaigns/{campaign_id}/ab/promote")
async def promote_ab_winner_route(
    campaign_id: str, body: AbPromoteBody
) -> dict[str, Any]:
    camp = await pb.get_record("campaigns", campaign_id)
    if not camp:
        raise HTTPException(status_code=404, detail="Campaign not found")
    await pb.update_record("campaigns", campaign_id, {"ab_winner": body.variant})
    await log_decision(
        campaign_id=campaign_id,
        campaign_name=str(camp.get("offer_name") or campaign_id),
        category="ab_test",
        tool_name="evaluate_and_promote_winners",
        policy_status="allowed",
        policy_note="Winner promotion saved to PocketBase",
        what=f"Promoted Variant {body.variant} on {camp.get('offer_name')}",
        why="Selected as winning variant for upcoming leads.",
        result=f"100% traffic routed to Variant {body.variant}",
        duration_ms=30,
        raw_payload={"campaign_id": campaign_id, "winner": body.variant},
    )
    return await build_agent_state()


# ---------------------------------------------------------------------------
# S2S Postback & Click Tracking Endpoints
# ---------------------------------------------------------------------------
@app.get("/api/open/{click_id}")
async def track_open_pixel(click_id: str):
    events = await pb.list_records(
        "click_events",
        filter_expr=f'click_id = "{pb_escape(click_id)}"',
        per_page=1,
    )
    if events:
        ev = events[0]
        now_ts = iso_now()
        patch = {
            "opened_at": ev.get("opened_at") or now_ts,
            "open_count": int(ev.get("open_count") or 0) + 1,
        }
        await pb.update_record("click_events", ev["id"], patch)
    return Response(
        content=_TRANSPARENT_GIF_BYTES,
        media_type="image/gif",
        headers={"Cache-Control": "no-store, max-age=0"},
    )


@app.get("/api/click/{click_id}")
async def track_click_redirect(click_id: str):
    events = await pb.list_records(
        "click_events",
        filter_expr=f'click_id = "{pb_escape(click_id)}"',
        per_page=1,
    )
    if not events:
        raise HTTPException(status_code=404, detail="Tracking link expired or invalid")
    ev = events[0]
    now_ts = iso_now()
    await pb.update_record(
        "click_events",
        ev["id"],
        {
            "opened_at": ev.get("opened_at") or now_ts,
            "clicked_at": ev.get("clicked_at") or now_ts,
            "click_count": int(ev.get("click_count") or 0) + 1,
        },
    )
    dest = str(ev.get("destination_url") or "")
    if not dest:
        raise HTTPException(status_code=400, detail="Offer tracking URL not configured")
    return RedirectResponse(url=append_tracking_params(dest, click_id), status_code=302)


async def _handle_postback(params: dict[str, Any]) -> dict[str, Any]:
    click_id = str(
        params.get("click_id")
        or params.get("subid")
        or params.get("s1")
        or params.get("tid")
        or ""
    ).strip()
    payout_raw = params.get("payout") or params.get("amount") or params.get("commission") or 0
    try:
        payout = float(payout_raw)
    except Exception:
        payout = 0.0
    tx_id = str(params.get("tx_id") or params.get("transaction_id") or uuid.uuid4().hex[:12])
    status_val = "reversed" if str(params.get("status") or "").lower() in ("reversed", "rejected", "chargeback") else "approved"

    campaign_id = str(params.get("campaign_id") or "")
    offer_id = str(params.get("offer_id") or "")
    lead_email = str(params.get("lead_email") or "")

    if click_id:
        ev = await pb.list_records(
            "click_events",
            filter_expr=f'click_id = "{pb_escape(click_id)}"',
            per_page=1,
        )
        if ev:
            campaign_id = campaign_id or str(ev[0].get("campaign_id") or "")
            offer_id = offer_id or str(ev[0].get("offer_id") or "")
            lead_email = lead_email or str(ev[0].get("lead_email") or "")

    if payout <= 0 and offer_id:
        offer = await pb.get_record("offers", offer_id)
        if offer:
            payout = float(offer.get("cpa_payout_usd") or 0.0)

    record = await pb.create_record(
        "postbacks",
        {
            "click_id": click_id,
            "offer_id": offer_id,
            "campaign_id": campaign_id,
            "lead_email": lead_email,
            "payout_usd": payout,
            "tx_id": tx_id,
            "status": status_val,
            "raw_params": params,
        },
    )

    camp_name = "S2S Postback"
    if campaign_id:
        camp = await pb.get_record("campaigns", campaign_id)
        if camp:
            camp_name = str(camp.get("offer_name") or campaign_id)

    await log_decision(
        campaign_id=campaign_id,
        campaign_name=camp_name,
        category="budget",
        tool_name="s2s_postback_receiver",
        policy_status="allowed",
        policy_note=f"S2S tx={tx_id} status={status_val}",
        what=f"Recorded verified CPA postback (${payout:,.2f})",
        why=f"Network confirmed conversion for click_id={click_id or 'direct'}",
        result=f"Verified revenue updated (+${payout:,.2f})" if status_val == "approved" else "Postback reversed",
        duration_ms=18,
        raw_payload=params,
    )
    return {"ok": True, "postback": record, "payout_usd": payout, "status": status_val}


@app.get("/api/postback")
async def receive_postback_get(request: Request) -> dict[str, Any]:
    return await _handle_postback(dict(request.query_params))


@app.post("/api/postback")
async def receive_postback_post(request: Request) -> dict[str, Any]:
    params = dict(request.query_params)
    try:
        body = await request.json()
        if isinstance(body, dict):
            params.update(body)
    except Exception:
        pass
    return await _handle_postback(params)


@app.get("/api/postbacks")
async def list_postbacks_route() -> list[dict[str, Any]]:
    return await pb.list_records("postbacks", sort="-created", per_page=100)


# ---------------------------------------------------------------------------
# Global Suppression & Reply Ingestion Endpoints
# ---------------------------------------------------------------------------
@app.get("/api/suppressions")
async def list_suppressions_route() -> list[dict[str, Any]]:
    return await pb.list_records("global_suppressions", sort="-created", per_page=500)


@app.post("/api/suppressions")
async def add_suppression_route(body: SuppressionBody) -> dict[str, Any]:
    return await PolicyEngine.add_global_suppression(
        body.email, body.reason, body.source_campaign_id
    )


@app.delete("/api/suppressions/{record_id}")
async def delete_suppression_route(record_id: str) -> dict[str, bool]:
    return {"ok": await pb.delete_record("global_suppressions", record_id)}


@app.post("/api/replies/ingest")
async def ingest_reply_route(body: ReplyIngestBody) -> dict[str, Any]:
    rec = await process_inbound_reply(
        lead_email=body.lead_email,
        subject=body.subject,
        body_snippet=body.body_snippet,
        lead_name=body.lead_name,
        company=body.company,
        campaign_id=body.campaign_id,
    )
    return {"ok": True, "reply": rec}


@app.post("/api/replies/poll")
async def poll_replies_route() -> dict[str, Any]:
    count = await poll_all_inboxes_for_replies()
    return {"ok": True, "processed": count}


# ---------------------------------------------------------------------------
# Senders & Warm-up Domain Policy Endpoints
# ---------------------------------------------------------------------------
@app.get("/api/senders")
async def list_senders_route() -> list[dict[str, Any]]:
    items = await pb.list_records("senders", per_page=100)
    for item in items:
        item["effective_daily_limit"] = calc_effective_daily_limit(item)
    return items


@app.post("/api/senders")
async def create_sender_route(request: Request) -> dict[str, Any]:
    body = await request.json()
    if body.get("warmup_enabled") and not body.get("warmup_started_at"):
        body["warmup_started_at"] = iso_now()
    created = await pb.create_record("senders", body)
    if not created:
        raise HTTPException(status_code=400, detail="Failed to save sender in PocketBase")
    created["effective_daily_limit"] = calc_effective_daily_limit(created)
    return created


@app.put("/api/senders/{sender_id}")
async def update_sender_route(sender_id: str, request: Request) -> dict[str, Any]:
    body = await request.json()
    updated = await pb.update_record("senders", sender_id, body)
    if not updated:
        raise HTTPException(status_code=404, detail="Sender not found in PocketBase")
    updated["effective_daily_limit"] = calc_effective_daily_limit(updated)
    return updated


@app.delete("/api/senders/{sender_id}")
async def delete_sender_route(sender_id: str) -> dict[str, bool]:
    return {"ok": await pb.delete_record("senders", sender_id)}


@app.post("/api/senders/{sender_id}/test")
async def test_sender_route(sender_id: str, request: Request) -> dict[str, Any]:
    sender = await pb.get_record("senders", sender_id)
    if not sender:
        raise HTTPException(status_code=404, detail="Sender not found")
    to_email = str(sender.get("from_email") or sender.get("username") or "")
    try:
        body = await request.json()
        if isinstance(body, dict) and body.get("to"):
            to_email = str(body["to"])
    except Exception:
        pass
    ok, msg = await send_smtp_email(
        sender,
        to_email,
        "Income Engine SMTP Verification",
        "Your SMTP inbox is connected and verified for autonomous warm-up and CPA delivery.",
    )
    return {"ok": ok, "error": None if ok else msg}


@app.get("/api/warmup/domain-policies")
async def list_domain_policies_route() -> list[dict[str, Any]]:
    return await pb.list_records("domain_policies", per_page=100)


@app.put("/api/warmup/domain-policies/{domain}")
async def upsert_domain_policy_route(domain: str, request: Request) -> dict[str, Any]:
    body = await request.json()
    clean_dom = domain.strip().lower() or "default"
    body["domain"] = clean_dom
    existing = await pb.list_records(
        "domain_policies",
        filter_expr=f'domain = "{pb_escape(clean_dom)}"',
        per_page=1,
    )
    if existing:
        updated = await pb.update_record("domain_policies", existing[0]["id"], body)
        return updated or body
    created = await pb.create_record("domain_policies", body)
    return created or body


# ---------------------------------------------------------------------------
# Offers, Experiments & Settings Endpoints
# ---------------------------------------------------------------------------
@app.get("/api/offers")
async def list_offers_route() -> list[dict[str, Any]]:
    return await pb.list_records("offers", per_page=100)


@app.post("/api/offers")
async def create_offer_route(request: Request) -> dict[str, Any]:
    body = await request.json()
    created = await pb.create_record("offers", body)
    if not created:
        raise HTTPException(status_code=400, detail="Failed to create offer")
    return created


@app.get("/api/experiments")
async def list_experiments_route() -> list[dict[str, Any]]:
    campaigns = await pb.list_records("campaigns", per_page=100)
    return [
        {
            "id": c["id"],
            "name": c.get("offer_name"),
            "dimension": c.get("ab_dimension") or "Subject Line",
            "variantA": c.get("ab_variant_a"),
            "variantB": c.get("ab_variant_b"),
            "winner": c.get("ab_winner") or "Testing",
        }
        for c in campaigns
    ]


@app.get("/api/settings")
async def get_settings_route() -> dict[str, Any]:
    items = await pb.list_records("app_settings", per_page=1)
    return items[0] if items else {"smtp": {}, "api_keys": {}}


@app.post("/api/settings")
async def save_settings_route(request: Request) -> dict[str, Any]:
    body = await request.json()
    items = await pb.list_records("app_settings", per_page=1)
    if items:
        updated = await pb.update_record("app_settings", items[0]["id"], body)
        return updated or body
    created = await pb.create_record("app_settings", body)
    return created or body


@app.get("/api/analytics/context")
async def get_context_analytics_route() -> dict[str, Any]:
    state = await build_agent_state()
    return {
        "activeCampaigns": len(state["campaigns"]),
        "verifiedRevenueUsd": state["verifiedRevenueUsd"],
        "suppressionCount": state["suppressionCount"],
    }


@app.get("/api/analytics/maturity")
async def get_engagement_maturity_route(
    campaign_id: str = Query(default=""),
) -> dict[str, Any]:
    await pb.ensure_schema_extensions()
    clean_cid = campaign_id.strip()
    filter_expr = f'campaign_id = "{pb_escape(clean_cid)}"' if clean_cid else ""
    events = await pb.list_all_records(
        "click_events", filter_expr=filter_expr, sort="-created"
    )
    return compute_engagement_maturity(events, campaign_id=clean_cid)


# ---------------------------------------------------------------------------
# Multi-Sender Rotation Pools CRUD Endpoints
# ---------------------------------------------------------------------------
@app.get("/api/rotation-pools")
async def list_rotation_pools_route() -> list[dict[str, Any]]:
    await pb.ensure_schema_extensions()
    items = await pb.list_records("rotation_pools", sort="-created", per_page=100)
    return [_serialize_rotation_pool(item) for item in items]


@app.post("/api/rotation-pools")
async def create_rotation_pool_route(request: Request) -> dict[str, Any]:
    await pb.ensure_schema_extensions()
    body = await request.json()
    strategy = str(body.get("strategy") or "round_robin").strip()
    if strategy not in ("round_robin", "domain_balanced", "least_used"):
        strategy = "round_robin"
    sender_ids = (
        [str(s) for s in body.get("sender_ids") if str(s).strip()]
        if isinstance(body.get("sender_ids"), list)
        else []
    )
    payload = {
        "name": str(body.get("name") or "Untitled Pool").strip() or "Untitled Pool",
        "strategy": strategy,
        "sender_ids": sender_ids,
        "active": body.get("active") is not False,
        "last_sender_index": int(body.get("last_sender_index") if body.get("last_sender_index") is not None else -1),
        "total_sent": max(0, int(body.get("total_sent") or 0)),
    }
    created = await pb.create_record("rotation_pools", payload)
    if not created:
        raise HTTPException(
            status_code=400, detail="Failed to create rotation pool in PocketBase"
        )
    return _serialize_rotation_pool(created)


@app.put("/api/rotation-pools/{pool_id}")
@app.patch("/api/rotation-pools/{pool_id}")
async def update_rotation_pool_route(pool_id: str, request: Request) -> dict[str, Any]:
    await pb.ensure_schema_extensions()
    current = await pb.get_record("rotation_pools", pool_id)
    if not current:
        raise HTTPException(status_code=404, detail="Rotation pool not found")
    body = await request.json()
    patch: dict[str, Any] = {}
    if "name" in body and str(body.get("name") or "").strip():
        patch["name"] = str(body.get("name")).strip()
    if "strategy" in body and body.get("strategy") in (
        "round_robin",
        "domain_balanced",
        "least_used",
    ):
        patch["strategy"] = body["strategy"]
    if "sender_ids" in body and isinstance(body.get("sender_ids"), list):
        patch["sender_ids"] = [str(s) for s in body["sender_ids"] if str(s).strip()]
    if "active" in body:
        patch["active"] = bool(body["active"])
    if "last_sender_index" in body and body.get("last_sender_index") is not None:
        patch["last_sender_index"] = int(body["last_sender_index"])
    if "total_sent" in body and body.get("total_sent") is not None:
        patch["total_sent"] = max(0, int(body["total_sent"]))

    updated = await pb.update_record("rotation_pools", pool_id, patch) if patch else current
    return _serialize_rotation_pool(updated or {**current, **patch})


@app.delete("/api/rotation-pools/{pool_id}")
async def delete_rotation_pool_route(pool_id: str) -> dict[str, Any]:
    ok = await pb.delete_record("rotation_pools", pool_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Rotation pool not found")
    return {"ok": True, "deleted": True, "id": pool_id}


# ---------------------------------------------------------------------------
# CSV Leads Upload, Merge & PocketBase Leads Listing Endpoints
# ---------------------------------------------------------------------------
MAX_CSV_UPLOAD_BYTES = 10 * 1024 * 1024
UPLOADED_FILES_STORE: dict[str, dict[str, Any]] = {}


def _is_valid_email(addr: str) -> bool:
    cleaned = addr.strip()
    if not cleaned or any(ch.isspace() for ch in cleaned):
        return False
    local, sep, domain = cleaned.partition("@")
    return bool(sep and local and domain)


def _normalize_csv_header(raw_key: Any) -> str:
    cleaned = (
        str(raw_key)
        .lstrip("\ufeff")
        .strip()
        .lower()
        .replace("-", "_")
        .replace(" ", "_")
        .replace(".", "_")
    )
    return "_".join(part for part in cleaned.split("_") if part)


def _normalize_csv_row(raw_row: dict[Any, Any]) -> dict[str, str]:
    norm: dict[str, str] = {}
    for k, v in raw_row.items():
        if k is None:
            continue
        key = _normalize_csv_header(k)
        if not key:
            continue
        val = str(v).strip() if v is not None else ""
        if key not in norm or not norm[key]:
            norm[key] = val

    email_val = (
        norm.get("email")
        or norm.get("email_address")
        or norm.get("e_mail")
        or ""
    ).strip().lower()
    first_name = (
        norm.get("first_name")
        or norm.get("firstname")
        or norm.get("first")
        or ""
    ).strip()
    last_name = (
        norm.get("last_name")
        or norm.get("lastname")
        or norm.get("last")
        or ""
    ).strip()
    company = (
        norm.get("company")
        or norm.get("company_name")
        or norm.get("organization")
        or ""
    ).strip()
    niche = (
        norm.get("niche")
        or norm.get("industry")
        or norm.get("category")
        or ""
    ).strip()
    source_url = (
        norm.get("source_url")
        or norm.get("website")
        or norm.get("scraped_from")
        or norm.get("url")
        or norm.get("domain")
        or norm.get("website_url")
        or ""
    ).strip()

    return {
        "email": email_val,
        "first_name": first_name,
        "last_name": last_name,
        "company": company,
        "niche": niche,
        "source_url": source_url,
    }


def _parse_csv_leads_bytes(raw_bytes: bytes) -> tuple[list[dict[str, str]], int]:
    if len(raw_bytes) > MAX_CSV_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="CSV file exceeds 10 MB limit")

    try:
        text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw_bytes.decode("latin-1", errors="ignore")

    if not text.strip():
        raise HTTPException(status_code=400, detail="Uploaded CSV file is empty")

    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames:
        raise HTTPException(status_code=400, detail="CSV header row is missing")

    valid_rows: list[dict[str, str]] = []
    invalid_count = 0
    for raw_row in reader:
        lead = _normalize_csv_row(raw_row)
        if not _is_valid_email(lead["email"]):
            invalid_count += 1
            continue
        valid_rows.append(lead)

    return valid_rows, invalid_count


async def _save_leads_to_pocketbase(
    valid_rows: list[dict[str, str]],
) -> list[dict[str, Any]]:
    if not valid_rows:
        return []

    await pb.ensure_leads_source_url_field()
    existing = await pb.list_all_records("leads")
    existing_by_email = {
        str(rec.get("email") or "").strip().lower(): rec
        for rec in existing
        if rec.get("email")
    }

    saved: list[dict[str, Any]] = []
    seen_in_batch: set[str] = set()

    for row in valid_rows:
        addr = row["email"]
        if addr in seen_in_batch:
            continue
        seen_in_batch.add(addr)

        if addr in existing_by_email:
            current = existing_by_email[addr]
            patch: dict[str, Any] = {}
            for field in ("first_name", "last_name", "company", "niche", "source_url"):
                if row[field] and row[field] != current.get(field):
                    patch[field] = row[field]
            if patch and current.get("id"):
                updated = await pb.update_record("leads", current["id"], patch)
                rec = updated or {**current, **patch}
            else:
                rec = current
            existing_by_email[addr] = rec
            saved.append(rec)
        else:
            payload = {
                "email": addr,
                "first_name": row["first_name"],
                "last_name": row["last_name"],
                "company": row["company"],
                "niche": row["niche"],
                "source_url": row.get("source_url", ""),
                "sequence_paused": False,
                "sequence_status": "new",
            }
            created = await pb.create_record("leads", payload)
            if not created:
                raise HTTPException(
                    status_code=502,
                    detail="Failed to save lead to PocketBase. Check PocketBase connection and credentials.",
                )
            existing_by_email[addr] = created
            saved.append(created)

    return saved


@app.post("/api/upload")
async def upload_leads_csv(file: UploadFile = File(...)) -> dict[str, Any]:
    raw_bytes = await file.read()
    valid_rows, invalid_count = _parse_csv_leads_bytes(raw_bytes)
    saved_leads = await _save_leads_to_pocketbase(valid_rows)

    file_id = f"file_{uuid.uuid4().hex[:12]}"
    filename = file.filename or "leads.csv"
    UPLOADED_FILES_STORE[file_id] = {
        "file_id": file_id,
        "filename": filename,
        "rows": valid_rows,
    }
    return {
        "uploaded": len(saved_leads),
        "invalid": invalid_count,
        "leads": saved_leads,
        "file_id": file_id,
        "filename": filename,
        "row_count": len(saved_leads),
    }


@app.post("/api/upload-json")
async def upload_leads_json(request: Request) -> dict[str, Any]:
    body = await request.json()
    filename = str(body.get("filename") or "leads.csv").strip() or "leads.csv"
    b64_data = str(body.get("data") or "").strip()
    if not b64_data:
        raise HTTPException(status_code=400, detail="Missing base64 CSV data")

    try:
        raw_bytes = base64.b64decode(b64_data, validate=True)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid base64 CSV payload")

    valid_rows, invalid_count = _parse_csv_leads_bytes(raw_bytes)
    saved_leads = await _save_leads_to_pocketbase(valid_rows)

    file_id = f"file_{uuid.uuid4().hex[:12]}"
    UPLOADED_FILES_STORE[file_id] = {
        "file_id": file_id,
        "filename": filename,
        "rows": valid_rows,
    }
    return {
        "file_id": file_id,
        "filename": filename,
        "row_count": len(valid_rows),
        "uploaded": len(saved_leads),
        "invalid": invalid_count,
        "leads": saved_leads,
        "status": "stored",
    }


@app.post("/api/merge")
async def merge_uploaded_lead_lists(request: Request) -> dict[str, Any]:
    body = await request.json()
    extracted_id = str(body.get("extracted_file_id") or "").strip()
    validated_id = str(body.get("validated_file_id") or "").strip()

    extracted = UPLOADED_FILES_STORE.get(extracted_id)
    validated = UPLOADED_FILES_STORE.get(validated_id)
    if not extracted or not validated:
        raise HTTPException(
            status_code=404,
            detail="One or both uploaded CSV lists were not found on the server. Please upload again.",
        )

    validated_map = {r["email"]: r for r in validated["rows"]}
    matched: list[dict[str, str]] = []
    seen: set[str] = set()
    for row in extracted["rows"]:
        addr = row["email"]
        if addr in seen:
            continue
        if addr in validated_map:
            seen.add(addr)
            v_row = validated_map[addr]
            matched.append(
                {
                    "email": addr,
                    "first_name": row.get("first_name") or v_row.get("first_name", ""),
                    "last_name": row.get("last_name") or v_row.get("last_name", ""),
                    "company": row.get("company") or v_row.get("company", ""),
                    "niche": row.get("niche") or v_row.get("niche", ""),
                    "source_url": row.get("source_url") or v_row.get("source_url", ""),
                }
            )

    if matched:
        await _save_leads_to_pocketbase(matched)

    unmatched = max(0, len(extracted["rows"]) - len(matched))
    merged_id = f"merged_{uuid.uuid4().hex[:12]}"
    UPLOADED_FILES_STORE[merged_id] = {
        "file_id": merged_id,
        "filename": "merged_final.csv",
        "rows": matched,
    }
    return {
        "file_id": merged_id,
        "matched": len(matched),
        "unmatched": unmatched,
        "filename": "merged_final.csv",
    }


@app.get("/api/leads")
async def list_leads_route() -> list[dict[str, Any]]:
    leads = await pb.list_all_records("leads", sort="-created")
    suppressions = await pb.list_all_records("global_suppressions")
    suppressed_emails = {
        str(s.get("email") or "").strip().lower()
        for s in suppressions
        if s.get("email")
    }
    enriched: list[dict[str, Any]] = []
    for rec in leads:
        addr = str(rec.get("email") or "").strip().lower()
        raw_status = str(rec.get("sequence_status") or "new").strip().lower()
        is_paused = bool(rec.get("sequence_paused"))
        is_suppressed = addr in suppressed_emails
        is_skipped = (
            is_paused
            or is_suppressed
            or raw_status in ("skipped", "paused", "suppressed", "bounced", "replied_not_interested", "replied_bounce")
        )
        enriched.append(
            {
                **rec,
                "status": "skipped" if is_skipped else "active",
                "sequence_status": "suppressed" if is_suppressed and raw_status not in ("skipped", "bounced") else (rec.get("sequence_status") or "new"),
            }
        )
    return enriched


@app.patch("/api/leads/{lead_id}")
async def update_lead_status_route(lead_id: str, request: Request) -> dict[str, Any]:
    body = await request.json()
    current = await pb.get_record("leads", lead_id)
    if not current:
        raise HTTPException(status_code=404, detail="Lead not found")

    patch: dict[str, Any] = {}
    if "status" in body:
        desired = str(body.get("status") or "").strip().lower()
        if desired == "skipped":
            patch["sequence_status"] = "skipped"
            patch["sequence_paused"] = True
        elif desired == "active":
            patch["sequence_status"] = "new"
            patch["sequence_paused"] = False
    if "sequence_status" in body:
        patch["sequence_status"] = str(body.get("sequence_status") or "new").strip()
    if "sequence_paused" in body:
        patch["sequence_paused"] = bool(body.get("sequence_paused"))
    if "niche" in body:
        patch["niche"] = str(body.get("niche") or "").strip()
    if "buyer_stage" in body:
        bs = str(body.get("buyer_stage") or "").strip().title()
        if bs in ("Awareness", "Comparison", "Decision"):
            patch["buyer_stage"] = bs
    if "max_sequence_steps" in body and body.get("max_sequence_steps") is not None:
        patch["max_sequence_steps"] = _clamp_sequence_steps(body["max_sequence_steps"])

    if not patch:
        return current
    updated = await pb.update_record("leads", lead_id, patch)
    rec = updated or {**current, **patch}
    raw_status = str(rec.get("sequence_status") or "new").strip().lower()
    is_skipped = bool(rec.get("sequence_paused")) or raw_status in (
        "skipped",
        "paused",
        "suppressed",
        "bounced",
        "replied_not_interested",
        "replied_bounce",
    )
    return {**rec, "status": "skipped" if is_skipped else "active"}


@app.post("/api/leads/classify")
async def batch_classify_leads_route(request: Request) -> dict[str, Any]:
    await pb.ensure_schema_extensions()
    try:
        body = await request.json()
        if not isinstance(body, dict):
            body = {}
    except Exception:
        body = {}

    offer_niche = str(body.get("offer_niche") or "").strip()
    offer_name = str(body.get("offer_name") or "").strip()
    limit = min(250, max(1, int(body.get("limit") or 100)))
    only_pending = bool(body.get("only_pending", False))

    if not offer_niche:
        camps = await pb.list_records("campaigns", sort="-created", per_page=10)
        running_camp = next(
            (c for c in camps if c.get("status") in ("running", "warming")),
            camps[0] if camps else None,
        )
        if running_camp:
            offer_niche = str(running_camp.get("niche") or "").strip()
            offer_name = offer_name or str(running_camp.get("offer_name") or "").strip()
        if not offer_niche:
            offers = await pb.list_records("offers", sort="-created", per_page=5)
            if offers:
                offer_niche = str(offers[0].get("niche") or "").strip()
                offer_name = offer_name or str(offers[0].get("name") or "").strip()
        offer_niche = offer_niche or "General"

    leads = await pb.list_all_records("leads", sort="-created")
    suppressions = await pb.list_all_records("global_suppressions")
    suppressed_emails = {
        str(s.get("email") or "").strip().lower()
        for s in suppressions
        if s.get("email")
    }
    goal = await ensure_goal_record()

    scanned = 0
    active_count = 0
    skipped_count = 0
    updated_ids: list[str] = []

    for lead in leads:
        if scanned >= limit:
            break
        lead_id = str(lead.get("id") or "")
        addr = str(lead.get("email") or "").strip().lower()
        if not lead_id or not addr or "@" not in addr:
            continue

        raw_status = str(lead.get("sequence_status") or "new").strip().lower()
        if addr in suppressed_emails or raw_status in (
            "suppressed",
            "bounced",
            "replied_not_interested",
            "replied_bounce",
            "completed",
        ):
            continue
        if only_pending and str(lead.get("niche") or "").strip() and str(lead.get("buyer_stage") or "").strip():
            continue

        scanned += 1
        ctx = await agent.execute_tool(
            "infer_lead_context",
            {
                "email": addr,
                "first_name": str(lead.get("first_name") or ""),
                "company_name": str(lead.get("company") or ""),
                "business_niche": str(lead.get("niche") or ""),
                "_quiet": True,
            },
            goal,
        )
        inferred_first = str(ctx.get("first_name") or "").strip()
        inferred_company = str(ctx.get("company_name") or "").strip()
        inferred_niche = str(ctx.get("business_niche") or "").strip()
        lead_source_url = str(
            lead.get("source_url")
            or lead.get("website")
            or lead.get("scraped_from")
            or lead.get("url")
            or lead.get("domain")
            or ""
        ).strip()

        buyer_stage, _ = _infer_buyer_stage(
            {
                **lead,
                "company": inferred_company or lead.get("company"),
                "niche": inferred_niche or lead.get("niche"),
            },
            offer_niche=offer_niche,
            offer_name=offer_name,
        )

        rel = await agent._llm_check_relevance(
            business_niche=inferred_niche,
            offer_niche=offer_niche,
            offer_name=offer_name,
            company_name=inferred_company,
            lead_email=addr,
            source_url=lead_source_url,
        )
        is_relevant = bool(rel.get("relevant")) and rel.get("action") != "skip"

        patch: dict[str, Any] = {
            "buyer_stage": buyer_stage,
        }
        if inferred_first and not str(lead.get("first_name") or "").strip():
            patch["first_name"] = inferred_first
        if inferred_company and not str(lead.get("company") or "").strip():
            patch["company"] = inferred_company
        if inferred_niche and not str(lead.get("niche") or "").strip():
            patch["niche"] = inferred_niche

        if is_relevant:
            active_count += 1
            if raw_status in ("new", "skipped", "paused"):
                patch["sequence_status"] = "new"
                patch["sequence_paused"] = False
        else:
            skipped_count += 1
            patch["sequence_status"] = "skipped"
            patch["sequence_paused"] = True

        await pb.update_record("leads", lead_id, patch)
        updated_ids.append(lead_id)

    await log_decision(
        campaign_id="",
        campaign_name=offer_name or offer_niche or "Lead Pre-Classification",
        category="personalization",
        tool_name="leads_batch_classify",
        policy_status="allowed",
        policy_note=f"Pre-classified leads against offer niche '{offer_niche}' with Website Niche Analysis & Buyer Stage",
        what=f"Scanned {scanned} leads before dispatch ({offer_niche})",
        why="Separated active niche-fit prospects from low-relevance or mismatched source URLs before outreach",
        result=f"{active_count} active · {skipped_count} skipped",
        duration_ms=120,
        raw_payload={
            "scanned": scanned,
            "active": active_count,
            "skipped": skipped_count,
            "offer_niche": offer_niche,
        },
    )

    refreshed = await list_leads_route()
    return {
        "ok": True,
        "offer_niche": offer_niche,
        "scanned": scanned,
        "active": active_count,
        "skipped": skipped_count,
        "updated_ids": updated_ids,
        "leads": refreshed,
    }


_BROKEN_CORRUPTION_FRAGMENTS = {
    "per", "ish", "ing", "tion", "sion", "ment", "ness", "able", "ible",
    "less", "ful", "ous", "ive", "ary", "ory", "ize", "ise", "ify",
    "ers", "ors", "ies", "ings", "ted", "sed", "hed", "ped", "ked",
    "ger", "mer", "ner", "ser", "ter", "ver", "ker", "ber", "der",
    "ard", "ant", "ent", "ist", "ism", "ity", "dom", "ship", "hood",
    "ster", "ette", "ling", "ware", "ical", "ance", "ence", "pre",
    "sub", "con", "pro",
}
_VALID_SHORT_BUSINESS_WORDS = {
    "jm", "ac", "dc", "tv", "it", "ai", "hq", "mr", "ms", "dr", "st", "co",
    "llc", "inc", "ltd", "usa", "nyc", "la", "sf", "air", "ace", "art", "bay",
    "red", "top", "big", "all", "new", "one", "old", "oak", "sun", "sky",
    "dry", "wet", "hot", "ice", "fix", "law", "tax", "pet", "car", "van",
    "bus", "gas", "oil", "spa", "gym", "vet", "lab", "med", "bio", "eco",
    "sys", "dev", "web", "app", "net", "hub", "box", "key", "max", "diy",
    "bob", "joe", "dan", "tom", "tim", "jim", "sam", "ben", "ken", "ron",
    "don", "ray", "lee", "jay", "amy", "ann", "sue", "kim", "son", "and",
    "the", "for", "of",
}
_REAL_TRADE_WORDS = {
    "painting", "paintings", "painters", "plumbing", "plumbers", "roofing",
    "roofers", "refinishing", "construction", "remodeling", "cleaning",
    "cleaners", "landscaping", "electrical", "electric", "heating", "cooling",
    "hvac", "flooring", "carpentry", "masonry", "contracting", "contractors",
    "builders", "services", "solutions", "designs", "studio", "realty",
    "bathtub", "tile", "grout", "powerwash", "pressure", "restoration",
    "llc", "inc", "corp",
}


def _is_corrupted_company_name(company: str, email_addr: str = "") -> bool:
    cleaned = str(company or "").strip()
    if not cleaned or " " not in cleaned:
        return False

    tokens = [
        tok.strip(".,&'-").lower()
        for tok in cleaned.split()
        if tok.strip(".,&'-")
    ]
    if len(tokens) < 2:
        return False

    # Preserve obvious real business names containing valid trade/entity words
    # when they have no tiny broken fragments.
    has_real_trade = any(tok in _REAL_TRADE_WORDS for tok in tokens)

    # Check if any token is an awkward regex-split fragment (e.g., "Mark Per", "Ing Ish")
    for idx, tok in enumerate(tokens):
        # Allow "Pro" when paired with a real trade word (e.g., "Pro Painting Services")
        if tok == "pro" and has_real_trade:
            continue
        if tok in _BROKEN_CORRUPTION_FRAGMENTS and tok not in _VALID_SHORT_BUSINESS_WORDS:
            return True
        if idx == len(tokens) - 1 and len(tok) <= 3 and tok not in _VALID_SHORT_BUSINESS_WORDS:
            return True

    # All short non-business fragments (e.g., 2-3 char splits like "Ing Ish", "Ab Cde")
    if all(len(tok) <= 3 and tok not in _VALID_SHORT_BUSINESS_WORDS for tok in tokens):
        return True

    # Detect when regex split a single continuous local-part word into two fragments
    # (e.g. "Mark Per" from "...markper..." where neither side is a real trade word)
    local_part = str(email_addr or "").split("@", 1)[0].lower()
    joined = "".join(tokens)
    if (
        not has_real_trade
        and local_part
        and joined in local_part
        and any(len(tok) <= 3 and tok not in _VALID_SHORT_BUSINESS_WORDS for tok in tokens)
    ):
        return True

    return False


async def _llm_find_corrupted_lead_ids(candidates: list[dict[str, Any]]) -> set[str]:
    if not GROQ_API_KEY or not candidates:
        return set()

    flagged: set[str] = set()
    client = AsyncGroq(api_key=GROQ_API_KEY)
    batch_size = 40
    for i in range(0, len(candidates), batch_size):
        batch = candidates[i : i + batch_size]
        items = [
            {
                "id": str(rec.get("id") or ""),
                "email": str(rec.get("email") or ""),
                "company": str(rec.get("company") or ""),
            }
            for rec in batch
            if rec.get("id") and rec.get("company")
        ]
        if not items:
            continue
        try:
            resp = await client.chat.completions.create(
                model=GROQ_MODEL,
                temperature=0.0,
                response_format={"type": "json_object"},
                messages=[
                    {
                        "role": "system",
                        "content": (
                            "You audit a B2B leads database for corrupted company names created by a buggy string-splitting script. "
                            "Examples of CORRUPTED garbage to flag: 'Mark Per', 'Ing Ish', 'Pain Ting', 'Car Pen', 'Win Dow', broken syllables, or truncated partial words. "
                            "Examples of REAL company names to KEEP untouched: 'Mike Schultz Paintings', 'JM Bathtub Refinishing', 'Bob Smith Plumbing', 'Apex Roofing LLC'. "
                            "Return strict JSON: {\"corrupted_ids\": [\"...\"]} containing ONLY IDs whose company field is corrupted garbage."
                        ),
                    },
                    {"role": "user", "content": json.dumps(items)},
                ],
            )
            parsed = json.loads(resp.choices[0].message.content or "{}")
            for rec_id in parsed.get("corrupted_ids") or []:
                if isinstance(rec_id, str) and rec_id.strip():
                    flagged.add(rec_id.strip())
        except Exception as exc:
            logger.warning("Groq cleanup batch check fallback: %s", exc)
    return flagged


@app.api_route("/api/leads/cleanup", methods=["POST", "GET"])
async def cleanup_corrupted_leads_route() -> dict[str, Any]:
    leads = await pb.list_all_records("leads", sort="-created")
    spaced_candidates: list[dict[str, Any]] = []
    heuristic_ids: set[str] = set()

    for lead in leads:
        lead_id = str(lead.get("id") or "")
        company = str(lead.get("company") or "").strip()
        lead_email = str(lead.get("email") or "").strip().lower()
        if not lead_id or not company or " " not in company:
            continue
        if _is_corrupted_company_name(company, lead_email):
            heuristic_ids.add(lead_id)
        else:
            spaced_candidates.append(lead)

    # Guard real trade companies with clean tokens against false-positive LLM flagging
    llm_candidates = [
        rec
        for rec in spaced_candidates
        if not any(
            tok.strip(".,&'-").lower() in _REAL_TRADE_WORDS
            for tok in str(rec.get("company") or "").split()
        )
    ]
    llm_flagged_ids = await _llm_find_corrupted_lead_ids(llm_candidates)
    corrupted_ids = heuristic_ids | llm_flagged_ids

    cleaned_examples: list[dict[str, str]] = []
    kept_examples: list[dict[str, str]] = []
    cleaned_count = 0

    for lead in leads:
        lead_id = str(lead.get("id") or "")
        company = str(lead.get("company") or "").strip()
        lead_email = str(lead.get("email") or "").strip().lower()
        if lead_id in corrupted_ids:
            await pb.update_record(
                "leads",
                lead_id,
                {"company": "", "first_name": "", "niche": ""},
            )
            cleaned_count += 1
            if len(cleaned_examples) < 15:
                cleaned_examples.append({"email": lead_email, "old_company": company})
        elif company and len(kept_examples) < 15:
            kept_examples.append({"email": lead_email, "company": company})

    kept_count = max(0, len(leads) - cleaned_count)
    await log_decision(
        campaign_id="",
        campaign_name="Lead Hygiene Cleanup",
        category="personalization",
        tool_name="leads_cleanup",
        policy_status="allowed",
        policy_note="Reset corrupted regex-split company names for clean AI re-inference",
        what=f"Cleaned {cleaned_count} corrupted leads out of {len(leads)}",
        why="Detected garbage space-split fragments (e.g., 'Mark Per', 'Ing Ish') while preserving real company names",
        result=f"{cleaned_count} reset to blank · {kept_count} kept untouched",
        duration_ms=80,
        raw_payload={"cleaned_count": cleaned_count, "kept_count": kept_count},
    )
    return {
        "ok": True,
        "total_leads": len(leads),
        "cleaned_count": cleaned_count,
        "kept_count": kept_count,
        "cleaned_examples": cleaned_examples,
        "kept_examples": kept_examples,
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=8080, reload=False)
"""


def load_env_file(env_path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    if not env_path.exists():
        return values
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        values[k.strip()] = v.strip().strip('"').strip("'")
    return values


def save_env_file(env_path: Path, values: dict[str, str]) -> None:
    lines = [f"{k}={v}" for k, v in values.items() if k]
    env_path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def step_install_packages() -> None:
    print("\n[1/4] Installing required Python dependencies...")
    cmd = [sys.executable, "-m", "pip", "install", "--upgrade", *REQUIRED_PACKAGES]
    try:
        subprocess.run(cmd, check=True)
        print("      All Python dependencies installed.")
    except subprocess.CalledProcessError as exc:
        print(f"      Warning: pip install returned exit code {exc.returncode}. Continuing...")


def step_replace_backend(backend_dir: Path) -> Path:
    print("\n[2/4] Backing up existing main.py and writing real autonomous backend...")
    backend_dir.mkdir(parents=True, exist_ok=True)
    main_path = backend_dir / "main.py"
    req_path = backend_dir / "requirements.txt"

    if main_path.exists():
        stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        backup_path = backend_dir / f"main.py.backup_{stamp}"
        shutil.copy2(main_path, backup_path)
        print(f"      Backed up previous main.py -> {backup_path}")

    main_path.write_text(MAIN_PY_CODE.lstrip("\n"), encoding="utf-8")
    req_path.write_text("\n".join(REQUIRED_PACKAGES) + "\n", encoding="utf-8")
    py_compile.compile(str(main_path), doraise=True)
    print(f"      Wrote and verified {main_path}")
    return main_path


def http_json(
    method: str,
    url: str,
    payload: dict | None = None,
    token: str | None = None,
) -> tuple[int, dict]:
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = token
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            raw = resp.read().decode("utf-8") or "{}"
            return resp.status, json.loads(raw)
    except urllib.error.HTTPError as err:
        raw = err.read().decode("utf-8") or "{}"
        try:
            parsed = json.loads(raw)
        except Exception:
            parsed = {"message": raw}
        return err.code, parsed


def authenticate_pocketbase(pb_url: str, email: str, password: str) -> tuple[str | None, bool]:
    for ep, is_v23 in (
        ("/api/collections/_superusers/auth-with-password", True),
        ("/api/admins/auth-with-password", False),
    ):
        status, data = http_json(
            "POST",
            f"{pb_url}{ep}",
            {"identity": email, "password": password},
        )
        if status == 200 and data.get("token"):
            return data["token"], is_v23
    return None, True


def step_setup_pocketbase(env_vars: dict[str, str], env_path: Path) -> None:
    print("\n[3/4] Connecting to PocketBase and creating/updating collections...")
    pb_url = (
        env_vars.get("POCKETBASE_URL")
        or os.getenv("POCKETBASE_URL")
        or "http://127.0.0.1:8090"
    ).rstrip("/")
    admin_email = (
        env_vars.get("POCKETBASE_ADMIN_EMAIL")
        or os.getenv("POCKETBASE_ADMIN_EMAIL")
        or ""
    )
    admin_password = (
        env_vars.get("POCKETBASE_ADMIN_PASSWORD")
        or os.getenv("POCKETBASE_ADMIN_PASSWORD")
        or ""
    )
    groq_key = env_vars.get("GROQ_API_KEY") or os.getenv("GROQ_API_KEY") or ""

    if sys.stdin.isatty():
        if not admin_email:
            admin_email = input(f"      PocketBase Admin Email [{pb_url}]: ").strip()
        if admin_email and not admin_password:
            admin_password = getpass.getpass("      PocketBase Admin Password: ").strip()
        if not groq_key:
            groq_key = getpass.getpass("      Groq API Key (gsk_..., optional Enter to skip): ").strip()

    env_vars["POCKETBASE_URL"] = pb_url
    if admin_email:
        env_vars["POCKETBASE_ADMIN_EMAIL"] = admin_email
    if admin_password:
        env_vars["POCKETBASE_ADMIN_PASSWORD"] = admin_password
    if groq_key:
        env_vars["GROQ_API_KEY"] = groq_key
    env_vars.setdefault("GROQ_MODEL", "llama-3.3-70b-versatile")
    env_vars.setdefault("PUBLIC_API_BASE", "http://127.0.0.1:8080")
    env_vars.setdefault("AUTOPILOT_INTERVAL_MINUTES", "15")
    save_env_file(env_path, env_vars)

    if not admin_email or not admin_password:
        print("      Skipped PocketBase migration (missing POCKETBASE_ADMIN_EMAIL / PASSWORD).")
        return

    token, is_v23 = authenticate_pocketbase(pb_url, admin_email, admin_password)
    if not token:
        print(f"      Could not authenticate with PocketBase at {pb_url}. Check admin credentials.")
        return

    print(f"      Authenticated with PocketBase ({'v0.23+' if is_v23 else 'v0.22'})")
    fields_key = "fields" if is_v23 else "schema"

    status, col_res = http_json(
        "GET", f"{pb_url}/api/collections?perPage=200", token=token
    )
    if status != 200:
        print(f"      Failed to list collections: {col_res}")
        return

    existing_cols = {c["name"]: c for c in col_res.get("items", [])}

    for col_name, spec_fields in COLLECTION_SPECS:
        desired_fields = [
            _field(fname, ftype, req, vals, is_v23=is_v23)
            for fname, ftype, req, vals in spec_fields
        ]
        if col_name not in existing_cols:
            payload = {
                "name": col_name,
                "type": "base",
                fields_key: desired_fields,
            }
            st, res = http_json("POST", f"{pb_url}/api/collections", payload, token=token)
            if st in (200, 201):
                print(f"      + Created collection: {col_name}")
            else:
                print(f"      ! Failed creating {col_name}: {res}")
        else:
            existing = existing_cols[col_name]
            current_fields = existing.get(fields_key, []) or []
            current_names = {f.get("name") for f in current_fields}
            missing = [f for f in desired_fields if f["name"] not in current_names]
            if missing:
                merged_fields = current_fields + missing
                st, res = http_json(
                    "PATCH",
                    f"{pb_url}/api/collections/{existing['id']}",
                    {fields_key: merged_fields},
                    token=token,
                )
                if st == 200:
                    print(f"      ~ Updated collection {col_name} (+{len(missing)} fields)")
                else:
                    print(f"      ! Failed updating {col_name}: {res}")
            else:
                print(f"      = Verified collection: {col_name}")


def main() -> None:
    cwd = Path.cwd()
    if (cwd / "backend").is_dir() or (cwd / "docker-compose.yml").exists():
        backend_dir = cwd / "backend"
        env_path = cwd / ".env"
    else:
        backend_dir = cwd
        env_path = cwd.parent / ".env" if (cwd.parent / ".env").exists() else cwd / ".env"

    print("=== Income Engine Master Setup ===")
    print(f"Target backend directory: {backend_dir}")
    print(f"Environment file path:    {env_path}")

    step_install_packages()
    main_path = step_replace_backend(backend_dir)
    env_vars = load_env_file(env_path)
    step_setup_pocketbase(env_vars, env_path)

    print("\n[4/4] Setup complete!")
    print("Start your real autonomous backend now with:")
    print(f"    cd {backend_dir} && uvicorn main:app --host 0.0.0.0 --port 8080")
    print(f"Or inspect {main_path}")


if __name__ == "__main__":
    main()
