import asyncio
import base64
import csv
import email as email_stdlib
import hashlib
import html as html_stdlib
import imaplib
import io
import ipaddress
import json
import logging
import math
import os
import re
import ssl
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
from cryptography.fernet import Fernet, InvalidToken
from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, Query, Request, UploadFile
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
SENDER_ENCRYPTION_KEY = os.getenv("SENDER_ENCRYPTION_KEY", "").strip()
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
_FERNET_PREFIX = "fernet::"
_fernet_warning_logged = False


def _get_fernet() -> Optional[Fernet]:
    global _fernet_warning_logged
    raw_key = os.getenv("SENDER_ENCRYPTION_KEY", "").strip() or SENDER_ENCRYPTION_KEY
    if not raw_key:
        if not _fernet_warning_logged:
            logger.warning(
                "SENDER_ENCRYPTION_KEY is not set; SMTP/IMAP passwords will be stored without encryption until configured."
            )
            _fernet_warning_logged = True
        return None
    try:
        return Fernet(raw_key.encode("utf-8"))
    except Exception:
        derived = base64.urlsafe_b64encode(hashlib.sha256(raw_key.encode("utf-8")).digest())
        return Fernet(derived)


def _encrypt_secret(raw: str) -> str:
    cleaned = str(raw or "").strip()
    if not cleaned:
        return ""
    if cleaned.startswith(_FERNET_PREFIX):
        return cleaned
    f = _get_fernet()
    if f is None:
        return cleaned
    token = f.encrypt(cleaned.encode("utf-8")).decode("utf-8")
    return f"{_FERNET_PREFIX}{token}"


def _decrypt_secret(stored: str) -> str:
    val = str(stored or "").strip()
    if not val:
        return ""
    if not val.startswith(_FERNET_PREFIX):
        return val
    f = _get_fernet()
    if f is None:
        return ""
    token = val[len(_FERNET_PREFIX) :]
    try:
        return f.decrypt(token.encode("utf-8")).decode("utf-8")
    except InvalidToken:
        logger.warning("Failed to decrypt sender secret with current SENDER_ENCRYPTION_KEY")
        return ""
    except Exception:
        return ""


def _sanitize_sender(sender: dict[str, Any]) -> dict[str, Any]:
    out = dict(sender)
    raw_pw = str(out.get("password") or "").strip()
    out["has_password"] = bool(raw_pw)
    out["password"] = ""
    out["effective_daily_limit"] = calc_effective_daily_limit(out)
    return out


_COUNTRY_ALIAS_MAP = {
    "US": "US",
    "USA": "US",
    "UNITED STATES": "US",
    "UNITED STATES OF AMERICA": "US",
    "CA": "CA",
    "CAN": "CA",
    "CANADA": "CA",
    "UK": "UK",
    "GB": "UK",
    "GBR": "UK",
    "UNITED KINGDOM": "UK",
    "ENGLAND": "UK",
    "AU": "AU",
    "AUS": "AU",
    "AUSTRALIA": "AU",
    "IE": "IE",
    "IRL": "IE",
    "IRELAND": "IE",
    "NZ": "NZ",
    "NZL": "NZ",
    "NEW ZEALAND": "NZ",
}


def _normalize_country_code(raw: Any) -> str:
    cleaned = re.sub(r"[^A-Z0-9\s]", " ", str(raw or "").strip().upper())
    cleaned = " ".join(cleaned.split())
    if not cleaned:
        return ""
    if cleaned in _COUNTRY_ALIAS_MAP:
        return _COUNTRY_ALIAS_MAP[cleaned]
    return cleaned


def _normalize_country_tokens(raw: Any) -> set[str]:
    text = str(raw or "").strip()
    if not text:
        return set()
    parts = re.split(r"[,;/|]+", text)
    codes: set[str] = set()
    for part in parts:
        code = _normalize_country_code(part)
        if code:
            codes.add(code)
    return codes


def _lead_matches_locations(lead_country: str, allowed_locations: str) -> bool:
    allowed = _normalize_country_tokens(allowed_locations)
    if not allowed or "GLOBAL" in allowed or "ALL" in allowed or "WORLDWIDE" in allowed:
        return True
    lead_code = _normalize_country_code(lead_country)
    if not lead_code:
        return True
    return lead_code in allowed


def _is_valid_public_domain(domain: str) -> bool:
    clean = str(domain or "").strip().lower().rstrip(".")
    if not clean or len(clean) > 253 or "." not in clean:
        return False
    if clean in ("localhost", "localhost.localdomain") or clean.endswith(
        (".local", ".internal", ".lan", ".arpa")
    ):
        return False
    try:
        ipaddress.ip_address(clean)
        return False
    except ValueError:
        pass
    labels = clean.split(".")
    if len(labels) < 2 or len(labels[-1]) < 2:
        return False
    for lbl in labels:
        if not lbl or len(lbl) > 63:
            return False
        if not re.fullmatch(r"[a-z0-9](?:[a-z0-9-]*[a-z0-9])?", lbl):
            return False
    return True


async def _query_doh_txt(domain: str) -> list[str]:
    if not _is_valid_public_domain(domain):
        return []
    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            resp = await client.get(
                "https://cloudflare-dns.com/dns-query",
                params={"name": domain, "type": "TXT"},
                headers={"Accept": "application/dns-json"},
            )
            if resp.status_code != 200:
                return []
            data = resp.json()
            answers = data.get("Answer") if isinstance(data, dict) else []
            out: list[str] = []
            for ans in answers or []:
                if isinstance(ans, dict) and ans.get("type") == 16:
                    raw = str(ans.get("data") or "").strip()
                    raw = raw.strip('"').replace('" "', "")
                    if raw:
                        out.append(raw)
            return out
    except Exception as exc:
        logger.debug("DoH TXT lookup skipped for %s: %s", domain, exc)
        return []


async def _check_domain_dns_auth(domain: str) -> dict[str, Any]:
    clean_dom = str(domain or "").strip().lower().rstrip(".")
    if not _is_valid_public_domain(clean_dom):
        return {
            "domain": clean_dom,
            "valid_hostname": False,
            "spf": {"valid": False, "record": "", "detail": "Invalid or private domain hostname"},
            "dkim": {"valid": False, "selector": "", "record": "", "detail": "Invalid domain"},
            "dmarc": {"valid": False, "record": "", "detail": "Invalid domain"},
            "all_ready": False,
            "checked_at": iso_now(),
        }

    selectors = ("default", "google", "selector1", "kumo", "mail")
    spf_task = _query_doh_txt(clean_dom)
    dmarc_task = _query_doh_txt(f"_dmarc.{clean_dom}")
    dkim_tasks = [_query_doh_txt(f"{sel}._domainkey.{clean_dom}") for sel in selectors]
    results = await asyncio.gather(spf_task, dmarc_task, *dkim_tasks, return_exceptions=True)

    spf_txts = results[0] if isinstance(results[0], list) else []
    dmarc_txts = results[1] if isinstance(results[1], list) else []
    spf_rec = next((t for t in spf_txts if "v=spf1" in t.lower()), "")
    dmarc_rec = next((t for t in dmarc_txts if "v=dmarc1" in t.lower()), "")

    dkim_rec = ""
    dkim_selector = ""
    for sel, res in zip(selectors, results[2:]):
        txts = res if isinstance(res, list) else []
        match = next(
            (t for t in txts if "v=dkim1" in t.lower() or "k=rsa" in t.lower() or "p=" in t.lower()),
            "",
        )
        if match:
            dkim_rec = match
            dkim_selector = sel
            break

    spf_valid = bool(spf_rec)
    dkim_valid = bool(dkim_rec)
    dmarc_valid = bool(dmarc_rec)

    return {
        "domain": clean_dom,
        "valid_hostname": True,
        "spf": {
            "valid": spf_valid,
            "record": spf_rec[:220],
            "detail": "SPF v=spf1 record detected" if spf_valid else "Missing TXT v=spf1 record",
        },
        "dkim": {
            "valid": dkim_valid,
            "selector": dkim_selector,
            "record": dkim_rec[:220],
            "detail": (
                f"DKIM found on selector '{dkim_selector}'"
                if dkim_valid
                else "No DKIM TXT found on default/google/selector1/kumo/mail"
            ),
        },
        "dmarc": {
            "valid": dmarc_valid,
            "record": dmarc_rec[:220],
            "detail": "DMARC v=DMARC1 policy detected" if dmarc_valid else "Missing _dmarc TXT policy",
        },
        "all_ready": spf_valid and dkim_valid and dmarc_valid,
        "checked_at": iso_now(),
    }


async def _get_app_settings() -> dict[str, Any]:
    try:
        items = await pb.list_records("app_settings", per_page=1)
        return items[0] if items else {}
    except Exception:
        return {}


def _resolve_public_api_base(settings: Optional[dict[str, Any]] = None) -> str:
    raw = str((settings or {}).get("public_api_base") or "").strip().rstrip("/")
    if raw.startswith("http://") or raw.startswith("https://"):
        return raw
    return PUBLIC_API_BASE


def _build_tracked_link(click_id: str, settings: Optional[dict[str, Any]] = None) -> str:
    clean_id = str(click_id or "").strip()
    if not clean_id:
        return ""
    bridge_raw = str((settings or {}).get("bridge_page_domain") or "").strip()
    if bridge_raw:
        host = bridge_raw.replace("https://", "").replace("http://", "").split("/", 1)[0].strip().rstrip("/")
        if host:
            return f"https://{host}/go/{clean_id}"
    return f"{_resolve_public_api_base(settings)}/api/click/{clean_id}"


def _build_compliance_footer(click_id: str, settings: Optional[dict[str, Any]] = None) -> str:
    parts: list[str] = []
    comp = str((settings or {}).get("company_name") or "").strip()
    addr = str((settings or {}).get("physical_address") or "").strip()
    if comp and addr:
        parts.append(f"{comp} · {addr}")
    elif addr:
        parts.append(addr)
    elif comp:
        parts.append(comp)
    clean_click_id = str(click_id or "").strip()
    if clean_click_id:
        base = _resolve_public_api_base(settings)
        parts.append(
            f"To stop receiving these emails, unsubscribe here: {base}/api/unsubscribe/{clean_click_id}"
        )
    return "\n".join(parts)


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


def _validate_safe_http_url(url: str, *, allow_empty: bool = False) -> str:
    cleaned = str(url or "").strip()
    if not cleaned:
        if allow_empty:
            return ""
        raise HTTPException(status_code=400, detail="URL is required and must start with http:// or https://")
    parsed = urlparse(cleaned)
    if parsed.scheme.lower() not in ("http", "https") or not parsed.netloc:
        raise HTTPException(status_code=400, detail="URL must start with http:// or https://")
    return cleaned


def _safe_json_object(raw: Optional[str]) -> dict[str, Any]:
    text = str(raw or "").strip()
    if not text:
        return {}
    if text.startswith("```"):
        lines = text.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        text = "\n".join(lines).strip()
    try:
        parsed = json.loads(text)
        return parsed if isinstance(parsed, dict) else {}
    except Exception:
        start = text.find("{")
        end = text.rfind("}")
        if start != -1 and end > start:
            try:
                parsed = json.loads(text[start : end + 1])
                return parsed if isinstance(parsed, dict) else {}
            except Exception:
                return {}
        return {}


async def _resolve_campaign_filter(clean_cid: str) -> str:
    if not clean_cid or clean_cid.lower() == "all":
        return ""
    matched_ids: list[str] = [clean_cid]
    if clean_cid.startswith("job_"):
        camps = await pb.list_records(
            "campaigns",
            filter_expr=f'job_id = "{pb_escape(clean_cid)}"',
            per_page=50,
        )
        for rec in camps:
            rid = str(rec.get("id") or "").strip()
            if rid and rid not in matched_ids:
                matched_ids.append(rid)
    if len(matched_ids) == 1:
        return f'campaign_id = "{pb_escape(matched_ids[0])}"'
    return "(" + " || ".join(f'campaign_id = "{pb_escape(cid)}"' for cid in matched_ids) + ")"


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
        if resp.status_code == 400 and sort:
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
            if resp.status_code == 400 and sort:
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

    async def _ensure_base_collection(
        self, collection_name: str, specs: list[tuple[str, str, bool]]
    ) -> bool:
        existing = await self._get_collection_meta(collection_name)
        if existing is not None:
            return await self._ensure_collection_fields(collection_name, specs)

        ref = await self._get_collection_meta("leads")
        fields_key = (
            "fields"
            if not ref or ("fields" in ref and isinstance(ref["fields"], list))
            else "schema"
        )
        built = [
            (
                {"name": n, "type": t, "required": r}
                if fields_key == "fields"
                else {"name": n, "type": t, "required": r, "options": {}}
            )
            for n, t, r in specs
        ]
        payload = {
            "name": collection_name,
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
            logger.info("Created PocketBase '%s' collection.", collection_name)
            return True
        logger.warning(
            "Could not create PocketBase '%s' collection (%s): %s",
            collection_name,
            resp.status_code,
            resp.text,
        )
        return False

    async def _ensure_rotation_pools_collection(self) -> bool:
        return await self._ensure_base_collection(
            "rotation_pools",
            [
                ("name", "text", True),
                ("strategy", "text", False),
                ("sender_ids", "json", False),
                ("active", "bool", False),
                ("last_sender_index", "number", False),
                ("total_sent", "number", False),
            ],
        )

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
                        ("country", "text", False),
                        ("consent_source", "text", False),
                        ("smart_tags", "json", False),
                    ],
                )
                await self._ensure_collection_fields(
                    "agent_goals",
                    [("autopilot_interval_minutes", "number", False)],
                )
                await self._ensure_collection_fields(
                    "agent_messages",
                    [
                        ("timestamp", "text", False),
                        ("timestamp_label", "text", False),
                    ],
                )
                await self._ensure_collection_fields(
                    "click_events",
                    [
                        ("experiment_id", "text", False),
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
                        ("sender_id", "text", False),
                        ("sender_label", "text", False),
                        ("sender_email", "text", False),
                        ("status_reason", "text", False),
                        ("optimal_send_window", "text", False),
                        ("ab_variant_a", "text", False),
                        ("ab_variant_b", "text", False),
                        ("ab_winner", "text", False),
                        ("ab_ctr_a", "number", False),
                        ("ab_ctr_b", "number", False),
                        ("ab_open_a", "number", False),
                        ("ab_open_b", "number", False),
                        ("ab_sample_size", "number", False),
                        ("ab_min_sample", "number", False),
                        ("bounce_rate_pct", "number", False),
                        ("job_id", "text", False),
                        ("day", "number", False),
                        ("total_target", "number", False),
                        ("failed_count", "number", False),
                        ("dispatch_status", "text", False),
                        ("current_step", "text", False),
                        ("smart_tags", "json", False),
                        ("avg_intent_score", "number", False),
                        ("experiment_id", "text", False),
                        ("trigger_mode", "text", False),
                        ("seed_emails", "json", False),
                    ],
                )
                await self._ensure_collection_fields(
                    "senders",
                    [
                        ("imap_host", "text", False),
                        ("imap_port", "number", False),
                        ("warmup_enabled", "bool", False),
                        ("warmup_started_at", "text", False),
                        ("starting_daily_limit", "number", False),
                        ("daily_ramp_percentage", "number", False),
                        ("ramp_mode", "text", False),
                        ("daily_step_increment", "number", False),
                        ("ramp_interval_days", "number", False),
                        ("min_delay_seconds", "number", False),
                        ("max_delay_seconds", "number", False),
                        ("send_window_start", "text", False),
                        ("send_window_end", "text", False),
                        ("active_days", "json", False),
                        ("allow_self_signed_tls", "bool", False),
                    ],
                )
                await self._ensure_collection_fields(
                    "domain_policies",
                    [
                        ("max_bounce_rate_pct", "number", False),
                        ("max_complaint_rate_pct", "number", False),
                        ("domain_daily_ceiling", "number", False),
                        ("auto_pause_on_bounce", "bool", False),
                        ("throttle_on_soft_bounce", "bool", False),
                        ("require_dkim_spf_ready", "bool", False),
                        ("require_dns_auth", "bool", False),
                        ("updated_at", "text", False),
                    ],
                )
                await self._ensure_collection_fields(
                    "offers",
                    [
                        ("name", "text", False),
                        ("niche", "text", False),
                        ("tracking_url", "text", False),
                        ("cpa_payout_usd", "number", False),
                        ("url", "text", False),
                        ("landing_funnel_url", "text", False),
                        ("payout", "number", False),
                        ("landing_conv_rate", "number", False),
                        ("upsell_payout", "number", False),
                        ("lead_magnet", "text", False),
                        ("warmup_questions", "text", False),
                        ("subject_a", "text", False),
                        ("subject_b", "text", False),
                        ("network", "text", False),
                        ("offer_type", "text", False),
                        ("allowed_locations", "text", False),
                        ("daily_cap", "number", False),
                        ("network_epc", "number", False),
                        ("conversion_rate_pct", "number", False),
                        ("status", "text", False),
                        ("description", "text", False),
                        ("offer_id_external", "text", False),
                    ],
                )
                await self._ensure_rotation_pools_collection()
                await self._ensure_base_collection(
                    "app_settings",
                    [
                        ("company_name", "text", False),
                        ("physical_address", "text", False),
                        ("bridge_page_domain", "text", False),
                        ("public_api_base", "text", False),
                        ("smtp", "json", False),
                        ("api_keys", "json", False),
                    ],
                )
                await self._ensure_base_collection(
                    "segment_promotions",
                    [
                        ("lead_id", "text", False),
                        ("lead_email", "text", True),
                        ("from_segment", "text", False),
                        ("to_segment", "text", False),
                        ("reason", "text", False),
                        ("triggered_by", "text", False),
                        ("created_at", "text", False),
                    ],
                )
                await self._ensure_base_collection(
                    "pipeline_jobs",
                    [
                        ("job_id", "text", True),
                        ("file_id", "text", False),
                        ("offer_id", "text", False),
                        ("status", "text", False),
                        ("progress", "number", False),
                        ("current_step", "text", False),
                        ("current_step_index", "number", False),
                        ("leads_in", "number", False),
                        ("leads_kept", "number", False),
                        ("leads_removed", "number", False),
                        ("keywords_found", "number", False),
                        ("email_count", "number", False),
                        ("rows_json", "json", False),
                        ("error", "text", False),
                    ],
                )
                await self._ensure_base_collection(
                    "experiments",
                    [
                        ("name", "text", True),
                        ("offer_id", "text", False),
                        ("subject_a", "text", False),
                        ("subject_b", "text", False),
                        ("split_ratio", "number", False),
                        ("active", "bool", False),
                        ("sent_a", "number", False),
                        ("sent_b", "number", False),
                        ("opens_a", "number", False),
                        ("opens_b", "number", False),
                        ("clicks_a", "number", False),
                        ("clicks_b", "number", False),
                        ("auto_declare_enabled", "bool", False),
                        ("winner_metric", "text", False),
                        ("evaluation_hours", "number", False),
                        ("min_sample_sends", "number", False),
                        ("winner_variant", "text", False),
                        ("winner_declared_at", "text", False),
                        ("winner_reason", "text", False),
                        ("element_clicks_a", "json", False),
                        ("element_clicks_b", "json", False),
                    ],
                )
                await self._ensure_base_collection(
                    "seed_lists",
                    [
                        ("name", "text", True),
                        ("emails", "json", False),
                        ("active", "bool", False),
                        ("auto_cc", "bool", False),
                        ("total_seeded", "number", False),
                        ("last_seeded_at", "text", False),
                    ],
                )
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
        offer: Optional[dict[str, Any]] = None,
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
            "unsubscribed",
            "replied_not_interested",
            "replied_bounce",
        ):
            return False, f"Sequence halted ({raw_seq_status or 'paused'})"

        # 2b. Geo-Compliance Gate (lead.country vs offer.allowed_locations)
        if offer:
            allowed_locs = str(offer.get("allowed_locations") or "").strip()
            lead_country = str(lead.get("country") or "").strip()
            if allowed_locs and lead_country and not _lead_matches_locations(lead_country, allowed_locs):
                return (
                    False,
                    f"Geo-compliance blocked: lead country '{lead_country}' outside allowed locations ({allowed_locs})",
                )

            # 2c. Consent Gate (block Cold leads from SOI / opt-in only offers)
            consent_src = str(lead.get("consent_source") or "B2B").strip().lower()
            offer_type = str(offer.get("offer_type") or "").strip().upper()
            offer_desc = str(offer.get("description") or "").lower()
            if consent_src == "cold" and (
                offer_type == "SOI"
                or "opt-in only" in offer_desc
                or "opt in only" in offer_desc
            ):
                return (
                    False,
                    "Consent gate blocked: Cold leads cannot receive SOI / opt-in-only offers",
                )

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
    hhmm = format_hhmm()
    payload = {
        "role": role,
        "text": text,
        "timestamp": hhmm,
        "timestamp_label": hhmm,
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
        offers_raw,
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
        pb.list_records("offers", per_page=100),
    )

    senders_by_id = {s["id"]: s for s in senders_raw if "id" in s}
    offers_by_id = {o["id"]: o for o in offers_raw if "id" in o}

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
        linked_offer = offers_by_id.get(str(c.get("offer_id") or ""))
        cpa_payout = float(
            c.get("cpa_payout_usd")
            or (linked_offer.get("payout") or linked_offer.get("cpa_payout_usd") if linked_offer else 0.0)
            or 0.0
        )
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
            parsed = _safe_json_object(resp.choices[0].message.content)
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

    if any(
        kw in lower
        for kw in (
            "undeliverable",
            "delivery status notification",
            "mail delivery failed",
            "returned mail",
            "failure notice",
            "mailer-daemon",
            "address rejected",
            "user unknown",
            "mailbox unavailable",
            "550 ",
        )
    ):
        return "bounce", "Suppressed bounced address and auto-paused sequence."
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


def _extract_email_token(raw: str) -> str:
    _, addr = email_stdlib.utils.parseaddr(raw)
    candidate = (addr or raw).strip().strip("<>\"'(),;:")
    if "@" in candidate and "." in candidate.split("@", 1)[-1] and " " not in candidate:
        return candidate.lower()
    for part in raw.replace("<", " ").replace(">", " ").replace(";", " ").split():
        cleaned = part.strip(".,\"'():[]")
        if "@" in cleaned and "." in cleaned.split("@", 1)[-1]:
            return cleaned.lower()
    return ""


def _extract_dsn_bounced_email(parsed_msg: Any, body_text: str) -> str:
    for part in parsed_msg.walk() if parsed_msg.is_multipart() else [parsed_msg]:
        ctype = (part.get_content_type() or "").lower()
        if ctype in ("message/delivery-status", "message/rfc822", "text/rfc822-headers", "text/plain"):
            payload = part.get_payload(decode=True)
            chunk = payload.decode(errors="ignore") if isinstance(payload, bytes) else str(part.get_payload() or "")
            for line in chunk.splitlines():
                low = line.lower().strip()
                for prefix in ("final-recipient:", "original-recipient:", "x-failed-recipients:"):
                    if low.startswith(prefix):
                        found = _extract_email_token(line.split(":", 1)[-1])
                        if found and "mailer-daemon" not in found and "postmaster" not in found:
                            return found
    for line in (body_text or "").splitlines():
        low = line.lower().strip()
        if any(tok in low for tok in ("final-recipient:", "original-recipient:", "x-failed-recipients:", "failed to deliver to", "could not be delivered to")):
            found = _extract_email_token(line)
            if found and "mailer-daemon" not in found and "postmaster" not in found:
                return found
    return ""


def _sync_fetch_imap_unseen(
    host: str,
    port: int,
    username: str,
    password: str,
    limit: int = 10,
    allow_self_signed: bool = False,
) -> list[dict[str, str]]:
    fetched: list[dict[str, str]] = []
    tls_ctx = ssl.create_default_context()
    if allow_self_signed or _is_self_hosted_smtp_host(host):
        tls_ctx.check_hostname = False
        tls_ctx.verify_mode = ssl.CERT_NONE

    if int(port) == 143:
        mail = imaplib.IMAP4(host, port)
        try:
            mail.starttls(ssl_context=tls_ctx)
        except Exception:
            pass
    else:
        mail = imaplib.IMAP4_SSL(host, port, ssl_context=tls_ctx)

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
            from_hdr = email_stdlib.utils.parseaddr(parsed.get("From", ""))[1].strip().lower()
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

            is_dsn_sender = any(k in from_hdr for k in ("mailer-daemon", "postmaster"))
            is_dsn_subj = any(
                k in subject.lower()
                for k in ("undeliverable", "delivery status notification", "returned mail", "failure notice", "mail delivery failed")
            )
            effective_email = from_hdr
            if is_dsn_sender or is_dsn_subj:
                bounced_target = _extract_dsn_bounced_email(parsed, body)
                if bounced_target:
                    effective_email = bounced_target

            if effective_email:
                fetched.append(
                    {
                        "lead_email": effective_email,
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


async def poll_inboxes_detailed(sender_id: str = "") -> dict[str, Any]:
    senders = await pb.list_records("senders", per_page=50)
    clean_sid = str(sender_id or "").strip()
    if clean_sid:
        matched = [s for s in senders if str(s.get("id") or "") == clean_sid]
        if matched:
            senders = matched
        else:
            return {
                "processed": 0,
                "scanned_inboxes": 0,
                "errors": [f"Sender '{clean_sid}' not found"],
            }

    processed_count = 0
    scanned_inboxes = 0
    errors: list[str] = []

    for sender in senders:
        imap_host = str(sender.get("imap_host") or "").strip()
        if not imap_host:
            smtp_host = str(sender.get("host") or "").strip()
            if smtp_host.startswith("smtp."):
                imap_host = "imap." + smtp_host[5:]
            elif _is_self_hosted_smtp_host(smtp_host):
                imap_host = smtp_host
        username = str(sender.get("username") or sender.get("from_email") or "").strip()
        password = _decrypt_secret(str(sender.get("password") or "").strip())
        label = str(sender.get("label") or sender.get("from_email") or imap_host or "Sender")
        if not imap_host or not username or not password:
            if clean_sid:
                errors.append(f"{label}: IMAP host/credentials not configured for inbound inbox scanning")
            continue
        imap_port = int(sender.get("imap_port") or 993)
        allow_self_signed = bool(sender.get("allow_self_signed_tls"))
        scanned_inboxes += 1
        try:
            messages = await asyncio.to_thread(
                _sync_fetch_imap_unseen,
                imap_host,
                imap_port,
                username,
                password,
                10,
                allow_self_signed,
            )
            for m in messages:
                await process_inbound_reply(
                    lead_email=m["lead_email"],
                    subject=m["subject"],
                    body_snippet=m["body"],
                )
                processed_count += 1
        except Exception as exc:
            err_msg = f"{label} ({imap_host}:{imap_port}): {exc}"
            errors.append(err_msg)
            logger.warning("IMAP poll skipped for %s (%s): %s", username, imap_host, exc)

    return {
        "processed": processed_count,
        "scanned_inboxes": scanned_inboxes,
        "errors": errors,
    }


async def poll_all_inboxes_for_replies() -> int:
    res = await poll_inboxes_detailed()
    return int(res["processed"])


# ---------------------------------------------------------------------------
# Real Email Dispatch (aiosmtplib + Click Tracking)
# ---------------------------------------------------------------------------
def _is_self_hosted_smtp_host(host: str) -> bool:
    clean = host.strip().strip("[]").lower()
    if not clean:
        return False
    try:
        ipaddress.ip_address(clean)
        return True
    except ValueError:
        pass
    if clean in ("localhost", "localhost.localdomain"):
        return True
    if "." not in clean or clean.endswith((".local", ".internal", ".lan")):
        return True
    return False


async def send_smtp_email(
    sender: dict[str, Any],
    to_email: str,
    subject: str,
    body_text: str,
    html_body: Optional[str] = None,
    click_id: str = "",
) -> tuple[bool, str]:
    host = str(sender.get("host") or "").strip()
    port = int(sender.get("port") or 587)
    username = str(sender.get("username") or "").strip()
    password = _decrypt_secret(str(sender.get("password") or "").strip())
    from_email = str(sender.get("from_email") or username).strip()
    from_name = str(sender.get("from_name") or sender.get("label") or "").strip()

    if not host or not from_email:
        return False, "Sender SMTP host or from_email missing"

    msg = EmailMessage()
    msg["From"] = f"{from_name} <{from_email}>" if from_name else from_email
    msg["To"] = to_email
    msg["Subject"] = subject
    clean_click_id = str(click_id or "").strip()
    if clean_click_id:
        app_settings = await _get_app_settings()
        unsub_url = f"{_resolve_public_api_base(app_settings)}/api/unsubscribe/{clean_click_id}"
        msg["List-Unsubscribe"] = f"<{unsub_url}>"
        msg["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click"
    msg.set_content(body_text)
    if html_body:
        msg.add_alternative(html_body, subtype="html")

    allow_self_signed = bool(sender.get("allow_self_signed_tls")) or _is_self_hosted_smtp_host(host)
    tls_ctx = ssl.create_default_context()
    if allow_self_signed:
        tls_ctx.check_hostname = False
        tls_ctx.verify_mode = ssl.CERT_NONE

    use_tls = port == 465
    start_tls = not use_tls
    try:
        await aiosmtplib.send(
            msg,
            hostname=host,
            port=port,
            username=username or None,
            password=password or None,
            use_tls=use_tls,
            start_tls=start_tls,
            tls_context=tls_ctx,
            timeout=20,
        )
        return True, "Sent via SMTP"
    except Exception as exc:
        err_text = str(exc)
        if (
            port in (25, 2525)
            and start_tls
            and allow_self_signed
            and "STARTTLS" in err_text.upper()
        ):
            try:
                await aiosmtplib.send(
                    msg,
                    hostname=host,
                    port=port,
                    username=username or None,
                    password=password or None,
                    use_tls=False,
                    start_tls=False,
                    tls_context=tls_ctx,
                    timeout=20,
                )
                return True, "Sent via SMTP"
            except Exception as inner_exc:
                err_text = str(inner_exc)
        if "CERTIFICATE_VERIFY_FAILED" in err_text and not allow_self_signed:
            return (
                False,
                f"TLS certificate verification failed for {host}. Enable 'Allow self-signed TLS' on this sender in Senders & Warm-Up if using a local/self-hosted MTA.",
            )
        return False, err_text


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
                parsed = _safe_json_object(resp.choices[0].message.content)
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
                parsed = _safe_json_object(resp.choices[0].message.content)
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
                parsed = _safe_json_object(resp.choices[0].message.content)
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
            app_settings = await _get_app_settings()
            dest_url = str(
                (offer or {}).get("tracking_url")
                or (offer or {}).get("landing_funnel_url")
                or (offer or {}).get("url")
                or ""
            )
            offer_name = str(camp.get("offer_name") or (offer or {}).get("name") or "Partner Offer")
            offer_niche = str(camp.get("niche") or (offer or {}).get("niche") or "General")

            # Resolve A/B experiment & 50/50 split config
            exp_id = str(camp.get("experiment_id") or "").strip()
            exp_rec: Optional[dict[str, Any]] = None
            if exp_id:
                exp_rec = await pb.get_record("experiments", exp_id)
            if exp_rec is None and offer_id:
                exps = await pb.list_records(
                    "experiments",
                    filter_expr=f'offer_id = "{pb_escape(offer_id)}"',
                    sort="-created",
                    per_page=10,
                )
                exp_rec = next((e for e in exps if e.get("active") is not False), None)
                if exp_rec and not exp_id:
                    exp_id = str(exp_rec.get("id") or "")

            winner_raw = str(
                (exp_rec or {}).get("winner_variant") or camp.get("ab_winner") or ""
            ).strip().upper()
            locked_winner = winner_raw if winner_raw in ("A", "B") else ""
            try:
                split_ratio = float(
                    (exp_rec or {}).get("split_ratio")
                    if (exp_rec or {}).get("split_ratio") is not None
                    else 0.5
                )
            except Exception:
                split_ratio = 0.5
            split_ratio = max(0.05, min(0.95, split_ratio))

            subj_tpl_a = str(
                (exp_rec or {}).get("subject_a")
                or camp.get("ab_variant_a")
                or (offer or {}).get("subject_a")
                or ""
            ).strip()
            subj_tpl_b = str(
                (exp_rec or {}).get("subject_b")
                or camp.get("ab_variant_b")
                or (offer or {}).get("subject_b")
                or ""
            ).strip()

            sent_count = 0
            sent_a_inc = 0
            sent_b_inc = 0
            blocked_count = 0
            skipped_low_relevance = 0
            blocked_reasons: list[str] = []
            prev_domain = ""
            domain_last_step: dict[str, int] = {}
            rotations_used: list[str] = []
            ab_cursor = int(camp.get("sent_today") or 0)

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

                # Deterministic Guardrails FIRST (Global Suppression, geo, consent, cadence, cooldown, bounce, warm-up caps)
                allowed, why_msg = await PolicyEngine.check_lead_eligibility(
                    lead, offer_id, camp, chosen_sender, goal, dom_policy, offer=offer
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

                # Determine A/B variant deterministically (50/50 or split_ratio when Testing)
                if locked_winner in ("A", "B"):
                    variant: Literal["A", "B"] = "A" if locked_winner == "A" else "B"
                elif abs(split_ratio - 0.5) < 0.01:
                    variant = "A" if (ab_cursor % 2 == 0) else "B"
                else:
                    variant = "A" if ((ab_cursor % 10) / 10.0) < split_ratio else "B"

                raw_subj_tpl = subj_tpl_b if (variant == "B" and subj_tpl_b) else (subj_tpl_a or subj_tpl_b)
                ab_hook = raw_subj_tpl or str(camp.get("ab_variant_a") or "")
                lead_city = str(lead.get("city") or "").strip() or "your area"
                rendered_locked_subject = (
                    raw_subj_tpl.replace("{{first_name}}", inferred_first or "there")
                    .replace("{{company}}", inferred_company or "your team")
                    .replace("{{city}}", lead_city)
                    .strip()
                    if raw_subj_tpl
                    else ""
                )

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
                tracked_link = _build_tracked_link(click_id, app_settings) if dest_url else ""
                pixel_url = f"{_resolve_public_api_base(app_settings)}/api/open/{click_id}"
                compliance_footer = _build_compliance_footer(click_id, app_settings)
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
                    click_id=click_id,
                    locked_subject=rendered_locked_subject,
                    compliance_footer=compliance_footer,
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
                    click_id=click_id,
                )
                if ok:
                    sent_count += 1
                    ab_cursor += 1
                    if variant == "A":
                        sent_a_inc += 1
                    else:
                        sent_b_inc += 1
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
                            "experiment_id": exp_id,
                            "lead_email": lead_email_clean,
                            "destination_url": dest_url,
                            "variant": variant,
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
            if exp_rec and exp_id and (sent_a_inc > 0 or sent_b_inc > 0):
                await pb.update_record(
                    "experiments",
                    exp_id,
                    {
                        "sent_a": int(exp_rec.get("sent_a") or 0) + sent_a_inc,
                        "sent_b": int(exp_rec.get("sent_b") or 0) + sent_b_inc,
                    },
                )
            if sent_count > 0:
                await _sync_campaign_and_experiment_engagement(cid, exp_id)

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
                    f"Pipeline + Multi-Touch ({max_sequence_steps} steps) + A/B ({sent_a_inc}A/{sent_b_inc}B) + Pool Rotation ({pool_strategy}, {unique_inboxes} inboxes)"
                ),
                what=f"Dispatched AI-personalized wave for {offer_name}",
                why="Executed Infer Context -> Check Relevance -> Buyer-Stage Sequence Copy across rotated SMTP senders",
                result=f"{sent_count} sent ({sent_a_inc}A/{sent_b_inc}B) across {max(1, unique_inboxes)} inbox(es) · {skipped_low_relevance} skipped · {policy_blocked} blocked",
                duration_ms=dur,
                raw_payload={
                    "sent": sent_count,
                    "sent_a": sent_a_inc,
                    "sent_b": sent_b_inc,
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
                "sent_a": sent_a_inc,
                "sent_b": sent_b_inc,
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
        click_id: str = "",
        locked_subject: str = "",
        compliance_footer: str = "",
    ) -> tuple[str, str]:
        fn = first_name or "there"
        comp = company_name or "your team"
        niche_label = business_niche or offer_niche or "local services"
        cta_line = f"Learn more here: {tracked_link}" if tracked_link else ""
        clean_click_id = str(click_id or "").strip()
        footer_text = str(compliance_footer or "").strip()
        if not footer_text and clean_click_id:
            footer_text = _build_compliance_footer(clean_click_id, await _get_app_settings())
        forced_subject = str(locked_subject or "").strip()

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
                parsed = _safe_json_object(resp.choices[0].message.content)
                subj = forced_subject or str(parsed.get("subject") or f"Quick idea for {comp}").strip()
                body = str(parsed.get("body") or "").strip()
                if body:
                    if footer_text and (
                        not clean_click_id or f"/api/unsubscribe/{clean_click_id}" not in body
                    ):
                        body = f"{body.rstrip()}\n\n{footer_text}"
                    return subj, body
            except Exception as exc:
                logger.warning("Groq copy generation fallback: %s", exc)

        if step == 1:
            subj = forced_subject or (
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
        elif step <= 4:
            subj = forced_subject or f"Re: Quick idea for {comp}"
            body = (
                f"Hi {fn} — bumping my earlier note for {comp}.\n\n"
                f"Several {niche_label.lower()} teams found {offer_name} helped capture demand they were previously leaving on the table.\n\n"
                f"{cta_line}\n\n"
                "Happy to keep it brief — reply 'no' anytime if this isn't on your radar."
            )
        elif step < total_steps:
            subj = forced_subject or f"{comp} — quick follow-up (#{step})"
            body = (
                f"Hi {fn} — just checking back once more for {comp}.\n\n"
                f"We kept onboarding friction-free for {niche_label.lower()} partners testing {offer_name} ({stage.lower()} stage).\n\n"
                f"{cta_line}\n\n"
                "Let me know if timing works, or reply 'no' and I will close your thread."
            )
        else:
            subj = forced_subject or f"Closing the loop for {comp}"
            body = (
                f"Hi {fn} — this is my final note so I don't crowd your inbox.\n\n"
                f"If {offer_name} becomes a priority for {comp} later this quarter, the link stays open below.\n\n"
                f"{cta_line}\n\n"
                "Wishing your team a strong month ahead."
            )
        if footer_text and (
            not clean_click_id or f"/api/unsubscribe/{clean_click_id}" not in body
        ):
            body = f"{body.rstrip()}\n\n{footer_text}"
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


async def _run_hot_lead_sort(triggered_by: str = "scheduler") -> dict[str, Any]:
    await pb.ensure_schema_extensions()
    leads, click_events, inbound_replies = await asyncio.gather(
        pb.list_all_records("leads"),
        pb.list_all_records("click_events"),
        pb.list_all_records("inbound_replies"),
    )
    clicks_by_email: dict[str, int] = {}
    opens_by_email: dict[str, int] = {}
    for ev in click_events:
        addr = str(ev.get("lead_email") or "").strip().lower()
        if not addr:
            continue
        clicks_by_email[addr] = clicks_by_email.get(addr, 0) + max(
            int(ev.get("click_count") or 0),
            1 if str(ev.get("clicked_at") or "").strip() else 0,
        )
        opens_by_email[addr] = opens_by_email.get(addr, 0) + max(
            int(ev.get("open_count") or 0),
            1 if str(ev.get("opened_at") or "").strip() else 0,
        )

    positive_replies: set[str] = set()
    for rep in inbound_replies:
        addr = str(rep.get("lead_email") or "").strip().lower()
        cls = str(rep.get("classification") or "").strip().lower()
        if addr and cls in ("interested", "question"):
            positive_replies.add(addr)

    promoted_count = 0
    promotions: list[dict[str, Any]] = []
    for lead in leads:
        lead_id = str(lead.get("id") or "")
        addr = str(lead.get("email") or "").strip().lower()
        if not lead_id or not addr or lead.get("sequence_paused"):
            continue
        clicks = clicks_by_email.get(addr, 0)
        opens = opens_by_email.get(addr, 0)
        replied_hot = addr in positive_replies

        target_segment = ""
        reason = ""
        if replied_hot or clicks >= 2:
            target_segment = "Hot Intent"
            reason = (
                "Positive inbound reply detected"
                if replied_hot
                else f"Repeated offer link engagement ({clicks} clicks)"
            )
        elif clicks == 1:
            target_segment = "Engaged Clickers"
            reason = "Clicked tracked offer link"
        elif opens >= 2 and str(lead.get("buyer_stage") or "").title() == "Decision":
            target_segment = "Warm Evaluators"
            reason = f"Multiple opens ({opens}x) in Decision buyer stage"

        if not target_segment:
            continue
        existing_tags = lead.get("smart_tags") if isinstance(lead.get("smart_tags"), list) else []
        if target_segment in existing_tags:
            continue
        prev_segment = str(existing_tags[0]) if existing_tags else (str(lead.get("buyer_stage") or "Cold Pipeline"))
        next_tags = [target_segment] + [str(t) for t in existing_tags if str(t) != target_segment][:4]
        await pb.update_record("leads", lead_id, {"smart_tags": next_tags})
        promo = await pb.create_record(
            "segment_promotions",
            {
                "lead_id": lead_id,
                "lead_email": addr,
                "from_segment": prev_segment,
                "to_segment": target_segment,
                "reason": reason,
                "triggered_by": triggered_by,
                "created_at": iso_now(),
            },
        )
        promoted_count += 1
        if promo:
            promotions.append(promo)
    return {"promoted": promoted_count, "promotions": promotions}


async def scheduled_autopilot_tick() -> None:
    try:
        goal = await ensure_goal_record()
        if goal.get("execution_mode") == "autopilot" and goal.get("run_state") == "working":
            logger.info("Running scheduled Autopilot optimization cycle...")
            await agent.run_loop()
    except Exception as exc:
        logger.error("Scheduled autopilot tick failed: %s", exc)


async def followup_dispatch_job() -> None:
    try:
        goal = await ensure_goal_record()
        if goal.get("run_state") == "paused":
            return
        now_dt = utc_now()
        leads = await pb.list_all_records("leads", sort="-created")
        due_campaign_ids: set[str] = set()
        camps = await pb.list_records("campaigns", per_page=100)
        camp_by_offer = {
            str(c.get("offer_id") or ""): c
            for c in camps
            if c.get("offer_id") and c.get("status") in ("running", "warming")
        }
        for lead in leads:
            if lead.get("sequence_paused"):
                continue
            last_offer_id = str(lead.get("last_offer_id") or "").strip()
            if not last_offer_id:
                continue
            step = int(lead.get("sequence_step") or 0)
            max_steps = _clamp_sequence_steps(lead.get("max_sequence_steps") or DEFAULT_SEQUENCE_STEPS)
            if step <= 0 or step >= max_steps:
                continue
            due_dt = _parse_iso_dt(lead.get("next_followup_at"))
            if due_dt is not None and due_dt <= now_dt:
                camp = camp_by_offer.get(last_offer_id)
                if camp and camp.get("id"):
                    due_campaign_ids.add(str(camp["id"]))
        for cid in list(due_campaign_ids)[:3]:
            await agent.execute_tool(
                "generate_and_dispatch_wave",
                {"campaign_id": cid, "max_leads": 10},
                goal,
            )
    except Exception as exc:
        logger.warning("followup_dispatch_job skipped: %s", exc)


async def reply_poll_job() -> None:
    try:
        await poll_inboxes_detailed()
    except Exception as exc:
        logger.warning("reply_poll_job skipped: %s", exc)


async def bounce_scan_job() -> None:
    try:
        campaigns = await pb.list_records("campaigns", per_page=100)
        replies = await pb.list_all_records("inbound_replies")
        pol_rows = await pb.list_records("domain_policies", per_page=100)
        dom_policies = {str(p.get("domain") or "").lower(): p for p in pol_rows if p.get("domain")}

        bounces_by_camp: dict[str, int] = {}
        for rep in replies:
            if str(rep.get("classification") or "").lower() == "bounce":
                cid = str(rep.get("campaign_id") or "").strip()
                if cid:
                    bounces_by_camp[cid] = bounces_by_camp.get(cid, 0) + 1

        for camp in campaigns:
            cid = str(camp.get("id") or "")
            sent = max(int(camp.get("sent_today") or 0), int(camp.get("ab_sample_size") or 0))
            b_cnt = bounces_by_camp.get(cid, 0)
            if cid and sent > 0 and b_cnt > 0:
                rate = round((b_cnt / sent) * 100.0, 2)
                if rate != float(camp.get("bounce_rate_pct") or 0.0):
                    camp["bounce_rate_pct"] = rate
                    await pb.update_record("campaigns", cid, {"bounce_rate_pct": rate})

        await PolicyEngine.enforce_bounce_kill_switches(campaigns, dom_policies)
    except Exception as exc:
        logger.warning("bounce_scan_job skipped: %s", exc)


async def hot_lead_sort_job() -> None:
    try:
        await _run_hot_lead_sort(triggered_by="scheduler")
    except Exception as exc:
        logger.warning("hot_lead_sort_job skipped: %s", exc)


async def ab_auto_declare_job() -> None:
    try:
        experiments = await pb.list_records("experiments", per_page=100)
        campaigns = await pb.list_records("campaigns", per_page=100)
        now_dt = utc_now()
        for exp in experiments:
            if exp.get("active") is False or not exp.get("auto_declare_enabled", True):
                continue
            if str(exp.get("winner_variant") or "").strip() in ("A", "B"):
                continue
            min_sample = max(10, int(exp.get("min_sample_sends") or 50))
            sent_a = int(exp.get("sent_a") or 0)
            sent_b = int(exp.get("sent_b") or 0)
            if sent_a < min_sample or sent_b < min_sample:
                continue
            eval_hours = max(1, int(exp.get("evaluation_hours") or 24))
            created_dt = _parse_iso_dt(exp.get("created"))
            if created_dt and (now_dt - created_dt).total_seconds() < eval_hours * 3600:
                continue

            metric = str(exp.get("winner_metric") or "ctr").lower()
            opens_a = int(exp.get("opens_a") or 0)
            opens_b = int(exp.get("opens_b") or 0)
            clicks_a = int(exp.get("clicks_a") or 0)
            clicks_b = int(exp.get("clicks_b") or 0)
            rate_a = (opens_a / sent_a) if metric == "open_rate" else (clicks_a / sent_a)
            rate_b = (opens_b / sent_b) if metric == "open_rate" else (clicks_b / sent_b)
            if abs(rate_a - rate_b) < 0.005:
                continue

            winner = "A" if rate_a >= rate_b else "B"
            reason = (
                f"Auto-declared Variant {winner} ({rate_a*100:.1f}% vs {rate_b*100:.1f}% {metric.upper()} "
                f"across {sent_a + sent_b} sends)"
            )
            exp_id = str(exp.get("id") or "")
            await pb.update_record(
                "experiments",
                exp_id,
                {
                    "winner_variant": winner,
                    "winner_declared_at": iso_now(),
                    "winner_reason": reason,
                },
            )
            offer_id = str(exp.get("offer_id") or "")
            for camp in campaigns:
                if str(camp.get("experiment_id") or "") == exp_id or (
                    offer_id and str(camp.get("offer_id") or "") == offer_id
                ):
                    await pb.update_record("campaigns", camp["id"], {"ab_winner": winner})
            await log_decision(
                campaign_id=exp_id,
                campaign_name=str(exp.get("name") or "A/B Experiment"),
                category="ab_test",
                tool_name="ab_auto_declare_job",
                policy_status="allowed",
                policy_note=f"Statistical threshold reached ({min_sample}+ sends/variant)",
                what=f"Auto-declared Variant {winner} winner",
                why=reason,
                result=f"100% traffic routed to Variant {winner}",
                duration_ms=25,
                raw_payload={"experiment_id": exp_id, "winner": winner, "rate_a": rate_a, "rate_b": rate_b},
            )
    except Exception as exc:
        logger.warning("ab_auto_declare_job skipped: %s", exc)


async def new_leads_auto_pipeline_job() -> None:
    try:
        goal = await ensure_goal_record()
        if goal.get("execution_mode") != "autopilot" or goal.get("run_state") != "working":
            return
        offers = await pb.list_records("offers", sort="-created", per_page=5)
        if not offers:
            return
        offer = offers[0]
        offer_niche = str(offer.get("niche") or "General")
        offer_name = str(offer.get("name") or "Partner Offer")
        leads = await pb.list_records(
            "leads",
            filter_expr='sequence_status = "new" && buyer_stage = ""',
            per_page=25,
        )
        for lead in leads:
            lead_id = str(lead.get("id") or "")
            addr = str(lead.get("email") or "").strip().lower()
            if not lead_id or "@" not in addr:
                continue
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
            inferred_company = str(ctx.get("company_name") or "")
            inferred_niche = str(ctx.get("business_niche") or "")
            stage, _ = _infer_buyer_stage(
                {**lead, "company": inferred_company or lead.get("company"), "niche": inferred_niche or lead.get("niche")},
                offer_niche=offer_niche,
                offer_name=offer_name,
            )
            rel = await agent._llm_check_relevance(
                business_niche=inferred_niche,
                offer_niche=offer_niche,
                offer_name=offer_name,
                company_name=inferred_company,
                lead_email=addr,
                source_url=str(lead.get("source_url") or ""),
            )
            patch: dict[str, Any] = {"buyer_stage": stage}
            if inferred_company and not lead.get("company"):
                patch["company"] = inferred_company
            if inferred_niche and not lead.get("niche"):
                patch["niche"] = inferred_niche
            if ctx.get("first_name") and not lead.get("first_name"):
                patch["first_name"] = str(ctx["first_name"])
            if rel.get("action") == "skip" or not rel.get("relevant"):
                patch["sequence_status"] = "skipped"
                patch["sequence_paused"] = True
            await pb.update_record("leads", lead_id, patch)
    except Exception as exc:
        logger.warning("new_leads_auto_pipeline_job skipped: %s", exc)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    scheduler.add_job(
        scheduled_autopilot_tick,
        "interval",
        minutes=AUTOPILOT_INTERVAL_MINUTES,
        id="autopilot_tick",
        replace_existing=True,
    )
    scheduler.add_job(
        followup_dispatch_job,
        "interval",
        minutes=AUTOPILOT_INTERVAL_MINUTES,
        id="followup_dispatch_job",
        replace_existing=True,
    )
    scheduler.add_job(
        reply_poll_job,
        "interval",
        minutes=5,
        id="reply_poll_job",
        replace_existing=True,
    )
    scheduler.add_job(
        bounce_scan_job,
        "interval",
        minutes=10,
        id="bounce_scan_job",
        replace_existing=True,
    )
    scheduler.add_job(
        hot_lead_sort_job,
        "interval",
        minutes=15,
        id="hot_lead_sort_job",
        replace_existing=True,
    )
    scheduler.add_job(
        ab_auto_declare_job,
        "interval",
        minutes=30,
        id="ab_auto_declare_job",
        replace_existing=True,
    )
    scheduler.add_job(
        new_leads_auto_pipeline_job,
        "interval",
        minutes=15,
        id="new_leads_auto_pipeline_job",
        replace_existing=True,
    )
    scheduler.start()
    try:
        await pb.ensure_schema_extensions()
    except Exception as exc:
        logger.warning("Startup leads schema check deferred: %s", exc)
    logger.info("Income Engine API started (PocketBase=%s, 7 background jobs active)", POCKETBASE_URL)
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
@app.get("/")
async def root_ping() -> dict[str, Any]:
    return {"status": "ok", "service": "income-engine-api", "health": "/api/health"}


@app.get("/api/health")
async def get_health() -> dict[str, Any]:
    started = time.perf_counter()
    pb_ok = await pb.health()

    campaigns_raw: list[dict[str, Any]] = []
    pipeline_raw: list[dict[str, Any]] = []
    senders_raw: list[dict[str, Any]] = []
    suppressions_raw: list[dict[str, Any]] = []

    if pb_ok:
        results = await asyncio.gather(
            pb.list_records("campaigns", sort="-updated", per_page=100),
            pb.list_records("pipeline_jobs", sort="-updated", per_page=50),
            pb.list_records("senders", per_page=100),
            pb.list_records("global_suppressions", per_page=500),
            return_exceptions=True,
        )
        if isinstance(results[0], list):
            campaigns_raw = results[0]
        if isinstance(results[1], list):
            pipeline_raw = results[1]
        if isinstance(results[2], list):
            senders_raw = results[2]
        if isinstance(results[3], list):
            suppressions_raw = results[3]

    jobs_cache: dict[str, dict[str, Any]] = globals().get("PIPELINE_JOBS_CACHE") or {}
    dispatch_cache: dict[str, dict[str, Any]] = globals().get("DISPATCH_TASKS_CACHE") or {}

    senders_by_id = {str(s["id"]): s for s in senders_raw if s.get("id")}
    active_senders = [s for s in senders_raw if str(s.get("status") or "active") == "active"]
    total_sender_capacity = sum(calc_effective_daily_limit(s) for s in active_senders)
    total_sender_sent_today = sum(int(s.get("sent_today") or 0) for s in senders_raw)

    # Merge PocketBase pipeline_jobs with live in-memory PIPELINE_JOBS_CACHE
    jobs_by_id: dict[str, dict[str, Any]] = {}
    for rec in pipeline_raw:
        jid = str(rec.get("job_id") or rec.get("id") or "")
        if jid:
            jobs_by_id[jid] = rec
    for jid, cached in jobs_cache.items():
        base = jobs_by_id.get(jid, {})
        jobs_by_id[jid] = {**base, **cached}

    pipeline_recent: list[dict[str, Any]] = []
    pipeline_running = 0
    pipeline_complete = 0
    pipeline_error = 0
    for jid, job in jobs_by_id.items():
        st = str(job.get("status") or "pending").lower()
        if st in ("running", "pending"):
            pipeline_running += 1
        elif st == "complete":
            pipeline_complete += 1
        elif st in ("error", "failed"):
            pipeline_error += 1
        pipeline_recent.append(
            {
                "job_id": str(job.get("job_id") or jid),
                "offer_id": str(job.get("offer_id") or ""),
                "status": st,
                "progress": int(job.get("progress") or 0),
                "current_step": str(job.get("current_step") or ("Complete" if st == "complete" else "Queued")),
                "leads_in": int(job.get("leads_in") or 0),
                "leads_kept": int(job.get("leads_kept") or 0),
                "email_count": int(job.get("email_count") or 0),
                "updated": str(job.get("updated") or job.get("created") or utc_now().isoformat()),
            }
        )
    pipeline_recent.sort(key=lambda item: item.get("updated") or "", reverse=True)

    # Merge PocketBase campaigns with live in-memory DISPATCH_TASKS_CACHE
    campaigns_by_id: dict[str, dict[str, Any]] = {
        str(c["id"]): c for c in campaigns_raw if c.get("id")
    }
    for cid, task in dispatch_cache.items():
        if cid not in campaigns_by_id:
            campaigns_by_id[cid] = {
                "id": cid,
                "offer_name": "Active Dispatch Wave",
                "niche": "General",
                "status": "running",
                "today_limit": int(task.get("sent") or 0) + int(task.get("remaining") or 0),
                "total_target": int(task.get("sent") or 0) + int(task.get("remaining") or 0),
            }

    campaign_items: list[dict[str, Any]] = []
    running_cnt = 0
    warming_cnt = 0
    protected_cnt = 0
    sending_now_cnt = 0
    total_sent_today = 0
    total_daily_limit = 0
    total_failed_today = 0
    bounce_rates: list[float] = []
    open_rates: list[float] = []

    for cid, camp in campaigns_by_id.items():
        task = dispatch_cache.get(cid)
        sender = senders_by_id.get(str(camp.get("sender_id") or ""))
        raw_status = str(camp.get("status") or "warming").lower()
        status_norm = raw_status if raw_status in ("running", "warming", "protected") else "warming"
        if status_norm == "running":
            running_cnt += 1
        elif status_norm == "warming":
            warming_cnt += 1
        else:
            protected_cnt += 1

        sent_today = int(camp.get("sent_today") or 0)
        failed_count = int(camp.get("failed_count") or 0)
        today_limit = int(
            camp.get("today_limit")
            or (calc_effective_daily_limit(sender) if sender else 20)
        )
        total_target = int(camp.get("total_target") or today_limit or sent_today)
        dispatch_status = str(camp.get("dispatch_status") or ("idle" if sent_today == 0 else "complete")).lower()
        current_step = str(camp.get("current_step") or camp.get("status_reason") or "Scheduled")

        if task:
            dispatch_status = str(task.get("status") or dispatch_status).lower()
            sent_today = max(sent_today, int(task.get("sent") or 0))
            failed_count = max(failed_count, int(task.get("failed") or 0))
            remaining = int(task.get("remaining") or 0)
            current_step = str(task.get("current_step") or current_step)
        else:
            remaining = max(0, total_target - sent_today - failed_count)

        if dispatch_status == "sending":
            sending_now_cnt += 1

        bounce_pct = round(float(camp.get("bounce_rate_pct") or 0.0), 2)
        open_pct = round(float(camp.get("open_rate_pct") or 0.0), 2)
        bounce_rates.append(bounce_pct)
        open_rates.append(open_pct)

        total_sent_today += sent_today
        total_daily_limit += max(today_limit, sent_today)
        total_failed_today += failed_count

        campaign_items.append(
            {
                "id": cid,
                "offer_id": str(camp.get("offer_id") or ""),
                "offer_name": str(camp.get("offer_name") or "Untitled Offer"),
                "niche": str(camp.get("niche") or "General"),
                "status": status_norm,
                "dispatch_status": dispatch_status,
                "current_step": current_step,
                "day": int(camp.get("day") or 1),
                "sender_label": str(
                    camp.get("sender_label")
                    or (sender.get("label") if sender else "Primary Inbox")
                ),
                "sender_email": str(
                    camp.get("sender_email")
                    or (sender.get("from_email") if sender else "")
                ),
                "sent_today": sent_today,
                "today_limit": today_limit,
                "total_target": total_target,
                "failed_count": failed_count,
                "remaining": remaining,
                "bounce_rate_pct": bounce_pct,
                "open_rate_pct": open_pct,
                "status_reason": str(camp.get("status_reason") or "Managed by Autonomous Agent"),
                "updated": str(camp.get("updated") or camp.get("created") or utc_now().isoformat()),
            }
        )

    campaign_items.sort(
        key=lambda item: item.get("updated") or "",
        reverse=True,
    )
    campaign_items.sort(
        key=lambda item: (
            0 if item["dispatch_status"] == "sending" else 1,
            0 if item["status"] == "running" else 1,
        )
    )

    elapsed_ms = int(round((time.perf_counter() - started) * 1000))
    return {
        "status": "ok",
        "pocketbase": "connected" if pb_ok else "unreachable",
        "groq_configured": bool(GROQ_API_KEY),
        "autopilot_running": scheduler.running,
        "mode": "live",
        "checked_at": utc_now().isoformat(),
        "response_ms": elapsed_ms,
        "bounce_cap_pct": HARD_MAX_BOUNCE_RATE_PCT,
        "senders": {
            "total": len(senders_raw),
            "active": len(active_senders),
            "daily_capacity": total_sender_capacity,
            "sent_today": total_sender_sent_today,
        },
        "suppressions_count": len(suppressions_raw),
        "pipeline_jobs": {
            "total": len(pipeline_recent),
            "running": pipeline_running,
            "complete": pipeline_complete,
            "error": pipeline_error,
            "recent": pipeline_recent[:8],
        },
        "campaigns": {
            "total": len(campaign_items),
            "running": running_cnt,
            "warming": warming_cnt,
            "protected": protected_cnt,
            "sending_now": sending_now_cnt,
            "sent_today": total_sent_today,
            "daily_limit": total_daily_limit,
            "failed_today": total_failed_today,
            "avg_bounce_rate_pct": round(sum(bounce_rates) / len(bounce_rates), 2) if bounce_rates else 0.0,
            "avg_open_rate_pct": round(sum(open_rates) / len(open_rates), 2) if open_rates else 0.0,
            "items": campaign_items,
        },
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
async def _sync_campaign_and_experiment_engagement(
    campaign_id: str = "",
    experiment_id: str = "",
) -> None:
    cid = campaign_id.strip()
    eid = experiment_id.strip()

    if cid:
        events = await pb.list_all_records(
            "click_events",
            filter_expr=f'campaign_id = "{pb_escape(cid)}"',
        )
        if events:
            sent_a = 0
            sent_b = 0
            opens_a = 0
            opens_b = 0
            clicks_a = 0
            clicks_b = 0
            for item in events:
                var = "B" if str(item.get("variant") or "").upper() == "B" else "A"
                opened = int(item.get("open_count") or 0) > 0 or bool(str(item.get("opened_at") or "").strip())
                clicked = int(item.get("click_count") or 0) > 0 or bool(str(item.get("clicked_at") or "").strip())
                if var == "A":
                    sent_a += 1
                    if opened or clicked:
                        opens_a += 1
                    if clicked:
                        clicks_a += 1
                else:
                    sent_b += 1
                    if opened or clicked:
                        opens_b += 1
                    if clicked:
                        clicks_b += 1

            total_sent = sent_a + sent_b
            total_opens = opens_a + opens_b
            patch_camp: dict[str, Any] = {
                "open_rate_pct": round((total_opens / total_sent) * 100.0, 2) if total_sent > 0 else 0.0,
                "ab_open_a": round((opens_a / sent_a) * 100.0, 2) if sent_a > 0 else 0.0,
                "ab_open_b": round((opens_b / sent_b) * 100.0, 2) if sent_b > 0 else 0.0,
                "ab_ctr_a": round((clicks_a / sent_a) * 100.0, 2) if sent_a > 0 else 0.0,
                "ab_ctr_b": round((clicks_b / sent_b) * 100.0, 2) if sent_b > 0 else 0.0,
                "ab_sample_size": total_sent,
            }
            await pb.update_record("campaigns", cid, patch_camp)
            if not eid:
                camp = await pb.get_record("campaigns", cid)
                if camp:
                    eid = str(camp.get("experiment_id") or "").strip()

    if eid:
        exp_events = await pb.list_all_records(
            "click_events",
            filter_expr=f'experiment_id = "{pb_escape(eid)}"',
        )
        if exp_events:
            opens_a = 0
            opens_b = 0
            clicks_a = 0
            clicks_b = 0
            for item in exp_events:
                var = "B" if str(item.get("variant") or "").upper() == "B" else "A"
                opened = int(item.get("open_count") or 0) > 0 or bool(str(item.get("opened_at") or "").strip())
                clicked = int(item.get("click_count") or 0) > 0 or bool(str(item.get("clicked_at") or "").strip())
                if var == "A":
                    if opened or clicked:
                        opens_a += 1
                    if clicked:
                        clicks_a += 1
                else:
                    if opened or clicked:
                        opens_b += 1
                    if clicked:
                        clicks_b += 1
            await pb.update_record(
                "experiments",
                eid,
                {
                    "opens_a": opens_a,
                    "opens_b": opens_b,
                    "clicks_a": clicks_a,
                    "clicks_b": clicks_b,
                },
            )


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
        await _sync_campaign_and_experiment_engagement(
            str(ev.get("campaign_id") or ""),
            str(ev.get("experiment_id") or ""),
        )
    return Response(
        content=_TRANSPARENT_GIF_BYTES,
        media_type="image/gif",
        headers={"Cache-Control": "no-store, max-age=0"},
    )


@app.get("/api/click/{click_id}")
@app.get("/go/{click_id}")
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
            "open_count": max(1, int(ev.get("open_count") or 0)),
            "clicked_at": ev.get("clicked_at") or now_ts,
            "click_count": int(ev.get("click_count") or 0) + 1,
        },
    )
    await _sync_campaign_and_experiment_engagement(
        str(ev.get("campaign_id") or ""),
        str(ev.get("experiment_id") or ""),
    )
    dest = str(ev.get("destination_url") or "").strip()
    if not dest:
        raise HTTPException(status_code=400, detail="Offer tracking URL not configured")
    dest = _validate_safe_http_url(dest)
    return RedirectResponse(url=append_tracking_params(dest, click_id), status_code=302)


async def _process_one_click_unsubscribe(click_id: str) -> tuple[bool, str]:
    clean_id = str(click_id or "").strip()
    if not clean_id:
        return False, ""

    lead_email = ""
    campaign_id = ""
    events = await pb.list_records(
        "click_events",
        filter_expr=f'click_id = "{pb_escape(clean_id)}"',
        per_page=1,
    )
    if events:
        ev = events[0]
        lead_email = str(ev.get("lead_email") or "").strip().lower()
        campaign_id = str(ev.get("campaign_id") or "").strip()

    lead_recs: list[dict[str, Any]] = []
    if lead_email:
        lead_recs = await pb.list_all_records(
            "leads",
            filter_expr=f'email = "{pb_escape(lead_email)}"',
        )
    if not lead_recs:
        lead_recs = await pb.list_all_records(
            "leads",
            filter_expr=f'click_id = "{pb_escape(clean_id)}"',
        )
        if lead_recs and not lead_email:
            lead_email = str(lead_recs[0].get("email") or "").strip().lower()

    if not lead_email and not lead_recs:
        return False, ""

    for rec in lead_recs:
        if rec.get("id"):
            await pb.update_record(
                "leads",
                rec["id"],
                {"sequence_paused": True, "sequence_status": "unsubscribed"},
            )

    if lead_email:
        await PolicyEngine.add_global_suppression(
            lead_email,
            reason="one_click_unsubscribe",
            source_campaign_id=campaign_id,
        )
        await log_decision(
            campaign_id=campaign_id or "global",
            campaign_name="1-Click Unsubscribe",
            category="suppression",
            tool_name="one_click_unsubscribe",
            policy_status="allowed",
            policy_note="Gmail/Yahoo List-Unsubscribe compliance",
            what=f"Unsubscribed {lead_email}",
            why="Recipient triggered 1-click unsubscribe link or List-Unsubscribe header.",
            result="Paused lead sequence and added to Global Suppression.",
            duration_ms=25,
            raw_payload={"click_id": clean_id, "email": lead_email, "campaign_id": campaign_id},
        )
    return True, lead_email


@app.get("/api/unsubscribe/{click_id}")
@app.post("/api/unsubscribe/{click_id}")
async def one_click_unsubscribe_route(click_id: str):
    found, lead_email = await _process_one_click_unsubscribe(click_id)
    safe_email = html_stdlib.escape(lead_email) if lead_email else "your email address"
    if found:
        html_page = (
            "<!doctype html><html><head><meta charset='utf-8'>"
            "<title>Unsubscribed</title></head>"
            "<body style='font-family:sans-serif;max-width:520px;margin:60px auto;padding:24px;color:#111;'>"
            "<h2>You have been unsubscribed</h2>"
            f"<p><strong>{safe_email}</strong> has been removed from all future messages.</p>"
            "</body></html>"
        )
        return Response(content=html_page, status_code=200, media_type="text/html")

    html_missing = (
        "<!doctype html><html><head><meta charset='utf-8'>"
        "<title>Unsubscribe Link</title></head>"
        "<body style='font-family:sans-serif;max-width:520px;margin:60px auto;padding:24px;color:#111;'>"
        "<h2>Unsubscribe Link Not Found</h2>"
        "<p>This unsubscribe link is invalid or has already expired.</p>"
        "</body></html>"
    )
    return Response(content=html_missing, status_code=404, media_type="text/html")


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
    return [_sanitize_sender(item) for item in items]


@app.post("/api/senders")
async def create_sender_route(request: Request) -> dict[str, Any]:
    body = await request.json()
    if "password" in body:
        body["password"] = _encrypt_secret(str(body.get("password") or ""))
    if body.get("warmup_enabled") and not body.get("warmup_started_at"):
        body["warmup_started_at"] = iso_now()
    created = await pb.create_record("senders", body)
    if not created:
        raise HTTPException(status_code=400, detail="Failed to save sender in PocketBase")
    return _sanitize_sender(created)


@app.put("/api/senders/{sender_id}")
async def update_sender_route(sender_id: str, request: Request) -> dict[str, Any]:
    current = await pb.get_record("senders", sender_id)
    if not current:
        raise HTTPException(status_code=404, detail="Sender not found in PocketBase")
    body = await request.json()
    if "password" in body:
        raw_pw = str(body.get("password") or "").strip()
        if raw_pw:
            body["password"] = _encrypt_secret(raw_pw)
        else:
            body.pop("password", None)

    # DNS auth guardrail before boosting caps or turning on warm-up on public domains
    enabling_warmup = bool(body.get("warmup_enabled")) and not bool(current.get("warmup_enabled"))
    raising_cap = (
        ("daily_cap" in body and int(body.get("daily_cap") or 0) > int(current.get("daily_cap") or 0))
        or (
            "starting_daily_limit" in body
            and int(body.get("starting_daily_limit") or 0) > int(current.get("starting_daily_limit") or 0)
        )
    )
    if enabling_warmup or raising_cap:
        dom = get_sender_domain({**current, **body})
        pols = await pb.list_records(
            "domain_policies",
            filter_expr=f'domain = "{pb_escape(dom)}"',
            per_page=1,
        )
        pol = pols[0] if pols else {}
        if (pol.get("require_dns_auth") or pol.get("require_dkim_spf_ready")) and _is_valid_public_domain(dom):
            dns_res = await _check_domain_dns_auth(dom)
            if not (dns_res["spf"]["valid"] and dns_res["dkim"]["valid"] and dns_res["dmarc"]["valid"]):
                missing = [
                    k.upper()
                    for k in ("spf", "dkim", "dmarc")
                    if not dns_res[k]["valid"]
                ]
                raise HTTPException(
                    status_code=400,
                    detail=f"DNS auth check blocked ramp/warm-up for {dom}: missing {', '.join(missing)} records",
                )

    if body.get("warmup_enabled") and not current.get("warmup_started_at") and not body.get("warmup_started_at"):
        body["warmup_started_at"] = iso_now()

    updated = await pb.update_record("senders", sender_id, body)
    if not updated:
        raise HTTPException(status_code=404, detail="Sender not found in PocketBase")
    return _sanitize_sender(updated)


@app.delete("/api/senders/{sender_id}")
async def delete_sender_route(sender_id: str) -> dict[str, bool]:
    return {"ok": await pb.delete_record("senders", sender_id)}


@app.post("/api/senders/deduplicate")
async def deduplicate_senders_route() -> dict[str, Any]:
    senders = await pb.list_all_records("senders", sort="created")
    groups: dict[tuple[str, int, str, str], list[dict[str, Any]]] = {}
    for s in senders:
        key = (
            str(s.get("host") or "").strip().lower(),
            int(s.get("port") or 587),
            str(s.get("from_email") or "").strip().lower(),
            str(s.get("username") or "").strip().lower(),
        )
        groups.setdefault(key, []).append(s)

    deleted_ids: list[str] = []
    kept: list[dict[str, Any]] = []
    for _, recs in groups.items():
        if not recs:
            continue
        recs.sort(key=lambda r: str(r.get("created") or ""))
        kept.append(_sanitize_sender(recs[0]))
        for dup in recs[1:]:
            did = str(dup.get("id") or "")
            if did and await pb.delete_record("senders", did):
                deleted_ids.append(did)

    if deleted_ids:
        await log_decision(
            campaign_id="",
            campaign_name="Sender Hygiene",
            category="guardrail",
            tool_name="deduplicate_senders",
            policy_status="allowed",
            policy_note="Removed duplicate SMTP/IMAP sender rows while keeping oldest primary record",
            what=f"Removed {len(deleted_ids)} duplicate sender record(s)",
            why="Prevent double-rotation or split warm-up counters on identical inboxes",
            result=f"Kept {len(kept)} unique sender(s) · deleted {len(deleted_ids)} duplicate(s)",
            duration_ms=35,
            raw_payload={"deleted_ids": deleted_ids, "kept_count": len(kept)},
        )
    return {
        "ok": True,
        "deleted_count": len(deleted_ids),
        "deleted_ids": deleted_ids,
        "kept_count": len(kept),
        "senders": kept,
    }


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


@app.get("/api/warmup/dns-check/{domain}")
async def check_warmup_dns_route(domain: str) -> dict[str, Any]:
    return await _check_domain_dns_auth(domain)


@app.get("/api/warmup/domain-policies")
async def list_domain_policies_route() -> list[dict[str, Any]]:
    return await pb.list_records("domain_policies", per_page=100)


@app.put("/api/warmup/domain-policies/{domain}")
async def upsert_domain_policy_route(domain: str, request: Request) -> dict[str, Any]:
    await pb.ensure_schema_extensions()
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
def _offer_float(val: Any, default: float = 0.0) -> float:
    if val is None or val == "":
        return default
    if isinstance(val, (int, float)):
        return float(val)
    cleaned = str(val).strip().replace("$", "").replace("%", "").replace(",", "")
    try:
        return float(cleaned) if cleaned else default
    except ValueError:
        return default


def _offer_int(val: Any, default: int = 0) -> int:
    return int(round(_offer_float(val, float(default))))


def _parse_pds_payout(raw: Any) -> float:
    if raw is None or raw == "":
        return 0.0
    if isinstance(raw, (int, float)):
        return max(0.0, float(raw))
    text = re.sub(r"(?<=\d),(?=\d)", "", str(raw))
    match = re.search(r"\d+(?:\.\d+)?", text)
    if not match:
        return 0.0
    try:
        return max(0.0, float(match.group(0)))
    except ValueError:
        return 0.0


def _normalize_pds_col(name: str) -> str:
    return re.sub(r"[^a-z0-9]", "", (name or "").strip().lower())


def _pick_pds_cell(row: dict[str, Any], candidates: list[str]) -> str:
    normalized = {_normalize_pds_col(str(k)): str(v or "").strip() for k, v in row.items() if k}
    for cand in candidates:
        val = normalized.get(_normalize_pds_col(cand), "")
        if val:
            return val
    for cand in candidates:
        c = _normalize_pds_col(cand)
        for key, val in normalized.items():
            if val and (c in key or key in c):
                return val
    return ""


def _derive_pds_niche(explicit_niche: str, name: str, desc: str) -> str:
    if explicit_niche.strip():
        return explicit_niche.strip()
    combined = f"{name} {desc}".lower()
    if "bathroom" in combined or "bath" in combined:
        return "bathroom renovation"
    if "window" in combined:
        return "window replacement"
    if "roof" in combined:
        return "roofing"
    if "solar" in combined:
        return "solar energy"
    if "hvac" in combined or "heating" in combined or "cooling" in combined:
        return "hvac services"
    if "homefix" in combined or "repair" in combined or "warranty" in combined:
        return "home repair & warranty"
    if "kitchen" in combined:
        return "kitchen remodeling"
    if "plumb" in combined:
        return "plumbing"
    words = re.sub(r"[^a-zA-Z0-9\s.&-]", " ", name).strip().split()
    return " ".join(words[:3]) if words else "affiliate offer"


PDS_SEED_OFFERS: list[dict[str, Any]] = [
    {
        "offer_id_external": "HB-BATH-01",
        "name": "HavenRenovate Bathroom",
        "niche": "bathroom renovation",
        "network": "MaxBounty",
        "offer_type": "CPL",
        "cpa_payout_usd": 5.0,
        "payout": 5.0,
        "network_epc": 0.45,
        "conversion_rate_pct": 12.5,
        "landing_conv_rate": 12.5,
        "allowed_locations": "US",
        "daily_cap": 50,
        "status": "active",
        "tracking_url": "https://example.com/havenrenovate-bathroom",
        "url": "https://example.com/havenrenovate-bathroom",
        "landing_funnel_url": "https://example.com/havenrenovate-bathroom",
        "description": "Payout: $5.00 CPL — Qualified US homeowner bathroom remodel quote request.",
        "lead_magnet": "Free 60-Second Bathroom Remodel Estimate",
        "subject_a": "Quick bathroom quote option for {{city}} homeowners",
        "subject_b": "{{first_name}}, 2026 bath remodel cost check in {{city}}",
    },
    {
        "offer_id_external": "HB-WIN-02",
        "name": "HavenRenovate Window",
        "niche": "window replacement",
        "network": "MaxBounty",
        "offer_type": "CPL",
        "cpa_payout_usd": 5.0,
        "payout": 5.0,
        "network_epc": 0.42,
        "conversion_rate_pct": 11.8,
        "landing_conv_rate": 11.8,
        "allowed_locations": "US",
        "daily_cap": 50,
        "status": "active",
        "tracking_url": "https://example.com/havenrenovate-window",
        "url": "https://example.com/havenrenovate-window",
        "landing_funnel_url": "https://example.com/havenrenovate-window",
        "description": "Payout: $5.00 CPL — Energy-efficient home window replacement estimate inquiry.",
        "lead_magnet": "Free Home Window Savings & Rebate Check",
        "subject_a": "Window upgrade rebate eligibility for {{city}}",
        "subject_b": "{{first_name}}, lower energy bills with new windows",
    },
    {
        "offer_id_external": "HFX-CPS-03",
        "name": "HomeFix.Expert",
        "niche": "home repair & warranty",
        "network": "MaxBounty",
        "offer_type": "CPS",
        "cpa_payout_usd": 27.75,
        "payout": 27.75,
        "network_epc": 0.85,
        "conversion_rate_pct": 8.4,
        "landing_conv_rate": 8.4,
        "allowed_locations": "US, CA, AU, UK, IE, NZ",
        "daily_cap": 100,
        "status": "active",
        "tracking_url": "https://example.com/homefix-expert",
        "url": "https://example.com/homefix-expert",
        "landing_funnel_url": "https://example.com/homefix-expert",
        "description": "Payout: $22.50 / $27.75 / $31.50 CPS — Completed home repair & protection booking payout.",
        "lead_magnet": "Instant Home Repair Coverage Check",
        "subject_a": "Fast home repair coverage option in {{city}}",
        "subject_b": "{{first_name}}, quick check for {{company}} / home maintenance",
    },
]


def _serialize_offer(rec: dict[str, Any]) -> dict[str, Any]:
    raw_payout = rec.get("cpa_payout_usd") if rec.get("cpa_payout_usd") not in (None, "") else rec.get("payout")
    payout = _offer_float(raw_payout, 0.0)
    url = str(rec.get("tracking_url") or rec.get("url") or rec.get("landing_funnel_url") or "").strip()
    raw_cvr = (
        rec.get("conversion_rate_pct")
        if rec.get("conversion_rate_pct") not in (None, "")
        else rec.get("landing_conv_rate")
    )
    conversion_rate_pct = _offer_float(raw_cvr, 0.0)
    landing_conv_rate = _offer_float(
        rec.get("landing_conv_rate") if rec.get("landing_conv_rate") not in (None, "") else raw_cvr,
        0.0,
    )
    offer_type = str(rec.get("offer_type") or "").strip().upper()
    return {
        **rec,
        "id": str(rec.get("id") or ""),
        "offer_id_external": str(rec.get("offer_id_external") or "").strip(),
        "name": str(rec.get("name") or "Untitled Offer"),
        "niche": str(rec.get("niche") or "").strip(),
        "url": url,
        "tracking_url": str(rec.get("tracking_url") or url),
        "landing_funnel_url": str(rec.get("landing_funnel_url") or url),
        "payout": payout,
        "cpa_payout_usd": payout,
        "landing_conv_rate": landing_conv_rate,
        "conversion_rate_pct": conversion_rate_pct,
        "upsell_payout": _offer_float(rec.get("upsell_payout"), 0.0),
        "lead_magnet": str(rec.get("lead_magnet") or ""),
        "warmup_questions": str(rec.get("warmup_questions") or ""),
        "subject_a": str(rec.get("subject_a") or ""),
        "subject_b": str(rec.get("subject_b") or ""),
        "network": str(rec.get("network") or "").strip(),
        "offer_type": offer_type,
        "allowed_locations": str(rec.get("allowed_locations") or "").strip(),
        "daily_cap": _offer_int(rec.get("daily_cap"), 0),
        "network_epc": _offer_float(rec.get("network_epc"), 0.0),
        "status": str(rec.get("status") or "active").strip() or "active",
        "description": str(rec.get("description") or "").strip(),
    }


@app.get("/api/offers")
async def list_offers_route() -> dict[str, Any]:
    await pb.ensure_schema_extensions()
    records = await pb.list_all_records("offers", sort="-created")
    offers = [_serialize_offer(r) for r in records]
    return {"offers": offers, "items": offers}


@app.post("/api/offers")
async def create_offer_route(request: Request) -> dict[str, Any]:
    await pb.ensure_schema_extensions()
    body = await request.json()
    raw_payout = body.get("cpa_payout_usd") if body.get("cpa_payout_usd") not in (None, "") else body.get("payout")
    payout_val = max(0.0, _offer_float(raw_payout, 0.0))
    raw_url = str(body.get("tracking_url") or body.get("url") or body.get("landing_funnel_url") or "").strip()
    url_val = _validate_safe_http_url(raw_url, allow_empty=True)
    tracking_url = _validate_safe_http_url(str(body.get("tracking_url") or url_val), allow_empty=True) or url_val
    landing_funnel_url = _validate_safe_http_url(str(body.get("landing_funnel_url") or url_val), allow_empty=True) or url_val
    conv_rate_pct = max(0.0, _offer_float(
        body.get("conversion_rate_pct") if body.get("conversion_rate_pct") not in (None, "") else body.get("landing_conv_rate"),
        0.0,
    ))
    landing_conv_rate = max(
        0.0,
        _offer_float(
            body.get("landing_conv_rate") if body.get("landing_conv_rate") not in (None, "") else conv_rate_pct,
            0.0,
        ),
    )
    offer_type = str(body.get("offer_type") or "").strip().upper()
    payload = {
        "offer_id_external": str(body.get("offer_id_external") or "").strip(),
        "name": str(body.get("name") or "Untitled Offer").strip() or "Untitled Offer",
        "niche": str(body.get("niche") or "").strip(),
        "url": url_val,
        "tracking_url": tracking_url,
        "landing_funnel_url": landing_funnel_url,
        "payout": payout_val,
        "cpa_payout_usd": payout_val,
        "landing_conv_rate": landing_conv_rate,
        "conversion_rate_pct": conv_rate_pct,
        "upsell_payout": max(0.0, _offer_float(body.get("upsell_payout"), 0.0)),
        "lead_magnet": str(body.get("lead_magnet") or ""),
        "warmup_questions": str(body.get("warmup_questions") or ""),
        "subject_a": str(body.get("subject_a") or ""),
        "subject_b": str(body.get("subject_b") or ""),
        "network": str(body.get("network") or "").strip(),
        "offer_type": offer_type,
        "allowed_locations": str(body.get("allowed_locations") or "").strip(),
        "daily_cap": max(0, _offer_int(body.get("daily_cap"), 0)),
        "network_epc": max(0.0, _offer_float(body.get("network_epc"), 0.0)),
        "status": str(body.get("status") or "active").strip() or "active",
        "description": str(body.get("description") or "").strip(),
    }
    created = await pb.create_record("offers", payload)
    if not created:
        raise HTTPException(status_code=400, detail="Failed to create offer in PocketBase")
    return _serialize_offer(created)


@app.post("/api/offers/cleanup")
async def cleanup_placeholder_offers_route() -> dict[str, Any]:
    await pb.ensure_schema_extensions()
    started = time.perf_counter()
    records = await pb.list_all_records("offers", sort="-created")
    deleted_ids: list[str] = []
    kept_records: list[dict[str, Any]] = []
    for rec in records:
        rec_id = str(rec.get("id") or "")
        niche_val = str(rec.get("niche") or "").strip().lower()
        raw_cpa = rec.get("cpa_payout_usd") if rec.get("cpa_payout_usd") not in (None, "") else rec.get("payout")
        cpa_val = _offer_float(raw_cpa, 0.0)
        offer_type_val = str(rec.get("offer_type") or "").strip()
        is_junk = niche_val in ("", "general") and cpa_val == 0.0 and offer_type_val == ""
        if is_junk and rec_id:
            if await pb.delete_record("offers", rec_id):
                deleted_ids.append(rec_id)
                continue
        kept_records.append(rec)

    kept_examples = [_serialize_offer(r) for r in kept_records[:5]]
    duration_ms = int((time.perf_counter() - started) * 1000)
    await log_decision(
        campaign_id="",
        campaign_name="Offer Library",
        category="guardrail",
        tool_name="cleanup_placeholder_offers",
        policy_status="allowed",
        policy_note="Purged placeholder offers matching niche in ('', 'general') and cpa_payout_usd == 0 and offer_type == ''",
        what=f"Purged {len(deleted_ids)} placeholder offers",
        why="Remove zero-payout unconfigured placeholder offers before CPA campaign setup",
        result=f"Deleted {len(deleted_ids)} placeholders · {len(kept_records)} real offers remaining",
        duration_ms=duration_ms,
        raw_payload={
            "deleted_count": len(deleted_ids),
            "kept_count": len(kept_records),
            "deleted_ids": deleted_ids[:50],
        },
    )
    return {
        "ok": True,
        "deleted": len(deleted_ids),
        "remaining": len(kept_records),
        "deleted_count": len(deleted_ids),
        "kept_count": len(kept_records),
        "kept_examples": kept_examples,
        "deleted_ids": deleted_ids,
    }


@app.post("/api/offers/import-pds")
async def import_pds_offers_route(file: UploadFile = File(...)) -> dict[str, Any]:
    await pb.ensure_schema_extensions()
    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded Product Development Sheet CSV is empty")
    try:
        text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw_bytes.decode("latin-1", errors="replace")

    reader = csv.DictReader(io.StringIO(text.strip()))
    if not reader.fieldnames:
        raise HTTPException(status_code=400, detail="CSV header row is missing")

    existing = await pb.list_all_records("offers", sort="-created")
    seen_external_ids = {
        str(rec.get("offer_id_external") or "").strip().lower()
        for rec in existing
        if str(rec.get("offer_id_external") or "").strip()
    }

    imported_offers: list[dict[str, Any]] = []
    skipped_duplicates = 0

    for row in reader:
        ext_id = _pick_pds_cell(row, ["Offer ID"])
        name = _pick_pds_cell(row, ["Product/Service Name", "Product / Service Name", "Offer Name", "Name"])
        if not name:
            continue
        if ext_id and ext_id.lower() in seen_external_ids:
            skipped_duplicates += 1
            continue

        network = _pick_pds_cell(row, ["Network"]) or "MaxBounty"
        raw_type = _pick_pds_cell(row, ["Offer Type", "Type"]).upper()
        offer_type = (
            "CPL" if "CPL" in raw_type
            else "SOI" if "SOI" in raw_type
            else "CPS" if "CPS" in raw_type
            else (raw_type or "CPA")
        )
        media_placement = _pick_pds_cell(row, ["Media Placement", "Placement"])
        raw_payout = _pick_pds_cell(row, ["Payout", "CPA Payout"])
        payout_val = _parse_pds_payout(raw_payout)
        network_epc = max(0.0, _parse_pds_payout(_pick_pds_cell(row, ["Network EPC", "EPC"])))
        conv_rate_pct = max(0.0, _parse_pds_payout(_pick_pds_cell(row, ["Conversion rate %", "Conversion Rate", "CVR"])))
        status = (_pick_pds_cell(row, ["Status"]) or "active").lower()
        requirements = _pick_pds_cell(row, ["Description /Requirements", "Description/Requirements", "Requirements"])
        campaign_desc = _pick_pds_cell(row, ["Campaign Description", "Description"])
        raw_link = _pick_pds_cell(row, ["Affiliate Link", "Tracking URL", "URL", "Link"])
        tracking_url = _validate_safe_http_url(raw_link, allow_empty=True)
        allowed_locations = _pick_pds_cell(row, ["Allowed Locations", "Locations", "GEO"])
        daily_cap = max(0, int(round(_parse_pds_payout(_pick_pds_cell(row, ["Daily Cap", "Cap"])))))
        explicit_niche = _pick_pds_cell(row, ["Niche", "Category", "Vertical"])
        niche = _derive_pds_niche(explicit_niche, name, f"{campaign_desc} {requirements}")

        desc_parts = [
            f"Payout: {raw_payout}" if raw_payout else "",
            campaign_desc,
            requirements,
            f"Placement: {media_placement}" if media_placement else "",
        ]
        description = " — ".join([p for p in desc_parts if p])

        payload = {
            "offer_id_external": ext_id,
            "name": name,
            "niche": niche,
            "network": network,
            "offer_type": offer_type,
            "cpa_payout_usd": payout_val,
            "payout": payout_val,
            "network_epc": network_epc,
            "conversion_rate_pct": conv_rate_pct,
            "landing_conv_rate": conv_rate_pct,
            "status": status or "active",
            "description": description,
            "tracking_url": tracking_url,
            "url": tracking_url,
            "landing_funnel_url": tracking_url,
            "allowed_locations": allowed_locations,
            "daily_cap": daily_cap,
            "upsell_payout": 0.0,
        }
        created = await pb.create_record("offers", payload)
        if created:
            if ext_id:
                seen_external_ids.add(ext_id.lower())
            imported_offers.append(_serialize_offer(created))

    return {
        "ok": True,
        "imported": len(imported_offers),
        "skipped_duplicates": skipped_duplicates,
        "offers": imported_offers,
    }


@app.post("/api/offers/seed-pds")
async def seed_pds_offers_route() -> dict[str, Any]:
    await pb.ensure_schema_extensions()
    existing = await pb.list_all_records("offers", sort="-created")
    by_ext = {
        str(rec.get("offer_id_external") or "").strip().lower(): rec
        for rec in existing
        if str(rec.get("offer_id_external") or "").strip()
    }
    by_name = {
        str(rec.get("name") or "").strip().lower(): rec
        for rec in existing
        if str(rec.get("name") or "").strip()
    }

    seeded_count = 0
    skipped_existing = 0
    result_offers: list[dict[str, Any]] = []

    for tpl in PDS_SEED_OFFERS:
        ext_key = tpl["offer_id_external"].lower()
        name_key = tpl["name"].lower()
        found = by_ext.get(ext_key) or by_name.get(name_key)
        if found:
            skipped_existing += 1
            result_offers.append(_serialize_offer(found))
            continue
        created = await pb.create_record("offers", tpl)
        if created:
            seeded_count += 1
            by_ext[ext_key] = created
            by_name[name_key] = created
            result_offers.append(_serialize_offer(created))

    return {
        "ok": True,
        "seeded": seeded_count,
        "skipped_existing": skipped_existing,
        "offers": result_offers,
    }


@app.put("/api/offers/{offer_id}")
@app.patch("/api/offers/{offer_id}")
async def update_offer_route(offer_id: str, request: Request) -> dict[str, Any]:
    await pb.ensure_schema_extensions()
    current = await pb.get_record("offers", offer_id)
    if not current:
        raise HTTPException(status_code=404, detail="Offer not found")
    body = await request.json()
    patch: dict[str, Any] = {}
    if "name" in body and str(body.get("name") or "").strip():
        patch["name"] = str(body.get("name")).strip()
    if "niche" in body:
        patch["niche"] = str(body.get("niche") or "").strip()
    if "url" in body:
        url_val = _validate_safe_http_url(str(body.get("url") or ""), allow_empty=True)
        patch["url"] = url_val
        if "tracking_url" not in body:
            patch["tracking_url"] = url_val
    if "tracking_url" in body:
        tracking_val = _validate_safe_http_url(str(body.get("tracking_url") or ""), allow_empty=True)
        patch["tracking_url"] = tracking_val
        if "url" not in body:
            patch["url"] = tracking_val
    if "landing_funnel_url" in body:
        patch["landing_funnel_url"] = _validate_safe_http_url(str(body.get("landing_funnel_url") or ""), allow_empty=True)
    if "cpa_payout_usd" in body or "payout" in body:
        raw_payout = body.get("cpa_payout_usd") if "cpa_payout_usd" in body else body.get("payout")
        payout_val = max(0.0, _offer_float(raw_payout, 0.0))
        patch["payout"] = payout_val
        patch["cpa_payout_usd"] = payout_val
    if "conversion_rate_pct" in body and body.get("conversion_rate_pct") not in (None, ""):
        cvr = max(0.0, _offer_float(body.get("conversion_rate_pct"), 0.0))
        patch["conversion_rate_pct"] = cvr
        if "landing_conv_rate" not in body:
            patch["landing_conv_rate"] = cvr
    if "landing_conv_rate" in body and body.get("landing_conv_rate") not in (None, ""):
        lcvr = max(0.0, _offer_float(body.get("landing_conv_rate"), 0.0))
        patch["landing_conv_rate"] = lcvr
        if "conversion_rate_pct" not in body:
            patch["conversion_rate_pct"] = lcvr
    if "upsell_payout" in body and body.get("upsell_payout") not in (None, ""):
        patch["upsell_payout"] = max(0.0, _offer_float(body.get("upsell_payout"), 0.0))
    if "daily_cap" in body and body.get("daily_cap") not in (None, ""):
        patch["daily_cap"] = max(0, _offer_int(body.get("daily_cap"), 0))
    if "network_epc" in body and body.get("network_epc") not in (None, ""):
        patch["network_epc"] = max(0.0, _offer_float(body.get("network_epc"), 0.0))
    if "offer_type" in body:
        patch["offer_type"] = str(body.get("offer_type") or "").strip().upper()
    for text_field in (
        "offer_id_external",
        "lead_magnet",
        "warmup_questions",
        "subject_a",
        "subject_b",
        "network",
        "allowed_locations",
        "status",
        "description",
    ):
        if text_field in body:
            patch[text_field] = str(body.get(text_field) or "").strip()

    updated = await pb.update_record("offers", offer_id, patch) if patch else current
    return _serialize_offer(updated or {**current, **patch})


@app.delete("/api/offers/{offer_id}")
async def delete_offer_route(offer_id: str) -> dict[str, Any]:
    ok = await pb.delete_record("offers", offer_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Offer not found")
    return {"ok": True, "deleted": True, "id": offer_id}


def _serialize_experiment(rec: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": str(rec.get("id") or ""),
        "name": str(rec.get("name") or "Subject Split Experiment"),
        "offer_id": str(rec.get("offer_id") or ""),
        "subject_a": str(rec.get("subject_a") or ""),
        "subject_b": str(rec.get("subject_b") or ""),
        "split_ratio": float(rec.get("split_ratio") if rec.get("split_ratio") is not None else 0.5),
        "active": rec.get("active") is not False,
        "sent_a": int(rec.get("sent_a") or 0),
        "sent_b": int(rec.get("sent_b") or 0),
        "opens_a": int(rec.get("opens_a") or 0),
        "opens_b": int(rec.get("opens_b") or 0),
        "clicks_a": int(rec.get("clicks_a") or 0),
        "clicks_b": int(rec.get("clicks_b") or 0),
        "auto_declare_enabled": rec.get("auto_declare_enabled") is not False,
        "winner_metric": str(rec.get("winner_metric") or "ctr"),
        "evaluation_hours": int(rec.get("evaluation_hours") or 24),
        "min_sample_sends": int(rec.get("min_sample_sends") or 50),
        "winner_variant": rec.get("winner_variant") or None,
        "winner_declared_at": str(rec.get("winner_declared_at") or "") or None,
        "winner_reason": str(rec.get("winner_reason") or "") or None,
        "element_clicks_a": rec.get("element_clicks_a") if isinstance(rec.get("element_clicks_a"), dict) else None,
        "element_clicks_b": rec.get("element_clicks_b") if isinstance(rec.get("element_clicks_b"), dict) else None,
        "created_at": str(rec.get("created") or iso_now()),
        "updated_at": str(rec.get("updated") or ""),
    }


@app.get("/api/experiments")
async def list_experiments_route() -> dict[str, Any]:
    await pb.ensure_schema_extensions()
    records = await pb.list_records("experiments", sort="-created", per_page=100)
    experiments = [_serialize_experiment(r) for r in records]
    return {"experiments": experiments, "items": experiments}


@app.post("/api/experiments")
async def create_experiment_route(request: Request) -> dict[str, Any]:
    await pb.ensure_schema_extensions()
    body = await request.json()
    payload = {
        "name": str(body.get("name") or "Subject Split Experiment").strip(),
        "offer_id": str(body.get("offer_id") or ""),
        "subject_a": str(body.get("subject_a") or ""),
        "subject_b": str(body.get("subject_b") or ""),
        "split_ratio": float(body.get("split_ratio") if body.get("split_ratio") is not None else 0.5),
        "active": body.get("active") is not False,
        "sent_a": int(body.get("sent_a") or 0),
        "sent_b": int(body.get("sent_b") or 0),
        "opens_a": int(body.get("opens_a") or 0),
        "opens_b": int(body.get("opens_b") or 0),
        "clicks_a": int(body.get("clicks_a") or 0),
        "clicks_b": int(body.get("clicks_b") or 0),
        "auto_declare_enabled": body.get("auto_declare_enabled") is not False,
        "winner_metric": str(body.get("winner_metric") or "ctr"),
        "evaluation_hours": int(body.get("evaluation_hours") or 24),
        "min_sample_sends": int(body.get("min_sample_sends") or 50),
        "winner_variant": str(body.get("winner_variant") or ""),
        "winner_declared_at": str(body.get("winner_declared_at") or ""),
        "winner_reason": str(body.get("winner_reason") or ""),
        "element_clicks_a": body.get("element_clicks_a") if isinstance(body.get("element_clicks_a"), dict) else None,
        "element_clicks_b": body.get("element_clicks_b") if isinstance(body.get("element_clicks_b"), dict) else None,
    }
    created = await pb.create_record("experiments", payload)
    if not created:
        raise HTTPException(status_code=400, detail="Failed to create experiment")
    return {"experiment": _serialize_experiment(created), **_serialize_experiment(created)}


@app.put("/api/experiments/{exp_id}")
@app.patch("/api/experiments/{exp_id}")
async def update_experiment_route(exp_id: str, request: Request) -> dict[str, Any]:
    await pb.ensure_schema_extensions()
    current = await pb.get_record("experiments", exp_id)
    if not current:
        raise HTTPException(status_code=404, detail="Experiment not found")
    body = await request.json()
    allowed = (
        "name", "offer_id", "subject_a", "subject_b", "split_ratio", "active",
        "sent_a", "sent_b", "opens_a", "opens_b", "clicks_a", "clicks_b",
        "auto_declare_enabled", "winner_metric", "evaluation_hours",
        "min_sample_sends", "winner_variant", "winner_declared_at",
        "winner_reason", "element_clicks_a", "element_clicks_b",
    )
    patch = {k: body[k] for k in allowed if k in body}
    for nullable_text in ("winner_variant", "winner_declared_at", "winner_reason"):
        if nullable_text in patch and patch[nullable_text] is None:
            patch[nullable_text] = ""
    updated = await pb.update_record("experiments", exp_id, patch) if patch else current
    res = _serialize_experiment(updated or {**current, **patch})
    return {"experiment": res, **res}


@app.delete("/api/experiments/{exp_id}")
async def delete_experiment_route(exp_id: str) -> dict[str, Any]:
    ok = await pb.delete_record("experiments", exp_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Experiment not found")
    return {"ok": True, "deleted": True, "id": exp_id}


def _serialize_seed_list(rec: dict[str, Any]) -> dict[str, Any]:
    emails_raw = rec.get("emails")
    emails = (
        [str(e).strip().lower() for e in emails_raw if str(e).strip()]
        if isinstance(emails_raw, list)
        else []
    )
    return {
        "id": str(rec.get("id") or ""),
        "name": str(rec.get("name") or "Seed List"),
        "emails": emails,
        "active": rec.get("active") is not False,
        "auto_cc": rec.get("auto_cc") is not False,
        "total_seeded": int(rec.get("total_seeded") or 0),
        "last_seeded_at": str(rec.get("last_seeded_at") or ""),
        "created_at": str(rec.get("created") or iso_now()),
        "updated_at": str(rec.get("updated") or ""),
    }


@app.get("/api/seed-lists")
async def list_seed_lists_route() -> dict[str, Any]:
    await pb.ensure_schema_extensions()
    records = await pb.list_records("seed_lists", sort="-created", per_page=100)
    lists = [_serialize_seed_list(r) for r in records]
    return {"seed_lists": lists, "items": lists}


@app.post("/api/seed-lists")
async def create_seed_list_route(request: Request) -> dict[str, Any]:
    await pb.ensure_schema_extensions()
    body = await request.json()
    emails_raw = body.get("emails") if isinstance(body.get("emails"), list) else []
    payload = {
        "name": str(body.get("name") or "Inbox Placement Seeds").strip(),
        "emails": sorted({str(e).strip().lower() for e in emails_raw if "@" in str(e)}),
        "active": body.get("active") is not False,
        "auto_cc": body.get("auto_cc") is not False,
        "total_seeded": int(body.get("total_seeded") or 0),
        "last_seeded_at": str(body.get("last_seeded_at") or ""),
    }
    created = await pb.create_record("seed_lists", payload)
    if not created:
        raise HTTPException(status_code=400, detail="Failed to create seed list")
    ser = _serialize_seed_list(created)
    return {"seed_list": ser, **ser}


@app.put("/api/seed-lists/{list_id}")
@app.patch("/api/seed-lists/{list_id}")
async def update_seed_list_route(list_id: str, request: Request) -> dict[str, Any]:
    await pb.ensure_schema_extensions()
    current = await pb.get_record("seed_lists", list_id)
    if not current:
        raise HTTPException(status_code=404, detail="Seed list not found")
    body = await request.json()
    patch: dict[str, Any] = {}
    if "name" in body:
        patch["name"] = str(body["name"] or "Seed List").strip()
    if "emails" in body and isinstance(body["emails"], list):
        patch["emails"] = sorted({str(e).strip().lower() for e in body["emails"] if "@" in str(e)})
    for key in ("active", "auto_cc", "total_seeded", "last_seeded_at"):
        if key in body:
            patch[key] = body[key]
    updated = await pb.update_record("seed_lists", list_id, patch) if patch else current
    ser = _serialize_seed_list(updated or {**current, **patch})
    return {"seed_list": ser, **ser}


@app.delete("/api/seed-lists/{list_id}")
async def delete_seed_list_route(list_id: str) -> dict[str, Any]:
    ok = await pb.delete_record("seed_lists", list_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Seed list not found")
    return {"ok": True, "deleted": True, "id": list_id}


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
    filter_expr = await _resolve_campaign_filter(clean_cid)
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
UPLOAD_STORE_DIR = "/tmp/ie_uploads"
UPLOADED_FILES_STORE: dict[str, dict[str, Any]] = {}


def _save_uploaded_file_record(file_id: str, payload: dict[str, Any]) -> None:
    UPLOADED_FILES_STORE[file_id] = payload
    try:
        os.makedirs(UPLOAD_STORE_DIR, exist_ok=True)
        path = os.path.join(UPLOAD_STORE_DIR, f"{os.path.basename(file_id)}.json")
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(payload, fh)
    except Exception as exc:
        logger.warning("Could not persist upload %s to disk: %s", file_id, exc)


def _load_uploaded_file_record(file_id: str) -> Optional[dict[str, Any]]:
    if file_id in UPLOADED_FILES_STORE:
        return UPLOADED_FILES_STORE[file_id]
    try:
        path = os.path.join(UPLOAD_STORE_DIR, f"{os.path.basename(file_id)}.json")
        if os.path.exists(path):
            with open(path, "r", encoding="utf-8") as fh:
                data = json.load(fh)
            UPLOADED_FILES_STORE[file_id] = data
            return data
    except Exception as exc:
        logger.warning("Could not load upload %s from disk: %s", file_id, exc)
    return None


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


def _normalize_consent_source(raw: Any, default: str = "B2B") -> str:
    val = str(raw or "").strip().lower()
    if val in ("opt-in", "optin", "opt_in", "subscribed"):
        return "Opt-in"
    if val in ("cold", "scraped", "outbound"):
        return "Cold"
    if val in ("b2b", "business"):
        return "B2B"
    return default


def _normalize_csv_row(
    raw_row: dict[Any, Any],
    *,
    default_country: str = "",
    default_consent_source: str = "B2B",
) -> dict[str, str]:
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
    country = (
        norm.get("country")
        or norm.get("country_code")
        or norm.get("location")
        or norm.get("geo")
        or default_country
        or ""
    ).strip()
    consent_source = _normalize_consent_source(
        norm.get("consent_source")
        or norm.get("consent")
        or norm.get("lead_source")
        or norm.get("source_type")
        or "",
        default=_normalize_consent_source(default_consent_source, "B2B"),
    )

    return {
        "email": email_val,
        "first_name": first_name,
        "last_name": last_name,
        "company": company,
        "niche": niche,
        "source_url": source_url,
        "country": country,
        "consent_source": consent_source,
    }


def _parse_csv_leads_bytes(
    raw_bytes: bytes,
    *,
    default_country: str = "",
    default_consent_source: str = "B2B",
) -> tuple[list[dict[str, str]], int]:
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
        lead = _normalize_csv_row(
            raw_row,
            default_country=default_country,
            default_consent_source=default_consent_source,
        )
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
            for field in ("first_name", "last_name", "company", "niche", "source_url", "country", "consent_source"):
                val = row.get(field, "")
                if val and val != current.get(field):
                    patch[field] = val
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
                "country": row.get("country", ""),
                "consent_source": row.get("consent_source", "B2B"),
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
async def upload_leads_csv(
    file: UploadFile = File(...),
    consent_source: str = Query(default=""),
    default_country: str = Query(default=""),
    consent_source_form: str = Form(default=""),
    default_country_form: str = Form(default=""),
) -> dict[str, Any]:
    raw_bytes = await file.read()
    resolved_consent = consent_source or consent_source_form or "B2B"
    resolved_country = default_country or default_country_form or ""
    valid_rows, invalid_count = _parse_csv_leads_bytes(
        raw_bytes,
        default_country=resolved_country,
        default_consent_source=resolved_consent,
    )
    saved_leads = await _save_leads_to_pocketbase(valid_rows)

    file_id = f"file_{uuid.uuid4().hex[:12]}"
    filename = file.filename or "leads.csv"
    _save_uploaded_file_record(
        file_id,
        {
            "file_id": file_id,
            "filename": filename,
            "rows": valid_rows,
        },
    )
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

    valid_rows, invalid_count = _parse_csv_leads_bytes(
        raw_bytes,
        default_country=str(body.get("default_country") or ""),
        default_consent_source=str(body.get("consent_source") or "B2B"),
    )
    saved_leads = await _save_leads_to_pocketbase(valid_rows)

    file_id = f"file_{uuid.uuid4().hex[:12]}"
    _save_uploaded_file_record(
        file_id,
        {
            "file_id": file_id,
            "filename": filename,
            "rows": valid_rows,
        },
    )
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

    extracted = _load_uploaded_file_record(extracted_id)
    validated = _load_uploaded_file_record(validated_id)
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
    _save_uploaded_file_record(
        merged_id,
        {
            "file_id": merged_id,
            "filename": "merged_final.csv",
            "rows": matched,
        },
    )
    return {
        "file_id": merged_id,
        "matched": len(matched),
        "unmatched": unmatched,
        "filename": "merged_final.csv",
    }


# ---------------------------------------------------------------------------
# AI Email Pipeline, Real Campaign Dispatch, Tracking & Bounce/Reply Scans
# ---------------------------------------------------------------------------
PIPELINE_STEP_NAMES = [
    "Keyword Intelligence",
    "Relevance Filter",
    "Customer Avatar",
    "Icebreaker AI",
    "Copywriter",
]
PIPELINE_JOBS_CACHE: dict[str, dict[str, Any]] = {}
DISPATCH_TASKS_CACHE: dict[str, dict[str, Any]] = {}


def _build_pipeline_steps_payload(step_index: int, done: bool) -> list[dict[str, str]]:
    return [
        {
            "name": name,
            "state": "complete" if (done or i < step_index) else ("active" if i == step_index else "pending"),
        }
        for i, name in enumerate(PIPELINE_STEP_NAMES)
    ]


async def _load_pipeline_job(job_id: str) -> Optional[dict[str, Any]]:
    if job_id in PIPELINE_JOBS_CACHE:
        return PIPELINE_JOBS_CACHE[job_id]
    recs = await pb.list_records(
        "pipeline_jobs", filter_expr=f'job_id = "{pb_escape(job_id)}"', per_page=1
    )
    if recs:
        rec = recs[0]
        PIPELINE_JOBS_CACHE[job_id] = rec
        return rec
    return None


async def _save_pipeline_job(job: dict[str, Any]) -> None:
    job_id = str(job["job_id"])
    PIPELINE_JOBS_CACHE[job_id] = job
    pb_id = str(job.get("id") or "")
    payload = {
        "job_id": job_id,
        "file_id": str(job.get("file_id") or ""),
        "offer_id": str(job.get("offer_id") or ""),
        "status": str(job.get("status") or "running"),
        "progress": int(job.get("progress") or 0),
        "current_step": str(job.get("current_step") or ""),
        "current_step_index": int(job.get("current_step_index") or 0),
        "leads_in": int(job.get("leads_in") or 0),
        "leads_kept": int(job.get("leads_kept") or 0),
        "leads_removed": int(job.get("leads_removed") or 0),
        "keywords_found": int(job.get("keywords_found") or 0),
        "email_count": int(job.get("email_count") or 0),
        "rows_json": job.get("rows_json") or [],
        "error": str(job.get("error") or ""),
    }
    if pb_id:
        await pb.update_record("pipeline_jobs", pb_id, payload)
    else:
        created = await pb.create_record("pipeline_jobs", payload)
        if created and created.get("id"):
            job["id"] = created["id"]


async def _run_pipeline_job_bg(
    job_id: str,
    raw_rows: list[dict[str, Any]],
    offer: dict[str, Any],
) -> None:
    job = PIPELINE_JOBS_CACHE[job_id]
    offer_id = str(offer.get("id") or "")
    offer_name = str(offer.get("name") or "Partner Offer")
    offer_niche = str(offer.get("niche") or "General")
    landing_url = str(offer.get("landing_funnel_url") or offer.get("url") or offer.get("tracking_url") or "")
    subject_a_tpl = str(offer.get("subject_a") or f"Quick idea for {{{{company}}}} — {offer_name}").strip()
    subject_b_tpl = str(offer.get("subject_b") or f"{{{{first_name}}}}, quick question on {offer_niche.lower()}").strip()

    try:
        goal = await ensure_goal_record()
        leads_in = len(raw_rows)
        job["leads_in"] = leads_in
        job["status"] = "running"
        job["progress"] = 12
        job["current_step_index"] = 0
        job["current_step"] = PIPELINE_STEP_NAMES[0]
        await _save_pipeline_job(job)

        keywords = [offer_niche.lower(), offer_name.lower(), "roi benchmark", "qualified demand"]
        job["keywords_found"] = len(keywords)
        job["progress"] = 28
        job["current_step_index"] = 1
        job["current_step"] = PIPELINE_STEP_NAMES[1]
        await _save_pipeline_job(job)

        kept_rows: list[dict[str, Any]] = []
        removed_count = 0
        generated_rows: list[dict[str, Any]] = []

        total = max(1, len(raw_rows))
        for idx, row in enumerate(raw_rows):
            addr = str(row.get("email") or "").strip().lower()
            if not addr or "@" not in addr:
                removed_count += 1
                continue
            sup = await PolicyEngine.is_globally_suppressed(addr)
            if sup:
                removed_count += 1
                continue

            ctx = await agent.execute_tool(
                "infer_lead_context",
                {
                    "email": addr,
                    "first_name": str(row.get("first_name") or ""),
                    "company_name": str(row.get("company") or ""),
                    "business_niche": str(row.get("niche") or ""),
                    "_quiet": True,
                },
                goal,
            )
            fn = str(ctx.get("first_name") or row.get("first_name") or "there").strip()
            comp = str(ctx.get("company_name") or row.get("company") or "your team").strip()
            bn = str(ctx.get("business_niche") or row.get("niche") or offer_niche).strip()
            src_url = str(row.get("source_url") or "").strip()

            rel = await agent._llm_check_relevance(
                business_niche=bn,
                offer_niche=offer_niche,
                offer_name=offer_name,
                company_name=comp,
                lead_email=addr,
                source_url=src_url,
            )
            if rel.get("action") == "skip" or not rel.get("relevant"):
                removed_count += 1
                continue

            kept_rows.append(row)
            buyer_stage, stage_reason = _infer_buyer_stage(
                {"email": addr, "company": comp, "niche": bn, "source_url": src_url},
                offer_niche=offer_niche,
                offer_name=offer_name,
            )
            intent_score = int(rel.get("relevance_score") or (86 if buyer_stage == "Decision" else 74))

            ice = await agent.execute_tool(
                "write_icebreaker",
                {
                    "first_name": fn,
                    "company_name": comp,
                    "business_niche": bn,
                    "offer_name": offer_name,
                    "offer_niche": offer_niche,
                    "lead_email": addr,
                    "_quiet": True,
                },
                goal,
            )
            icebreaker = str(ice.get("icebreaker") or "")

            subj_gen, body_text = await agent._generate_personalized_email(
                first_name=fn,
                company_name=comp,
                business_niche=bn,
                icebreaker=icebreaker,
                offer_name=offer_name,
                offer_niche=offer_niche,
                ab_hook=subject_a_tpl,
                tracked_link=landing_url,
                sequence_step=1,
                max_sequence_steps=DEFAULT_SEQUENCE_STEPS,
                buyer_stage=buyer_stage,
            )
            subj_a = (
                subject_a_tpl.replace("{{company}}", comp).replace("{{first_name}}", fn)
                if "{{" in subject_a_tpl
                else subj_gen
            )
            subj_b = (
                subject_b_tpl.replace("{{company}}", comp).replace("{{first_name}}", fn)
                if "{{" in subject_b_tpl
                else f"{fn} — quick {bn.lower()} benchmark for {comp}"
            )
            generated_rows.append(
                {
                    "email": addr,
                    "first_name": fn,
                    "last_name": str(row.get("last_name") or ""),
                    "company": comp,
                    "city": str(row.get("city") or ""),
                    "state": str(row.get("state") or ""),
                    "buyer_stage": buyer_stage,
                    "avatar_reason": stage_reason,
                    "intent_score": intent_score,
                    "landing_funnel_url": landing_url,
                    "icebreaker": icebreaker,
                    "keyword": keywords[idx % len(keywords)],
                    "sequence_number": 1,
                    "day": 1,
                    "subject_a": subj_a,
                    "subject_b": subj_b,
                    "email_body": body_text,
                    "offer_id": offer_id,
                }
            )

            frac = (idx + 1) / total
            step_idx = min(4, 2 + int(frac * 2.9))
            job["progress"] = min(95, 30 + int(frac * 65))
            job["current_step_index"] = step_idx
            job["current_step"] = PIPELINE_STEP_NAMES[step_idx]
            job["leads_kept"] = len(kept_rows)
            job["leads_removed"] = removed_count
            job["email_count"] = len(generated_rows)

        job["status"] = "complete"
        job["progress"] = 100
        job["current_step"] = "Complete"
        job["current_step_index"] = len(PIPELINE_STEP_NAMES) - 1
        job["leads_kept"] = len(kept_rows)
        job["leads_removed"] = removed_count
        job["email_count"] = len(generated_rows)
        job["rows_json"] = generated_rows
        await _save_pipeline_job(job)
    except Exception as exc:
        logger.exception("Pipeline job %s failed", job_id)
        job["status"] = "failed"
        job["error"] = str(exc)
        await _save_pipeline_job(job)


@app.post("/api/process/{file_id}")
async def start_pipeline_process_route(
    file_id: str,
    offer_id: str = Query(default=""),
) -> dict[str, Any]:
    await pb.ensure_schema_extensions()
    file_rec = _load_uploaded_file_record(file_id)
    if file_rec and file_rec.get("rows"):
        raw_rows = list(file_rec["rows"])
    else:
        pb_leads = await pb.list_all_records("leads", sort="-created")
        if not pb_leads:
            raise HTTPException(
                status_code=404,
                detail="Uploaded/merged file not found and no leads exist in PocketBase.",
            )
        raw_rows = pb_leads[:250]

    offer: Optional[dict[str, Any]] = None
    if offer_id:
        offer = await pb.get_record("offers", offer_id)
    if not offer:
        offers = await pb.list_records("offers", sort="-created", per_page=1)
        offer = offers[0] if offers else {"id": offer_id or "off_default", "name": "CPA Partner Offer", "niche": "General"}

    job_id = f"job_{uuid.uuid4().hex[:12]}"
    job_rec: dict[str, Any] = {
        "job_id": job_id,
        "file_id": file_id,
        "offer_id": str(offer.get("id") or offer_id),
        "status": "pending",
        "progress": 5,
        "current_step": PIPELINE_STEP_NAMES[0],
        "current_step_index": 0,
        "leads_in": len(raw_rows),
        "leads_kept": 0,
        "leads_removed": 0,
        "keywords_found": 0,
        "email_count": 0,
        "rows_json": [],
        "error": "",
    }
    await _save_pipeline_job(job_rec)
    asyncio.create_task(_run_pipeline_job_bg(job_id, raw_rows, offer))
    return {"job_id": job_id, "status": "pending", "file_id": file_id}


@app.get("/api/status/{job_id}")
async def get_pipeline_status_route(job_id: str) -> dict[str, Any]:
    await pb.ensure_schema_extensions()
    job = await _load_pipeline_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Pipeline job not found")
    status = str(job.get("status") or "running")
    done = status == "complete"
    step_idx = int(job.get("current_step_index") or 0)
    return {
        "job_id": job_id,
        "status": status,
        "progress": int(job.get("progress") or 0),
        "current_step": str(job.get("current_step") or PIPELINE_STEP_NAMES[0]),
        "current_step_index": step_idx,
        "steps": _build_pipeline_steps_payload(step_idx, done),
        "email_count": int(job.get("email_count") or 0) if done else None,
        "leads_in": int(job.get("leads_in") or 0),
        "leads_kept": int(job.get("leads_kept") or 0),
        "leads_removed": int(job.get("leads_removed") or 0),
        "keywords_found": int(job.get("keywords_found") or 0),
        "error": str(job.get("error") or "") or None,
    }


@app.get("/api/results/{job_id}")
async def get_pipeline_results_route(job_id: str) -> list[dict[str, Any]]:
    await pb.ensure_schema_extensions()
    job = await _load_pipeline_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Pipeline job not found")
    if job.get("status") != "complete":
        raise HTTPException(
            status_code=409,
            detail=f"Pipeline still {job.get('status')} ({job.get('progress', 0)}%). Wait for completion.",
        )
    rows = job.get("rows_json")
    return list(rows) if isinstance(rows, list) else []


@app.get("/api/download/{job_id}")
async def download_pipeline_results_csv(job_id: str) -> Response:
    await pb.ensure_schema_extensions()
    job = await _load_pipeline_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Pipeline job not found")
    rows = job.get("rows_json") if isinstance(job.get("rows_json"), list) else []
    cols = [
        "email", "first_name", "last_name", "company", "buyer_stage",
        "intent_score", "icebreaker", "keyword", "day", "subject_a", "subject_b", "email_body",
    ]
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=cols, extrasaction="ignore")
    writer.writeheader()
    for row in rows:
        if isinstance(row, dict):
            writer.writerow(row)
    return Response(
        content=buf.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="results_{job_id}.csv"'},
    )


async def _run_campaign_dispatch_bg(
    campaign_id: str,
    rows: list[dict[str, Any]],
    senders: list[dict[str, Any]],
    *,
    offer: dict[str, Any],
    day: int,
    limit: int,
    pool: Optional[dict[str, Any]],
    seed_emails: list[str],
    min_delay: float,
    max_delay: float,
    ab_split_cfg: dict[str, Any],
) -> None:
    tracker = DISPATCH_TASKS_CACHE[campaign_id]
    goal = await ensure_goal_record()
    app_settings = await _get_app_settings()
    pol_rows = await pb.list_records("domain_policies", per_page=100)
    domain_policies = {
        str(p.get("domain") or "").lower(): p for p in pol_rows if p.get("domain")
    }
    pool_strategy = str((pool or {}).get("strategy") or "round_robin")
    pool_last_idx = int((pool or {}).get("last_sender_index") or -1)
    prev_domain = ""
    domain_last_step: dict[str, int] = {}

    offer_id = str(offer.get("id") or "")
    dest_url = str(offer.get("tracking_url") or offer.get("landing_funnel_url") or offer.get("url") or "")
    experiment_id = str(ab_split_cfg.get("experiment_id") or "").strip()
    winner_var = ab_split_cfg.get("winner_variant")
    promoted_subj = str(ab_split_cfg.get("promoted_subject") or "").strip()
    try:
        split_ratio = float(ab_split_cfg.get("split_ratio") if ab_split_cfg.get("split_ratio") is not None else 0.5)
    except Exception:
        split_ratio = 0.5
    split_ratio = max(0.05, min(0.95, split_ratio))
    sent_a_inc = 0
    sent_b_inc = 0

    target_rows = rows[: max(1, limit)]
    tracker["remaining"] = len(target_rows)
    tracker["current_step"] = f"Delivering day {day} emails…"
    cap_reached = False
    last_error = ""

    for idx, row in enumerate(target_rows):
        to_email = str(row.get("email") or "").strip().lower()
        if not to_email or "@" not in to_email:
            tracker["failed"] += 1
            tracker["remaining"] = max(0, tracker["remaining"] - 1)
            continue

        if await PolicyEngine.is_globally_suppressed(to_email):
            tracker["failed"] += 1
            tracker["remaining"] = max(0, tracker["remaining"] - 1)
            continue

        # Geo-compliance & consent enforcement on batch dispatch rows
        row_country = str(row.get("country") or "").strip()
        allowed_locs = str(offer.get("allowed_locations") or "").strip()
        if allowed_locs and row_country and not _lead_matches_locations(row_country, allowed_locs):
            tracker["failed"] += 1
            tracker["remaining"] = max(0, tracker["remaining"] - 1)
            continue
        row_consent = str(row.get("consent_source") or "B2B").strip().lower()
        if row_consent == "cold" and (
            str(offer.get("offer_type") or "").upper() == "SOI"
            or "opt-in only" in str(offer.get("description") or "").lower()
        ):
            tracker["failed"] += 1
            tracker["remaining"] = max(0, tracker["remaining"] - 1)
            continue

        chosen_sender, next_idx, chosen_dom = _select_next_pool_sender(
            senders,
            pool_strategy,
            pool_last_idx,
            prev_domain,
            domain_last_step,
            idx + 1,
            domain_policies,
            goal,
        )
        if not chosen_sender:
            cap_reached = True
            tracker["current_step"] = "Daily warm-up / safety cap reached across senders"
            break

        if winner_var in ("A", "B"):
            variant: Literal["A", "B"] = "A" if winner_var == "A" else "B"
        elif abs(split_ratio - 0.5) < 0.01:
            variant = "A" if (idx % 2 == 0) else "B"
        else:
            variant = "A" if ((idx + 0.5) / max(1, len(target_rows))) < split_ratio else "B"

        if promoted_subj and winner_var in ("A", "B"):
            subject = promoted_subj
        else:
            exp_sub_a = str(ab_split_cfg.get("subject_a") or "").strip()
            exp_sub_b = str(ab_split_cfg.get("subject_b") or "").strip()
            candidate_a = str(row.get("subject_a") or exp_sub_a).strip()
            candidate_b = str(row.get("subject_b") or exp_sub_b or candidate_a).strip()
            subject = (candidate_a if variant == "A" else candidate_b) or f"Quick note for {row.get('company') or 'your team'}"

        body_text = str(row.get("email_body") or "").strip()
        click_id = uuid.uuid4().hex[:14]
        tracked_link = _build_tracked_link(click_id, app_settings) if dest_url else ""
        pixel_url = f"{_resolve_public_api_base(app_settings)}/api/open/{click_id}"
        if tracked_link and dest_url and dest_url in body_text:
            body_text = body_text.replace(dest_url, tracked_link)
        elif tracked_link and tracked_link not in body_text:
            body_text = f"{body_text}\n\nLearn more: {tracked_link}"

        compliance_footer = _build_compliance_footer(click_id, app_settings)
        if compliance_footer and f"/api/unsubscribe/{click_id}" not in body_text:
            body_text = f"{body_text.rstrip()}\n\n{compliance_footer}"

        escaped_lines = "<br/>".join(
            html_stdlib.escape(line) for line in body_text.splitlines()
        )
        html_body = (
            "<html><body>"
            f"<div style=\"font-family:sans-serif;font-size:14px;line-height:1.5;\">{escaped_lines}</div>"
            f"<img src=\"{html_stdlib.escape(pixel_url)}\" width=\"1\" height=\"1\" alt=\"\" style=\"display:none;\" />"
            "</body></html>"
        )

        ok, err_detail = await send_smtp_email(
            chosen_sender,
            to_email,
            subject,
            body_text,
            html_body=html_body,
            click_id=click_id,
        )
        if ok:
            tracker["sent"] += 1
            if variant == "A":
                sent_a_inc += 1
            else:
                sent_b_inc += 1
            pool_last_idx = next_idx
            prev_domain = chosen_dom
            now_ts = iso_now()
            await pb.create_record(
                "click_events",
                {
                    "click_id": click_id,
                    "campaign_id": campaign_id,
                    "offer_id": offer_id,
                    "experiment_id": experiment_id,
                    "lead_email": to_email,
                    "destination_url": dest_url,
                    "variant": variant,
                    "sent_at": now_ts,
                    "opened_at": "",
                    "clicked_at": "",
                    "open_count": 0,
                    "click_count": 0,
                },
            )
            chosen_sender["sent_today"] = int(chosen_sender.get("sent_today") or 0) + 1
            if chosen_sender.get("id"):
                await pb.update_record(
                    "senders", chosen_sender["id"], {"sent_today": chosen_sender["sent_today"]}
                )
            lead_recs = await pb.list_records(
                "leads", filter_expr=f'email = "{pb_escape(to_email)}"', per_page=1
            )
            if lead_recs:
                await pb.update_record(
                    "leads",
                    lead_recs[0]["id"],
                    {
                        "last_emailed_at": now_ts,
                        "last_offer_id": offer_id,
                        "click_id": click_id,
                        "sequence_status": f"step_{day}",
                        "sequence_step": day,
                    },
                )
            if idx == 0 and seed_emails:
                for seed_addr in seed_emails[:5]:
                    await send_smtp_email(
                        chosen_sender,
                        seed_addr,
                        f"[SEED] {subject}",
                        body_text,
                        html_body=html_body,
                    )
        else:
            tracker["failed"] += 1
            if err_detail:
                last_error = str(err_detail)

        tracker["remaining"] = max(0, len(target_rows) - (idx + 1))
        await pb.update_record(
            "campaigns",
            campaign_id,
            {
                "sent_today": tracker["sent"],
                "failed_count": tracker["failed"],
                "current_step": tracker["current_step"],
            },
        )
        if idx + 1 < len(target_rows):
            wait_secs = max(0.2, min(5.0, float(min_delay or 1.0)))
            await asyncio.sleep(wait_secs)

    tracker["status"] = "complete"
    tracker["remaining"] = 0
    if tracker["sent"] == 0:
        if cap_reached:
            tracker["current_step"] = "Daily warm-up / safety cap reached across senders (0 sent)"
        elif last_error:
            tracker["current_step"] = f"Delivery failed: {last_error[:140]}"
        else:
            tracker["current_step"] = f"Day {day} finished (0 sent, {tracker['failed']} skipped/failed)"
    else:
        tracker["current_step"] = f"Day {day} delivered ({tracker['sent']} sent)"
    await pb.update_record(
        "campaigns",
        campaign_id,
        {
            "dispatch_status": "complete",
            "sent_today": tracker["sent"],
            "failed_count": tracker["failed"],
            "current_step": tracker["current_step"],
        },
    )
    if pool and pool.get("id") and tracker["sent"] > 0:
        await pb.update_record(
            "rotation_pools",
            pool["id"],
            {
                "last_sender_index": pool_last_idx,
                "total_sent": int(pool.get("total_sent") or 0) + tracker["sent"],
            },
        )
    if experiment_id and (sent_a_inc > 0 or sent_b_inc > 0):
        exp_rec = await pb.get_record("experiments", experiment_id)
        if exp_rec:
            await pb.update_record(
                "experiments",
                experiment_id,
                {
                    "sent_a": int(exp_rec.get("sent_a") or 0) + sent_a_inc,
                    "sent_b": int(exp_rec.get("sent_b") or 0) + sent_b_inc,
                },
            )
    if tracker["sent"] > 0:
        await _sync_campaign_and_experiment_engagement(campaign_id, experiment_id)


@app.post("/api/campaigns/send_day")
async def send_campaign_day_route(request: Request) -> dict[str, Any]:
    await pb.ensure_schema_extensions()
    body = await request.json()
    job_id = str(body.get("job_id") or "").strip()
    sender_id = str(body.get("sender_id") or "").strip()
    pool_id = str(body.get("pool_id") or "").strip()
    day = max(1, int(body.get("day") or 1))
    limit = max(1, int(body.get("limit") or 50))

    job = await _load_pipeline_job(job_id) if job_id else None
    if not job:
        raise HTTPException(status_code=404, detail="Pipeline job not found")
    rows = job.get("rows_json") if isinstance(job.get("rows_json"), list) else []
    if not rows:
        raise HTTPException(status_code=400, detail="Pipeline job has no generated emails")

    all_senders = await pb.list_records("senders", per_page=100)
    pool: Optional[dict[str, Any]] = None
    selected_senders: list[dict[str, Any]] = []
    if pool_id:
        pool = await pb.get_record("rotation_pools", pool_id)
        pool_sids = set(str(x) for x in ((pool or {}).get("sender_ids") or body.get("sender_ids") or []))
        selected_senders = [s for s in all_senders if s.get("id") in pool_sids]
    if not selected_senders and sender_id:
        selected_senders = [s for s in all_senders if s.get("id") == sender_id]
    if not selected_senders:
        selected_senders = [s for s in all_senders if str(s.get("status") or "active").lower() != "paused"]
    if not selected_senders:
        raise HTTPException(status_code=400, detail="No active SMTP sender configured in /senders")

    offer_id = str(job.get("offer_id") or "")
    offer = (await pb.get_record("offers", offer_id)) if offer_id else None
    offer = offer or {"id": offer_id or "off_default", "name": "CPA Partner Offer", "niche": "General", "payout": 0}

    primary_sender = selected_senders[0]
    trigger_mode = str(body.get("trigger_mode") or "immediate").strip().lower()
    opt_start = str(body.get("optimal_window_start") or "").strip()
    opt_end = str(body.get("optimal_window_end") or "").strip()
    opt_tz = str(body.get("timezone") or "").strip()
    sched_time = str(body.get("scheduled_send_time") or "").strip()
    optimal_window_str = (
        f"{opt_start}-{opt_end} {opt_tz}".strip()
        if trigger_mode == "optimal" and (opt_start or opt_end)
        else sched_time
    )
    experiment_id = str(body.get("experiment_id") or "").strip()
    seed_emails = [
        str(e).strip().lower()
        for e in (body.get("seed_emails") or body.get("cc_emails") or [])
        if "@" in str(e)
    ]
    camp_rec = await pb.create_record(
        "campaigns",
        {
            "offer_id": str(offer.get("id") or offer_id),
            "offer_name": str(offer.get("name") or "CPA Partner Offer"),
            "niche": str(offer.get("niche") or "General"),
            "cpa_payout_usd": float(offer.get("payout") or offer.get("cpa_payout_usd") or 0),
            "status": "running",
            "status_reason": f"Day {day} wave dispatched via {primary_sender.get('label') or primary_sender.get('from_email')}",
            "sender_id": str(primary_sender.get("id") or sender_id),
            "sender_label": str(primary_sender.get("label") or "Primary Sender"),
            "sender_email": str(primary_sender.get("from_email") or primary_sender.get("username") or ""),
            "rotation_pool_id": pool_id,
            "experiment_id": experiment_id,
            "trigger_mode": trigger_mode,
            "seed_emails": seed_emails,
            "job_id": job_id,
            "day": day,
            "total_target": min(limit, len(rows)),
            "sent_today": 0,
            "failed_count": 0,
            "today_limit": limit,
            "dispatch_status": "sending",
            "current_step": f"Delivering day {day} emails…",
            "optimal_send_window": optimal_window_str,
            "ab_variant_a": str(body.get("subject_a") or ""),
            "ab_variant_b": str(body.get("subject_b") or ""),
            "ab_winner": str(body.get("winner_variant") or "Testing"),
        },
    )
    if not camp_rec:
        raise HTTPException(status_code=500, detail="Could not create campaign record in PocketBase")

    campaign_id = str(camp_rec["id"])
    DISPATCH_TASKS_CACHE[campaign_id] = {
        "status": "sending",
        "sent": 0,
        "failed": 0,
        "remaining": min(limit, len(rows)),
        "current_step": f"Delivering day {day} emails…",
    }
    asyncio.create_task(
        _run_campaign_dispatch_bg(
            campaign_id,
            rows,
            selected_senders,
            offer=offer,
            day=day,
            limit=limit,
            pool=pool,
            seed_emails=seed_emails,
            min_delay=float(body.get("min_delay_seconds") or 1.0),
            max_delay=float(body.get("max_delay_seconds") or 2.0),
            ab_split_cfg={
                "experiment_id": experiment_id,
                "winner_variant": body.get("winner_variant"),
                "promoted_subject": body.get("promoted_subject"),
                "split_ratio": body.get("split_ratio"),
                "subject_a": body.get("subject_a"),
                "subject_b": body.get("subject_b"),
            },
        )
    )
    return {"campaign_id": campaign_id, "status": "sending", "day": day}


@app.get("/api/campaigns/{campaign_id}/status")
async def get_campaign_dispatch_status_route(campaign_id: str) -> dict[str, Any]:
    if campaign_id in DISPATCH_TASKS_CACHE:
        return DISPATCH_TASKS_CACHE[campaign_id]
    camp = await pb.get_record("campaigns", campaign_id)
    if not camp:
        raise HTTPException(status_code=404, detail="Campaign not found")
    sent = int(camp.get("sent_today") or 0)
    failed = int(camp.get("failed_count") or 0)
    target = int(camp.get("total_target") or sent + failed)
    remaining = max(0, target - sent - failed)
    status = str(camp.get("dispatch_status") or ("complete" if remaining == 0 else "sending"))
    return {
        "status": status,
        "sent": sent,
        "failed": failed,
        "remaining": remaining,
        "current_step": str(camp.get("current_step") or ("Delivered" if status == "complete" else "Sending…")),
    }


@app.post("/api/results/send")
async def trigger_results_wave_route(request: Request) -> dict[str, Any]:
    body = await request.json()
    campaign_id = str(body.get("campaign_id") or "").strip()
    if campaign_id and not campaign_id.startswith("cmp_"):
        camp = await pb.get_record("campaigns", campaign_id)
        if camp:
            goal = await ensure_goal_record()
            res = await agent.execute_tool("generate_and_dispatch_wave", {"campaign_id": campaign_id, "max_leads": 10}, goal)
            return {"ok": True, **res}
    await log_decision(
        campaign_id=campaign_id,
        campaign_name=str(body.get("strategy_action") or body.get("scheduled_task_id") or "Scheduled Wave"),
        category="personalization",
        tool_name="results_send_trigger",
        policy_status="allowed",
        policy_note="Scheduled dispatch / strategy rule trigger logged",
        what="Executed scheduled dispatch check",
        why="Triggered from Scheduler or Strategy Rule",
        result="Logged in PocketBase",
        duration_ms=25,
        raw_payload=body if isinstance(body, dict) else {},
    )
    return {"ok": True, "triggered": True}


@app.get("/api/tracking/{campaign_id}")
async def get_campaign_tracking_events_route(campaign_id: str) -> dict[str, Any]:
    await pb.ensure_schema_extensions()
    clean_cid = campaign_id.strip()
    filter_expr = await _resolve_campaign_filter(clean_cid)
    clicks = await pb.list_all_records("click_events", filter_expr=filter_expr, sort="-created")
    replies = await pb.list_all_records("inbound_replies", filter_expr=filter_expr, sort="-created")
    events: list[dict[str, str]] = []
    for ev in clicks:
        email_addr = str(ev.get("lead_email") or "").strip()
        if not email_addr:
            continue
        opened_at = str(ev.get("opened_at") or "").strip()
        clicked_at = str(ev.get("clicked_at") or "").strip()
        if opened_at or int(ev.get("open_count") or 0) > 0:
            events.append({"type": "open", "email": email_addr, "time": opened_at or str(ev.get("updated") or ev.get("created") or iso_now())})
        if clicked_at or int(ev.get("click_count") or 0) > 0:
            events.append({"type": "click", "email": email_addr, "time": clicked_at or str(ev.get("updated") or ev.get("created") or iso_now())})
    for rep in replies:
        email_addr = str(rep.get("lead_email") or "").strip()
        if email_addr:
            events.append({"type": "reply", "email": email_addr, "time": str(rep.get("created") or iso_now())})
    events.sort(key=lambda x: x["time"], reverse=True)
    return {"events": events}


@app.post("/api/bounces/scan")
async def scan_bounces_route(request: Request) -> dict[str, Any]:
    try:
        body = await request.json()
    except Exception:
        body = {}
    sid = str(body.get("sender_id") or "").strip() if isinstance(body, dict) else ""
    poll_res = await poll_inboxes_detailed(sid)
    campaigns = await pb.list_records("campaigns", per_page=100)
    pol_rows = await pb.list_records("domain_policies", per_page=100)
    domain_policies = {str(p.get("domain") or "").lower(): p for p in pol_rows if p.get("domain")}
    paused_decs = await PolicyEngine.enforce_bounce_kill_switches(campaigns, domain_policies)
    suppressions = await pb.list_records("global_suppressions", per_page=200)
    return {
        "ok": len(poll_res["errors"]) == 0,
        "newly_processed": poll_res["processed"],
        "scanned_inboxes": poll_res["scanned_inboxes"],
        "errors": poll_res["errors"],
        "suppressed": len(suppressions),
        "auto_paused": len(paused_decs),
        "scanned": max(poll_res["scanned_inboxes"], len(campaigns)),
        "sender_id": sid or None,
    }


@app.post("/api/replies/scan")
async def scan_replies_route(request: Request) -> dict[str, Any]:
    try:
        body = await request.json()
    except Exception:
        body = {}
    sid = str(body.get("sender_id") or "").strip() if isinstance(body, dict) else ""
    poll_res = await poll_inboxes_detailed(sid)
    processed = int(poll_res["processed"])
    return {
        "ok": len(poll_res["errors"]) == 0,
        "newly_processed": processed,
        "scanned_inboxes": poll_res["scanned_inboxes"],
        "errors": poll_res["errors"],
        "replied": processed,
        "auto_paused": processed,
        "scanned": poll_res["scanned_inboxes"],
        "sender_id": sid or None,
    }


@app.get("/api/leads")
async def list_leads_route() -> list[dict[str, Any]]:
    leads, suppressions, click_events, inbound_replies = await asyncio.gather(
        pb.list_all_records("leads", sort="-created"),
        pb.list_all_records("global_suppressions"),
        pb.list_all_records("click_events"),
        pb.list_all_records("inbound_replies"),
    )
    suppressed_emails = {
        str(s.get("email") or "").strip().lower()
        for s in suppressions
        if s.get("email")
    }

    engagement_by_email: dict[str, dict[str, Any]] = {}
    for ev in click_events:
        addr = str(ev.get("lead_email") or "").strip().lower()
        if not addr:
            continue
        bucket = engagement_by_email.setdefault(
            addr, {"opens": 0, "clicks": 0, "replies": 0, "latest": ""}
        )
        click_n = max(int(ev.get("click_count") or 0), 1 if str(ev.get("clicked_at") or "").strip() else 0)
        open_n = max(
            int(ev.get("open_count") or 0),
            1 if (str(ev.get("opened_at") or "").strip() or click_n > 0) else 0,
        )
        bucket["opens"] += open_n
        bucket["clicks"] += click_n
        for ts_key in ("clicked_at", "opened_at", "sent_at", "updated", "created"):
            ts = str(ev.get(ts_key) or "").strip()
            if ts and ts > bucket["latest"]:
                bucket["latest"] = ts

    for rep in inbound_replies:
        addr = str(rep.get("lead_email") or "").strip().lower()
        if not addr:
            continue
        if str(rep.get("classification") or "").strip().lower() == "bounce":
            continue
        bucket = engagement_by_email.setdefault(
            addr, {"opens": 0, "clicks": 0, "replies": 0, "latest": ""}
        )
        bucket["replies"] += 1
        ts = str(rep.get("created") or "").strip()
        if ts and ts > bucket["latest"]:
            bucket["latest"] = ts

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
        eng = engagement_by_email.get(addr, {"opens": 0, "clicks": 0, "replies": 0, "latest": ""})
        enriched.append(
            {
                **rec,
                "status": "skipped" if is_skipped else "active",
                "sequence_status": "suppressed" if is_suppressed and raw_status not in ("skipped", "bounced") else (rec.get("sequence_status") or "new"),
                "open_count": int(eng["opens"]),
                "click_count": int(eng["clicks"]),
                "reply_count": int(eng["replies"]),
                "latest_engagement_at": eng["latest"] or str(rec.get("updated") or rec.get("created") or ""),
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
    if "country" in body:
        patch["country"] = str(body.get("country") or "").strip()
    if "consent_source" in body:
        patch["consent_source"] = _normalize_consent_source(body.get("consent_source"), "B2B")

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
            parsed = _safe_json_object(resp.choices[0].message.content)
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


# ---------------------------------------------------------------------------
# Smart Segments, Reverse-Engineered Goal, KumoMTA Webhook & 1-Click Launch
# ---------------------------------------------------------------------------
@app.get("/api/segment-promotions")
async def list_segment_promotions_route() -> dict[str, Any]:
    await pb.ensure_schema_extensions()
    items = await pb.list_records("segment_promotions", sort="-created", per_page=100)
    return {"promotions": items, "items": items}


@app.post("/api/segments/sync")
async def sync_segments_route() -> dict[str, Any]:
    res = await _run_hot_lead_sort(triggered_by="manual_sync")
    return {"ok": True, **res}


@app.post("/api/segments/move")
async def move_lead_segment_route(request: Request) -> dict[str, Any]:
    await pb.ensure_schema_extensions()
    body = await request.json()
    lead_id = str(body.get("lead_id") or "").strip()
    target_segment = str(body.get("to_segment") or "").strip()
    if not lead_id or not target_segment:
        raise HTTPException(status_code=400, detail="lead_id and to_segment are required")
    lead = await pb.get_record("leads", lead_id)
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    existing_tags = lead.get("smart_tags") if isinstance(lead.get("smart_tags"), list) else []
    prev_segment = str(body.get("from_segment") or (existing_tags[0] if existing_tags else lead.get("buyer_stage") or "Unassigned"))
    next_tags = [target_segment] + [str(t) for t in existing_tags if str(t) != target_segment][:4]
    updated = await pb.update_record("leads", lead_id, {"smart_tags": next_tags})
    promo = await pb.create_record(
        "segment_promotions",
        {
            "lead_id": lead_id,
            "lead_email": str(lead.get("email") or ""),
            "from_segment": prev_segment,
            "to_segment": target_segment,
            "reason": str(body.get("reason") or "Manual segment move"),
            "triggered_by": "manual",
            "created_at": iso_now(),
        },
    )
    return {"ok": True, "lead": updated or lead, "promotion": promo}


@app.post("/api/goal/reverse-engineer")
async def reverse_engineer_goal_route(request: Request) -> dict[str, Any]:
    body = await request.json()
    target_monthly_profit_usd = max(100.0, float(body.get("target_monthly_profit_usd") or 5000))
    payout = float(body.get("offer_payout_usd") or 0)
    if payout <= 0 and body.get("offer_id"):
        offer = await pb.get_record("offers", str(body["offer_id"]))
        if offer:
            payout = _offer_float(offer.get("cpa_payout_usd") or offer.get("payout"), 0.0)
    payout = max(1.0, payout or 5.0)
    open_rate_pct = max(1.0, min(95.0, float(body.get("open_rate_pct") or 38.0)))
    ctr_pct = max(0.2, min(50.0, float(body.get("ctr_pct") or 4.5)))
    cvr_pct = max(0.2, min(80.0, float(body.get("conversion_rate_pct") or 10.0)))
    per_inbox_daily = max(10, min(100, int(body.get("emails_per_inbox_per_day") or 40)))
    inboxes_per_domain = max(1, min(10, int(body.get("inboxes_per_domain") or 3)))

    required_conversions = max(1, math.ceil(target_monthly_profit_usd / payout))
    required_clicks = max(required_conversions, math.ceil(required_conversions / (cvr_pct / 100.0)))
    required_opens = max(required_clicks, math.ceil(required_clicks / (ctr_pct / 100.0)))
    required_monthly_sends = max(required_opens, math.ceil(required_opens / (open_rate_pct / 100.0)))
    required_daily_sends = max(1, math.ceil(required_monthly_sends / 30.0))
    required_inboxes = max(1, math.ceil(required_daily_sends / per_inbox_daily))
    required_domains = max(1, math.ceil(required_inboxes / inboxes_per_domain))

    return {
        "ok": True,
        "target_monthly_profit_usd": round(target_monthly_profit_usd, 2),
        "offer_payout_usd": round(payout, 2),
        "required_conversions": required_conversions,
        "required_clicks": required_clicks,
        "required_opens": required_opens,
        "required_monthly_sends": required_monthly_sends,
        "required_daily_sends": required_daily_sends,
        "required_inboxes": required_inboxes,
        "required_domains": required_domains,
        "assumptions": {
            "open_rate_pct": open_rate_pct,
            "ctr_pct": ctr_pct,
            "conversion_rate_pct": cvr_pct,
            "emails_per_inbox_per_day": per_inbox_daily,
            "inboxes_per_domain": inboxes_per_domain,
        },
    }


@app.post("/api/kumomta/webhook")
async def kumomta_webhook_route(request: Request) -> dict[str, Any]:
    await pb.ensure_schema_extensions()
    raw_body = await request.json()
    events = raw_body if isinstance(raw_body, list) else (raw_body.get("events") if isinstance(raw_body.get("events"), list) else [raw_body])

    processed = 0
    suppressed = 0
    affected_campaigns: set[str] = set()
    for ev in events:
        if not isinstance(ev, dict):
            continue
        ev_type = str(ev.get("type") or ev.get("event") or ev.get("kind") or "").strip().lower()
        recipient = str(ev.get("recipient") or ev.get("email") or ev.get("rcpt_to") or "").strip().lower()
        campaign_id = str(ev.get("campaign_id") or "").strip()
        if not recipient or "@" not in recipient:
            continue
        processed += 1
        is_hard_bounce = ev_type in ("bounce", "hard_bounce", "hardbounce", "rejection", "failed")
        is_complaint = ev_type in ("complaint", "feedback", "fbl", "spam")
        if is_hard_bounce or is_complaint:
            reason = "kumomta_complaint" if is_complaint else "kumomta_hard_bounce"
            await PolicyEngine.add_global_suppression(recipient, reason, campaign_id)
            suppressed += 1
            leads = await pb.list_records(
                "leads", filter_expr=f'email = "{pb_escape(recipient)}"', per_page=5
            )
            for lead in leads:
                if lead.get("last_offer_id") and not campaign_id:
                    camps = await pb.list_records(
                        "campaigns",
                        filter_expr=f'offer_id = "{pb_escape(str(lead["last_offer_id"]))}"',
                        per_page=1,
                    )
                    if camps:
                        campaign_id = str(camps[0]["id"])
                await pb.update_record(
                    "leads",
                    lead["id"],
                    {
                        "sequence_paused": True,
                        "sequence_status": "bounced" if is_hard_bounce else "suppressed",
                    },
                )
            if campaign_id:
                affected_campaigns.add(campaign_id)
                await pb.create_record(
                    "inbound_replies",
                    {
                        "campaign_id": campaign_id,
                        "lead_email": recipient,
                        "lead_name": recipient.split("@")[0],
                        "company": "",
                        "subject": f"KumoMTA {ev_type}",
                        "body_snippet": str(ev.get("response") or ev.get("reason") or ev_type)[:400],
                        "classification": "bounce",
                        "ai_action": f"Suppressed via KumoMTA webhook ({reason})",
                        "sequence_paused": True,
                        "processed": True,
                    },
                )

    if affected_campaigns:
        campaigns = await pb.list_records("campaigns", per_page=100)
        pol_rows = await pb.list_records("domain_policies", per_page=100)
        dom_policies = {str(p.get("domain") or "").lower(): p for p in pol_rows if p.get("domain")}
        replies = await pb.list_all_records("inbound_replies")
        bounces_by_camp: dict[str, int] = {}
        for rep in replies:
            if str(rep.get("classification") or "").lower() == "bounce":
                cid = str(rep.get("campaign_id") or "").strip()
                if cid:
                    bounces_by_camp[cid] = bounces_by_camp.get(cid, 0) + 1
        for camp in campaigns:
            cid = str(camp.get("id") or "")
            if cid in affected_campaigns:
                sent = max(1, int(camp.get("sent_today") or 0), int(camp.get("ab_sample_size") or 0))
                rate = round((bounces_by_camp.get(cid, 1) / sent) * 100.0, 2)
                camp["bounce_rate_pct"] = rate
                await pb.update_record("campaigns", cid, {"bounce_rate_pct": rate})
        await PolicyEngine.enforce_bounce_kill_switches(campaigns, dom_policies)

    return {"ok": True, "processed": processed, "suppressed": suppressed, "affected_campaigns": len(affected_campaigns)}


@app.post("/api/launch/one-click")
async def one_click_launch_route(request: Request) -> dict[str, Any]:
    await pb.ensure_schema_extensions()
    body = await request.json()
    offer_id = str(body.get("offer_id") or "").strip()
    sender_id = str(body.get("sender_id") or "").strip()
    pool_id = str(body.get("pool_id") or "").strip()
    max_leads = min(20, max(1, int(body.get("max_leads") or 10)))

    offer: Optional[dict[str, Any]] = await pb.get_record("offers", offer_id) if offer_id else None
    if not offer:
        offers = await pb.list_records("offers", sort="-created", per_page=5)
        if not offers:
            raise HTTPException(status_code=400, detail="Create or seed at least one CPA offer in Step 1 before launching")
        offer = offers[0]
        offer_id = str(offer.get("id") or "")

    senders = await pb.list_records("senders", per_page=100)
    active_senders = [
        s for s in senders if str(s.get("status") or "active").lower() != "paused" and str(s.get("host") or "").strip()
    ]
    if not active_senders:
        raise HTTPException(status_code=400, detail="Configure at least one active SMTP sender in Senders before launching")

    primary_sender = next((s for s in active_senders if s.get("id") == sender_id), active_senders[0])
    leads = await pb.list_all_records("leads", sort="-created")
    if not leads:
        raise HTTPException(status_code=400, detail="Upload at least one lead CSV before launching")

    offer_name = str(offer.get("name") or "CPA Offer")
    offer_niche = str(offer.get("niche") or "General")

    # Classify/refresh pending leads briefly against this offer
    goal = await ensure_goal_record()
    active_ready_count = 0
    for lead in leads[:30]:
        if lead.get("sequence_paused"):
            continue
        active_ready_count += 1
    if active_ready_count == 0:
        raise HTTPException(status_code=400, detail="All uploaded leads are paused or suppressed")

    # Create campaign record
    camp = await pb.create_record(
        "campaigns",
        {
            "offer_id": offer_id,
            "offer_name": offer_name,
            "niche": offer_niche,
            "cpa_payout_usd": _offer_float(offer.get("cpa_payout_usd") or offer.get("payout"), 0.0),
            "status": "running",
            "status_reason": f"1-Click Launch initiated for {offer_name}",
            "sender_id": str(primary_sender.get("id") or ""),
            "sender_label": str(primary_sender.get("label") or primary_sender.get("from_email") or "Primary Inbox"),
            "sender_email": str(primary_sender.get("from_email") or ""),
            "rotation_pool_id": pool_id,
            "today_limit": min(max_leads, calc_effective_daily_limit(primary_sender)),
            "total_target": max_leads,
            "ab_variant_a": str(offer.get("subject_a") or f"Quick question for {{{{company}}}}"),
            "ab_variant_b": str(offer.get("subject_b") or f"{{{{first_name}}}}, quick idea on {offer_name}"),
            "ab_winner": "Testing",
            "dispatch_status": "sending",
            "current_step": "Running 1-Click AI relevance + wave dispatch…",
        },
    )
    if not camp or not camp.get("id"):
        raise HTTPException(status_code=500, detail="Could not create campaign record for 1-click launch")

    wave_res = await agent.execute_tool(
        "generate_and_dispatch_wave",
        {"campaign_id": str(camp["id"]), "max_leads": max_leads, "rotation_pool_id": pool_id},
        goal,
    )
    return {
        "ok": True,
        "campaign_id": str(camp["id"]),
        "offer_id": offer_id,
        "offer_name": offer_name,
        "wave": wave_res,
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=8080, reload=False)
