import asyncio
import os
from typing import Any

import httpx
from dotenv import load_dotenv

load_dotenv()

POCKETBASE_URL = os.getenv("POCKETBASE_URL", "http://127.0.0.1:8090").rstrip("/")
POCKETBASE_ADMIN_EMAIL = os.getenv("POCKETBASE_ADMIN_EMAIL", "")
POCKETBASE_ADMIN_PASSWORD = os.getenv("POCKETBASE_ADMIN_PASSWORD", "")

COLLECTIONS: dict[str, list[tuple[str, str, bool]]] = {
    "offers": [
        ("name", "text", True),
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
    "leads": [
        ("email", "text", True),
        ("first_name", "text", False),
        ("last_name", "text", False),
        ("company", "text", False),
        ("niche", "text", False),
        ("source_url", "text", False),
        ("buyer_stage", "text", False),
        ("sequence_step", "number", False),
        ("max_sequence_steps", "number", False),
        ("next_followup_at", "text", False),
        ("country", "text", False),
        ("consent_source", "text", False),
        ("smart_tags", "json", False),
        ("last_emailed_at", "text", False),
        ("last_offer_id", "text", False),
        ("click_id", "text", False),
        ("sequence_status", "text", False),
        ("sequence_paused", "bool", False),
    ],
    "campaigns": [
        ("offer_id", "text", False),
        ("offer_name", "text", False),
        ("niche", "text", False),
        ("cpa_payout_usd", "number", False),
        ("status", "text", False),
        ("status_reason", "text", False),
        ("bounce_rate_pct", "number", False),
        ("sent_today", "number", False),
        ("today_limit", "number", False),
        ("rotation_pool_id", "text", False),
        ("max_sequence_steps", "number", False),
        ("sender_id", "text", False),
        ("sender_label", "text", False),
        ("sender_email", "text", False),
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
    "senders": [
        ("label", "text", False),
        ("host", "text", False),
        ("port", "number", False),
        ("username", "text", False),
        ("password", "text", False),
        ("from_email", "text", False),
        ("from_name", "text", False),
        ("imap_host", "text", False),
        ("imap_port", "number", False),
        ("daily_cap", "number", False),
        ("sent_today", "number", False),
        ("status", "text", False),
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
    "app_settings": [
        ("smtp", "json", False),
        ("api_keys", "json", False),
        ("bridge_page_domain", "text", False),
        ("physical_address", "text", False),
        ("company_name", "text", False),
        ("public_api_base", "text", False),
    ],
    "segment_promotions": [
        ("lead_email", "text", True),
        ("score", "number", False),
        ("opens", "number", False),
        ("clicks", "number", False),
        ("replies", "number", False),
        ("reason", "text", False),
        ("promoted_at", "text", False),
        ("campaign_id", "text", False),
        ("segment", "text", False),
    ],
    "rotation_pools": [
        ("name", "text", True),
        ("strategy", "text", False),
        ("sender_ids", "json", False),
        ("active", "bool", False),
        ("last_sender_index", "number", False),
        ("total_sent", "number", False),
    ],
    "pipeline_jobs": [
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
    "experiments": [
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
    "seed_lists": [
        ("name", "text", True),
        ("emails", "json", False),
        ("active", "bool", False),
        ("auto_cc", "bool", False),
        ("total_seeded", "number", False),
        ("last_seeded_at", "text", False),
    ],
    "domain_policies": [
        ("domain", "text", True),
        ("max_bounce_rate_pct", "number", False),
        ("max_complaint_rate_pct", "number", False),
        ("domain_daily_ceiling", "number", False),
        ("auto_pause_on_bounce", "bool", False),
        ("throttle_on_soft_bounce", "bool", False),
        ("require_dkim_spf_ready", "bool", False),
        ("require_dns_auth", "bool", False),
        ("updated_at", "text", False),
    ],
    "agent_goals": [
        ("target_monthly_profit_usd", "number", False),
        ("max_daily_emails", "number", False),
        ("execution_mode", "text", False),
        ("run_state", "text", False),
        ("active_strategy_prompt", "text", False),
        ("last_cycle_at", "text", False),
        ("autopilot_interval_minutes", "number", False),
    ],
    "agent_messages": [
        ("role", "text", False),
        ("content", "text", False),
        ("timestamp", "text", False),
        ("timestamp_label", "text", False),
    ],
    "agent_decisions": [
        ("campaign_id", "text", False),
        ("campaign_name", "text", False),
        ("category", "text", False),
        ("tool_name", "text", False),
        ("policy_status", "text", False),
        ("policy_note", "text", False),
        ("what", "text", False),
        ("why", "text", False),
        ("result", "text", False),
        ("duration_ms", "number", False),
        ("raw_payload", "json", False),
    ],
    "agent_approvals": [
        ("campaign_id", "text", False),
        ("campaign_name", "text", False),
        ("category", "text", False),
        ("title", "text", False),
        ("summary", "text", False),
        ("tool_name", "text", False),
        ("tool_args", "json", False),
        ("status", "text", False),
    ],
    "click_events": [
        ("click_id", "text", True),
        ("campaign_id", "text", False),
        ("offer_id", "text", False),
        ("experiment_id", "text", False),
        ("lead_email", "text", False),
        ("destination_url", "text", False),
        ("variant", "text", False),
        ("sent_at", "text", False),
        ("opened_at", "text", False),
        ("clicked_at", "text", False),
        ("open_count", "number", False),
        ("click_count", "number", False),
    ],
    "inbound_replies": [
        ("campaign_id", "text", False),
        ("lead_email", "text", False),
        ("lead_name", "text", False),
        ("company", "text", False),
        ("subject", "text", False),
        ("body_snippet", "text", False),
        ("classification", "text", False),
        ("ai_action", "text", False),
        ("sequence_paused", "bool", False),
        ("processed", "bool", False),
    ],
    "postbacks": [
        ("click_id", "text", False),
        ("offer_id", "text", False),
        ("campaign_id", "text", False),
        ("lead_email", "text", False),
        ("payout_usd", "number", False),
        ("tx_id", "text", False),
        ("status", "text", False),
        ("raw_params", "json", False),
    ],
    "global_suppressions": [
        ("email", "text", True),
        ("reason", "text", False),
        ("source_campaign_id", "text", False),
    ],
}


async def authenticate(client: httpx.AsyncClient) -> str:
    payload = {"identity": POCKETBASE_ADMIN_EMAIL, "password": POCKETBASE_ADMIN_PASSWORD}
    for ep in (
        "/api/collections/_superusers/auth-with-password",
        "/api/admins/auth-with-password",
    ):
        resp = await client.post(f"{POCKETBASE_URL}{ep}", json=payload)
        if resp.status_code == 200:
            token = resp.json().get("token")
            if token:
                return str(token)
    raise RuntimeError(
        f"Could not authenticate with PocketBase at {POCKETBASE_URL} using {POCKETBASE_ADMIN_EMAIL}"
    )


async def ensure_collections() -> None:
    async with httpx.AsyncClient(timeout=20.0) as client:
        token = await authenticate(client)
        headers = {"Authorization": token}
        list_resp = await client.get(
            f"{POCKETBASE_URL}/api/collections",
            params={"perPage": 200},
            headers=headers,
        )
        list_resp.raise_for_status()
        existing_by_name: dict[str, dict[str, Any]] = {
            str(item.get("name")): item
            for item in (list_resp.json().get("items") or [])
            if isinstance(item, dict) and item.get("name")
        }

        uses_v23_fields = any(
            "fields" in col and isinstance(col["fields"], list)
            for col in existing_by_name.values()
        )
        fields_key = "fields" if uses_v23_fields else "schema"

        for name, specs in COLLECTIONS.items():
            existing = existing_by_name.get(name)
            if existing is None:
                built = [
                    (
                        {"name": n, "type": t, "required": r}
                        if fields_key == "fields"
                        else {"name": n, "type": t, "required": r, "options": {}}
                    )
                    for n, t, r in specs
                ]
                create_payload = {
                    "name": name,
                    "type": "base",
                    fields_key: built,
                    "listRule": "",
                    "viewRule": "",
                    "createRule": "",
                    "updateRule": "",
                    "deleteRule": "",
                }
                res = await client.post(
                    f"{POCKETBASE_URL}/api/collections",
                    json=create_payload,
                    headers=headers,
                )
                if res.status_code >= 400:
                    print(f"[WARN] create {name} -> {res.status_code}: {res.text}")
                else:
                    print(f"[OK] Created collection: {name}")
                continue

            col_fields_key = (
                "fields"
                if "fields" in existing and isinstance(existing["fields"], list)
                else "schema"
            )
            current_fields = list(existing.get(col_fields_key) or [])
            current_names = {
                f.get("name") for f in current_fields if isinstance(f, dict)
            }
            missing = [s for s in specs if s[0] not in current_names]
            if not missing:
                print(f"[OK] Up-to-date: {name}")
                continue

            additions = [
                (
                    {"name": n, "type": t, "required": r}
                    if col_fields_key == "fields"
                    else {"name": n, "type": t, "required": r, "options": {}}
                )
                for n, t, r in missing
            ]
            col_id = str(existing.get("id") or name)
            patch_res = await client.patch(
                f"{POCKETBASE_URL}/api/collections/{col_id}",
                json={col_fields_key: current_fields + additions},
                headers=headers,
            )
            if patch_res.status_code >= 400:
                print(f"[WARN] patch {name} -> {patch_res.status_code}: {patch_res.text}")
            else:
                print(f"[OK] Patched {name} with fields {[m[0] for m in missing]}")


if __name__ == "__main__":
    asyncio.run(ensure_collections())
