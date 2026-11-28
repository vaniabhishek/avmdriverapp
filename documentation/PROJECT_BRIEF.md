# PROJECT BRIEF — ANSHUL - DRIVE APP

**Document Status:** Phase 0 – Discovery & Architecture (Pending Approval)  
**Organization:** Anshul Vidhya Mandir (English Medium)  
**Tagline:** Learn | Lead | Shine  
**Application Name:** Anshul - Drive App  
**Platform:** Android (Internal APK Distribution)  
**Date:** 28-11-2026  

---

## 1. Executive Summary

**Anshul - Drive App** is a dedicated, internal-use Android mobile application for **Anshul Vidhya Mandir (English Medium)** to digitize, standardize, monitor, and audit fuel consumption and expenses across the school's vehicle fleet.

Currently, tracking fuel refills, odometer progression, paper receipts, and monthly vehicle expenses across multiple buses and utility vehicles relies on manual registers or scattered messages, making verification, anomaly detection, and monthly reporting time-consuming and error-prone.

This application unifies **Driver Mode** (fast, foolproof 30–60 second fuel entry with mandatory receipt photo and offline resilience) and **Admin Mode** (secure mobile dashboard, record review, fleet/driver management, anomaly review, audit trail, and CSV/XLSX reporting) inside a single school-branded Android APK backed by a centralized Node.js REST API, PostgreSQL database, and private cloud object storage.

---

## 2. Organizational & Operational Context

### 2.1 Initial Fleet Profile (Database-Driven, Extensible)
- **School Buses (6):** `Bus 01`, `Bus 02`, `Bus 03`, `Bus 04`, `Bus 05`, `Bus 06`
- **Force Vehicles (3):** `Force 01`, `Force 02`, `Force 03`
- **Drivers (9):** Active school drivers, assignable and reassignable to vehicles through Admin Mode.
- **Scalability Mandate:** Fleet size and driver count are strictly database-driven and must never be hardcoded to 9 vehicles or 9 drivers.

### 2.2 Scope Boundaries
- **In Scope (MVP):**
  - Single Android APK with **Driver Mode** and **Admin Mode**.
  - Official Anshul Vidhya Mandir branding and color palette.
  - Offline-capable fuel transaction capture with local persistence and automatic/manual sync.
  - Mandatory receipt photography (camera or gallery) with compression and secure upload.
  - Secure backend-verified Admin authentication with throttling, session management, and audit logs.
  - Full mobile Admin suite: Dashboard KPIs & charts, Fuel Record search/filter/review, Vehicle & Driver management, 7 analytical reports with CSV/XLSX export, Anomaly Monitoring, and Audit Logs.
- **Out of Scope (Current Phase):**
  - Separate web-based CMS (the backend and database will be modularly architected so a web CMS can consume the same APIs in a future phase without rebuilding core logic).
  - iOS application.
  - Public app store distribution (internal APK distribution only).
  - Fuel Station Name field (explicitly excluded from forms, UI, and MVP scope).
  - Production AI/LLM features (Gemini/Antigravity is strictly a development environment tool; no AI runtime dependency in the operational MVP app).

---

## 3. Target Users & Goals

| Persona | Primary Mode | Core Goals | Pain Points Addressed |
| :--- | :--- | :--- | :--- |
| **School Driver** | Driver Mode | Log a fuel refill in 30–60 seconds with minimal typing, attach receipt photo, work even in poor network areas at fuel pumps. | Complex forms, typing vehicle/date/time repeatedly, lost paper receipts, failed submissions on weak mobile data. |
| **School Administrator / Transport In-Charge** | Admin Mode | Monitor daily & monthly fuel spending, inspect receipts, verify odometer progression, manage vehicles/drivers, review flagged anomalies, export monthly reports on mobile. | Delayed paper reconciliation, missing receipts, manual Excel aggregation, inability to spot unusual entries quickly. |

---

## 4. Success Criteria

1. **Speed & Usability:** A driver can complete and submit a standard fuel entry in **30–60 seconds** using large touch controls and numeric keyboards.
2. **Accountability & Receipt Integrity:** 100% of submitted fuel entries carry a verified receipt image, driver attribution, odometer reading, and immutable server creation timestamp.
3. **Offline Reliability:** Entries created without internet connectivity are safely stored locally, visibly marked (`Saved Locally` / `Pending Sync`), and synchronized without duplication when connectivity returns.
4. **Administrative Visibility:** Administrators can inspect KPIs, vehicle/monthly expenses, receipts, flagged entries, and export reports directly from Android without needing a desktop CMS.
5. **Security Posture:** Zero hardcoded secrets or Admin Keys in the APK; all privileged operations require validated backend sessions and produce audit logs.
