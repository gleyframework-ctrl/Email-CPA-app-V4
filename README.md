# 🚀 Income Engine — Autonomous AI Email Marketing & Deliverability Platform

**Income Engine** is an open-source, AI-driven autonomous email marketing system designed to automate B2B outreach, opt-in lifecycle campaigns, and deliverability optimization hands-free. It combines a FastAPI backend, PocketBase database, Groq LLM integration, and KumoMTA mail transfer agent into a single production-ready SaaS architecture.

## 🧠 What Makes It Different

Most email tools are "dumb senders." Income Engine is an **autonomous, data-driven decision-making system**. It:
- Infers lead context from raw email addresses (e.g., `mikeschultzpaintings@gmail.com` → Mike, Schultz Paintings, Painting niche)
- Cross-checks lead relevance against campaign objectives (Source URL Niche Analysis)
- Writes hyper-personalized icebreakers using 3 copywriting frameworks (peer_ask, value_benchmark, direct_conversion)
- Automatically branches follow-ups based on behavioral signals (Hot/Warm/Cold)
- Declares A/B test winners only at 95% statistical confidence (Cochran's Sample Size Formula + Two-Proportion Z-Test)
- Enforces hard deliverability guardrails (3% bounce cap, 0.3% complaint cap, ISP-specific throttling)

## 🏗️ Tech Stack

| Layer | Technology |
|-------|-----------|
| Backend | FastAPI + Python 3.11 |
| Database | PocketBase (20+ collections) |
| AI Engine | Groq (llama-3.3-70b) |
| Mail Server | KumoMTA (self-hosted MTA) |
| Frontend | React + TanStack Router + Tailwind CSS |
| Scheduler | APScheduler (8 autonomous background jobs) |
| Deployment | Docker Compose + Nginx on Ubuntu VPS |

## ⚙️ Core Features

### 🛡️ Deliverability & Safety
- PolicyEngine hard guardrails (LLM cannot override safety limits)
- SPF/DKIM/DMARC verification & Reverse DNS (PTR) monitoring
- DNSBL checks (Spamhaus, SpamCop, Barracuda)
- Plain-text-only mode, open-pixel suppression, zero-link Step 1
- ISP-specific complaint throttling (Yahoo 0.1%, Gmail 0.3%)

### 🧪 Lead Hygiene & Seed Testing Matrix
- RFC syntax validation + MX DNS lookup
- Disposable domain + role account blocking
- Auto typo correction (gmial.com → gmail.com)
- Global DNC suppression with @domain wildcard rules
- **CDML Behavioral Seed Testing:** Simulates real-world ISP filtering using behavioral seed accounts (never_open / open_no_click / open_and_click)
- **Variable-Isolation Matrix:** Automatically strips links, images, and headers sequentially to pinpoint exact spam triggers

### 🤖 AI Agent (Autonomous)
- 8 background jobs running every 5–48 hours
- Behavioral Branching: Hot → Direct Offer (24h), Warm → Case Study (3d), Cold → Pattern Interrupt (5d)
- Predictive Send Time Optimization (per-niche peak hour analysis)
- Tiered Scaling: Tier 1 full LLM, Tier 2 lightweight, Tier 3 zero-LLM templates
- Wave 2 Click-Optimization for openers who didn't click

### 📊 Analytics & Compliance
- Server-to-Server (S2S) conversion webhook receiver with HMAC validation + idempotency
- Conversion Rate & ROI Reconciliation (Verified vs Projected metrics)
- RFC 8058 1-Click Unsubscribe + List-Unsubscribe headers
- KumoMTA Feedback Loop (FBL) Complaint Center
- Exportable Launch SOP Playbook (.md)

## 📦 Installation

```bash
git clone https://github.com/gleyframework-ctrl/income-engine.git
cd income-engine
cp .env.example .env
# Edit .env with your PocketBase, Groq, and SMTP credentials
docker compose up -d --build api
curl http://localhost:8080/api/health
