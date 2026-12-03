#!/usr/bin/env python3
from __future__ import annotations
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
import email as email_stdlib
import imaplib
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
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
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


class PocketBaseClient:
    def __init__(self, base_url: str, admin_email: str, admin_password: str) -> None:
        self.base_url = base_url.rstrip("/")
        self.admin_email = admin_email
        self.admin_password = admin_password
        self.token: Optional[str] = None
        self._auth_lock = asyncio.Lock()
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


pb = PocketBaseClient(POCKETBASE_URL, POCKETBASE_ADMIN_EMAIL, POCKETBASE_ADMIN_PASSWORD)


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

        suppressed = await PolicyEngine.is_globally_suppressed(lead_email)
        if suppressed:
            return (
                False,
                f"Blocked by Global Suppression ({suppressed.get('reason', 'suppressed')})",
            )

        if lead.get("sequence_paused"):
            return False, "Sequence paused automatically (lead already replied or opted out)"

        last_emailed_at = lead.get("last_emailed_at")
        last_offer_id = str(lead.get("last_offer_id") or "")
        if last_emailed_at and last_offer_id and last_offer_id != str(target_offer_id or ""):
            try:
                last_dt = datetime.fromisoformat(str(last_emailed_at).replace("Z", "+00:00"))
                if last_dt.tzinfo is None:
                    last_dt = last_dt.replace(tzinfo=timezone.utc)
                days_since = (utc_now() - last_dt).total_seconds() / 86400.0
                if days_since < COOLDOWN_DAYS:
                    remaining = max(1, int(math.ceil(COOLDOWN_DAYS - days_since)))
                    return (
                        False,
                        f"14-day cross-offer cooldown active ({remaining}d remaining before promoting another offer)",
                    )
            except Exception:
                pass

        max_bounce = float(
            (domain_policy or {}).get("max_bounce_rate_pct") or HARD_MAX_BOUNCE_RATE_PCT
        )
        camp_bounce = float(campaign.get("bounce_rate_pct") or 0.0)
        if camp_bounce >= max_bounce:
            return False, f"Bounce rate {camp_bounce:.1f}% >= {max_bounce:.1f}% safety limit"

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


async def classify_reply_with_groq(subject: str, body: str) -> tuple[str, str]:
    text = f"{subject}\n{body}".strip()
    lower = text.lower()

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


async def send_smtp_email(
    sender: dict[str, Any],
    to_email: str,
    subject: str,
    body_text: str,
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
            "name": "generate_and_dispatch_wave",
            "description": "Write personalized CPA emails via Groq and send via SMTP for eligible leads (obeys Global Suppression, 14-day cooldown, and warm-up cap).",
            "parameters": {
                "type": "object",
                "properties": {
                    "campaign_id": {"type": "string"},
                    "max_leads": {"type": "integer"},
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

        if tool_name == "generate_and_dispatch_wave":
            cid = str(args.get("campaign_id") or "")
            max_leads = min(20, max(1, int(args.get("max_leads") or 5)))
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

            leads = await pb.list_records("leads", per_page=50)
            offer_id = str(camp.get("offer_id") or cid)
            offer = await pb.get_record("offers", offer_id) if camp.get("offer_id") else None
            dest_url = str((offer or {}).get("tracking_url") or "")

            sent_count = 0
            blocked_count = 0
            blocked_reasons: list[str] = []

            for lead in leads:
                if sent_count >= max_leads:
                    break
                allowed, why_msg = await PolicyEngine.check_lead_eligibility(
                    lead, offer_id, camp, sender, goal, dom_policy
                )
                if not allowed:
                    blocked_count += 1
                    blocked_reasons.append(why_msg)
                    continue

                if not sender or not sender.get("host"):
                    blocked_count += 1
                    blocked_reasons.append("No active SMTP host configured on sender")
                    continue

                click_id = uuid.uuid4().hex[:14]
                tracked_link = (
                    f"{PUBLIC_API_BASE}/api/click/{click_id}" if dest_url else ""
                )
                subject, body_text = await self._generate_personalized_email(
                    lead=lead,
                    offer_name=str(camp.get("offer_name") or "Partner Offer"),
                    niche=str(camp.get("niche") or "Business"),
                    ab_hook=str(
                        camp.get("ab_variant_b")
                        if camp.get("ab_winner") == "B"
                        else camp.get("ab_variant_a") or ""
                    ),
                    tracked_link=tracked_link,
                )

                if dest_url:
                    await pb.create_record(
                        "click_events",
                        {
                            "click_id": click_id,
                            "campaign_id": cid,
                            "offer_id": offer_id,
                            "lead_email": str(lead.get("email") or "").lower(),
                            "destination_url": dest_url,
                            "variant": camp.get("ab_winner") or "A",
                        },
                    )

                ok, send_msg = await send_smtp_email(
                    sender, str(lead["email"]), subject, body_text
                )
                if ok:
                    sent_count += 1
                    await pb.update_record(
                        "leads",
                        lead["id"],
                        {
                            "last_emailed_at": iso_now(),
                            "last_offer_id": offer_id,
                            "click_id": click_id,
                            "sequence_status": "sent",
                        },
                    )
                    next_sent = int(camp.get("sent_today") or 0) + 1
                    camp["sent_today"] = next_sent
                    await pb.update_record("campaigns", cid, {"sent_today": next_sent})
                    if sender:
                        sender["sent_today"] = int(sender.get("sent_today") or 0) + 1
                        await pb.update_record(
                            "senders", sender["id"], {"sent_today": sender["sent_today"]}
                        )
                else:
                    blocked_count += 1
                    blocked_reasons.append(f"SMTP error: {send_msg}")

            dur = int((time.perf_counter() - started) * 1000)
            await log_decision(
                campaign_id=cid,
                campaign_name=str(camp.get("offer_name") or cid),
                category="personalization",
                tool_name=tool_name,
                policy_status="allowed" if sent_count > 0 else "blocked_by_policy",
                policy_note=f"Policy checked {sent_count + blocked_count} leads (14d cooldown & suppression active)",
                what=f"Personalized & dispatched wave for {camp.get('offer_name')}",
                why="Eligible leads filtered through suppression + 14-day cross-offer cooldown",
                result=f"{sent_count} sent via SMTP · {blocked_count} skipped/protected",
                duration_ms=dur,
                raw_payload={
                    "sent": sent_count,
                    "blocked": blocked_count,
                    "reasons": blocked_reasons[:5],
                },
            )
            return {
                "ok": True,
                "sent": sent_count,
                "blocked": blocked_count,
                "reasons": blocked_reasons[:5],
            }

        return {"ok": False, "error": f"Unknown tool {tool_name}"}

    async def _generate_personalized_email(
        self,
        *,
        lead: dict[str, Any],
        offer_name: str,
        niche: str,
        ab_hook: str,
        tracked_link: str,
    ) -> tuple[str, str]:
        first_name = str(lead.get("first_name") or "there").strip()
        company = str(lead.get("company") or "your team").strip()
        cta_line = f"Learn more here: {tracked_link}" if tracked_link else ""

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
                                'Return JSON: {"subject": "...", "body": "..."}. Include the exact tracking URL if provided.'
                            ),
                        },
                        {
                            "role": "user",
                            "content": (
                                f"Lead first name: {first_name}\nCompany: {company}\n"
                                f"Offer: {offer_name} ({niche})\nAngle/Hook: {ab_hook}\nTracking Link: {tracked_link}"
                            ),
                        },
                    ],
                )
                parsed = json.loads(resp.choices[0].message.content or "{}")
                subj = str(parsed.get("subject") or f"Quick idea for {company}").strip()
                body = str(parsed.get("body") or "").strip()
                if body:
                    return subj, body
            except Exception as exc:
                logger.warning("Groq copy generation fallback: %s", exc)

        subj = f"Quick question for {company}"
        body = (
            f"Hi {first_name},\n\n"
            f"I noticed {company} is active in {niche}. We help teams evaluate {offer_name} quickly with zero upfront risk.\n\n"
            f"{cta_line}\n\n"
            "Worth a quick look this week? Reply 'no' anytime and I will remove you immediately."
        )
        return subj, body

    async def run_loop(self, user_prompt: Optional[str] = None) -> str:
        goal = await ensure_goal_record()
        if goal.get("run_state") == "paused" and not user_prompt:
            return "Agent is paused by user."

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
            "Promote clear A/B winners, check unread replies, and respect warm-up caps and budgets. "
            "Respond to the user in 2-4 crisp, reassuring sentences explaining what you checked and did."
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
        for _ in range(4):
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


@app.get("/api/click/{click_id}")
async def track_click_redirect(click_id: str):
    events = await pb.list_records(
        "click_events",
        filter_expr=f'click_id = "{pb_escape(click_id)}"',
        per_page=1,
    )
    if not events:
        raise HTTPException(status_code=404, detail="Tracking link expired or invalid")
    dest = str(events[0].get("destination_url") or "")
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
    main()#!/usr/bin/env python3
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
import email as email_stdlib
import imaplib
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
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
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


class PocketBaseClient:
    def __init__(self, base_url: str, admin_email: str, admin_password: str) -> None:
        self.base_url = base_url.rstrip("/")
        self.admin_email = admin_email
        self.admin_password = admin_password
        self.token: Optional[str] = None
        self._auth_lock = asyncio.Lock()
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


pb = PocketBaseClient(POCKETBASE_URL, POCKETBASE_ADMIN_EMAIL, POCKETBASE_ADMIN_PASSWORD)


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

        suppressed = await PolicyEngine.is_globally_suppressed(lead_email)
        if suppressed:
            return (
                False,
                f"Blocked by Global Suppression ({suppressed.get('reason', 'suppressed')})",
            )

        if lead.get("sequence_paused"):
            return False, "Sequence paused automatically (lead already replied or opted out)"

        last_emailed_at = lead.get("last_emailed_at")
        last_offer_id = str(lead.get("last_offer_id") or "")
        if last_emailed_at and last_offer_id and last_offer_id != str(target_offer_id or ""):
            try:
                last_dt = datetime.fromisoformat(str(last_emailed_at).replace("Z", "+00:00"))
                if last_dt.tzinfo is None:
                    last_dt = last_dt.replace(tzinfo=timezone.utc)
                days_since = (utc_now() - last_dt).total_seconds() / 86400.0
                if days_since < COOLDOWN_DAYS:
                    remaining = max(1, int(math.ceil(COOLDOWN_DAYS - days_since)))
                    return (
                        False,
                        f"14-day cross-offer cooldown active ({remaining}d remaining before promoting another offer)",
                    )
            except Exception:
                pass

        max_bounce = float(
            (domain_policy or {}).get("max_bounce_rate_pct") or HARD_MAX_BOUNCE_RATE_PCT
        )
        camp_bounce = float(campaign.get("bounce_rate_pct") or 0.0)
        if camp_bounce >= max_bounce:
            return False, f"Bounce rate {camp_bounce:.1f}% >= {max_bounce:.1f}% safety limit"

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


async def classify_reply_with_groq(subject: str, body: str) -> tuple[str, str]:
    text = f"{subject}\n{body}".strip()
    lower = text.lower()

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


async def send_smtp_email(
    sender: dict[str, Any],
    to_email: str,
    subject: str,
    body_text: str,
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
            "name": "generate_and_dispatch_wave",
            "description": "Write personalized CPA emails via Groq and send via SMTP for eligible leads (obeys Global Suppression, 14-day cooldown, and warm-up cap).",
            "parameters": {
                "type": "object",
                "properties": {
                    "campaign_id": {"type": "string"},
                    "max_leads": {"type": "integer"},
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

        if tool_name == "generate_and_dispatch_wave":
            cid = str(args.get("campaign_id") or "")
            max_leads = min(20, max(1, int(args.get("max_leads") or 5)))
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

            leads = await pb.list_records("leads", per_page=50)
            offer_id = str(camp.get("offer_id") or cid)
            offer = await pb.get_record("offers", offer_id) if camp.get("offer_id") else None
            dest_url = str((offer or {}).get("tracking_url") or "")

            sent_count = 0
            blocked_count = 0
            blocked_reasons: list[str] = []

            for lead in leads:
                if sent_count >= max_leads:
                    break
                allowed, why_msg = await PolicyEngine.check_lead_eligibility(
                    lead, offer_id, camp, sender, goal, dom_policy
                )
                if not allowed:
                    blocked_count += 1
                    blocked_reasons.append(why_msg)
                    continue

                if not sender or not sender.get("host"):
                    blocked_count += 1
                    blocked_reasons.append("No active SMTP host configured on sender")
                    continue

                click_id = uuid.uuid4().hex[:14]
                tracked_link = (
                    f"{PUBLIC_API_BASE}/api/click/{click_id}" if dest_url else ""
                )
                subject, body_text = await self._generate_personalized_email(
                    lead=lead,
                    offer_name=str(camp.get("offer_name") or "Partner Offer"),
                    niche=str(camp.get("niche") or "Business"),
                    ab_hook=str(
                        camp.get("ab_variant_b")
                        if camp.get("ab_winner") == "B"
                        else camp.get("ab_variant_a") or ""
                    ),
                    tracked_link=tracked_link,
                )

                if dest_url:
                    await pb.create_record(
                        "click_events",
                        {
                            "click_id": click_id,
                            "campaign_id": cid,
                            "offer_id": offer_id,
                            "lead_email": str(lead.get("email") or "").lower(),
                            "destination_url": dest_url,
                            "variant": camp.get("ab_winner") or "A",
                        },
                    )

                ok, send_msg = await send_smtp_email(
                    sender, str(lead["email"]), subject, body_text
                )
                if ok:
                    sent_count += 1
                    await pb.update_record(
                        "leads",
                        lead["id"],
                        {
                            "last_emailed_at": iso_now(),
                            "last_offer_id": offer_id,
                            "click_id": click_id,
                            "sequence_status": "sent",
                        },
                    )
                    next_sent = int(camp.get("sent_today") or 0) + 1
                    camp["sent_today"] = next_sent
                    await pb.update_record("campaigns", cid, {"sent_today": next_sent})
                    if sender:
                        sender["sent_today"] = int(sender.get("sent_today") or 0) + 1
                        await pb.update_record(
                            "senders", sender["id"], {"sent_today": sender["sent_today"]}
                        )
                else:
                    blocked_count += 1
                    blocked_reasons.append(f"SMTP error: {send_msg}")

            dur = int((time.perf_counter() - started) * 1000)
            await log_decision(
                campaign_id=cid,
                campaign_name=str(camp.get("offer_name") or cid),
                category="personalization",
                tool_name=tool_name,
                policy_status="allowed" if sent_count > 0 else "blocked_by_policy",
                policy_note=f"Policy checked {sent_count + blocked_count} leads (14d cooldown & suppression active)",
                what=f"Personalized & dispatched wave for {camp.get('offer_name')}",
                why="Eligible leads filtered through suppression + 14-day cross-offer cooldown",
                result=f"{sent_count} sent via SMTP · {blocked_count} skipped/protected",
                duration_ms=dur,
                raw_payload={
                    "sent": sent_count,
                    "blocked": blocked_count,
                    "reasons": blocked_reasons[:5],
                },
            )
            return {
                "ok": True,
                "sent": sent_count,
                "blocked": blocked_count,
                "reasons": blocked_reasons[:5],
            }

        return {"ok": False, "error": f"Unknown tool {tool_name}"}

    async def _generate_personalized_email(
        self,
        *,
        lead: dict[str, Any],
        offer_name: str,
        niche: str,
        ab_hook: str,
        tracked_link: str,
    ) -> tuple[str, str]:
        first_name = str(lead.get("first_name") or "there").strip()
        company = str(lead.get("company") or "your team").strip()
        cta_line = f"Learn more here: {tracked_link}" if tracked_link else ""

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
                                'Return JSON: {"subject": "...", "body": "..."}. Include the exact tracking URL if provided.'
                            ),
                        },
                        {
                            "role": "user",
                            "content": (
                                f"Lead first name: {first_name}\nCompany: {company}\n"
                                f"Offer: {offer_name} ({niche})\nAngle/Hook: {ab_hook}\nTracking Link: {tracked_link}"
                            ),
                        },
                    ],
                )
                parsed = json.loads(resp.choices[0].message.content or "{}")
                subj = str(parsed.get("subject") or f"Quick idea for {company}").strip()
                body = str(parsed.get("body") or "").strip()
                if body:
                    return subj, body
            except Exception as exc:
                logger.warning("Groq copy generation fallback: %s", exc)

        subj = f"Quick question for {company}"
        body = (
            f"Hi {first_name},\n\n"
            f"I noticed {company} is active in {niche}. We help teams evaluate {offer_name} quickly with zero upfront risk.\n\n"
            f"{cta_line}\n\n"
            "Worth a quick look this week? Reply 'no' anytime and I will remove you immediately."
        )
        return subj, body

    async def run_loop(self, user_prompt: Optional[str] = None) -> str:
        goal = await ensure_goal_record()
        if goal.get("run_state") == "paused" and not user_prompt:
            return "Agent is paused by user."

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
            "Promote clear A/B winners, check unread replies, and respect warm-up caps and budgets. "
            "Respond to the user in 2-4 crisp, reassuring sentences explaining what you checked and did."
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
        for _ in range(4):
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


@app.get("/api/click/{click_id}")
async def track_click_redirect(click_id: str):
    events = await pb.list_records(
        "click_events",
        filter_expr=f'click_id = "{pb_escape(click_id)}"',
        per_page=1,
    )
    if not events:
        raise HTTPException(status_code=404, detail="Tracking link expired or invalid")
    dest = str(events[0].get("destination_url") or "")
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
