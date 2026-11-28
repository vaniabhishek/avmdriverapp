# Anshul - Drive App

**School Vehicle Fuel Management Application**  
**Organization:** Anshul Vidhya Mandir (English Medium) — *Learn | Lead | Shine*  
**Platform:** Android (Internal APK) — Driver Mode + Admin Mode  

---

## Overview

**Anshul - Drive App** is an internal Android application for **Anshul Vidhya Mandir** to record, monitor, review, and audit fuel transactions across the school's vehicle fleet (initially **6 School Buses**, **3 Force Vehicles**, and **9 Drivers**, backed by an extensible database-driven architecture).

- **Driver Mode:** Fast 30–60 second fuel entry with locked vehicle selection, assigned driver dropdown preselection, automatic IST date/time, odometer validation, mandatory compressed receipt photo capture/upload, offline SQLite queuing & auto-sync, and read-only vehicle fuel history.
- **Admin Mode:** Secure backend-authenticated mobile Admin suite featuring KPI dashboard & charts, searchable/filterable fuel records & receipt viewer, vehicle & driver management, 7 analytical reports with CSV/XLSX exports, neutral anomaly review workflow, and immutable audit logs.
- **Future Web CMS Ready:** Modular Node.js + TypeScript + PostgreSQL REST API designed so a future web CMS can integrate without rebuilding core business logic or database schemas.

---

## Technology Stack

- **Mobile Client:** Flutter (Android-first, Riverpod, Drift SQLite, Dio, `flutter_secure_storage`, `fl_chart`)
- **Backend API:** Node.js + TypeScript + Express (Zod validation, Helmet, Rate Limiting, Multer, `exceljs`)
- **Database:** PostgreSQL 16 (normalized relational schema, versioned SQL migrations)
- **File Storage:** Private S3-compatible object storage (S3 / R2 / MinIO) via backend-controlled access

---

## Project Documentation (Phase 0)

| Document | Purpose |
| :--- | :--- |
| [Project Brief](file:///d:/02%20Project%20-%20VIBE%20CODING/Anshul%20Drive%20App/documentation/PROJECT_BRIEF.md) | Executive summary, scope boundaries, personas, and success criteria |
| [Requirements](file:///d:/02%20Project%20-%20VIBE%20CODING/Anshul%20Drive%20App/documentation/REQUIREMENTS.md) | Complete functional & non-functional requirements |
| [Architecture](file:///d:/02%20Project%20-%20VIBE%20CODING/Anshul%20Drive%20App/documentation/ARCHITECTURE.md) | System architecture, Flutter & backend structure, security, risks & assumptions |
| [Database Design](file:///d:/02%20Project%20-%20VIBE%20CODING/Anshul%20Drive%20App/documentation/DATABASE_DESIGN.md) | Mermaid ER diagram, 10 normalized tables, constraints, indexes, migrations |
| [API Specification](file:///d:/02%20Project%20-%20VIBE%20CODING/Anshul%20Drive%20App/documentation/API_SPECIFICATION.md) | REST endpoints, auth scopes, response envelopes, sample payloads |
| [UI/UX Guidelines](file:///d:/02%20Project%20-%20VIBE%20CODING/Anshul%20Drive%20App/documentation/UI_UX_GUIDELINES.md) | Official color tokens, branding rules, and 18-screen Driver/Admin plan |
| [Development Roadmap](file:///d:/02%20Project%20-%20VIBE%20CODING/Anshul%20Drive%20App/documentation/DEVELOPMENT_ROADMAP.md) | Phase 0–7 breakdown and master execution checklist |
| [Test Plan](file:///d:/02%20Project%20-%20VIBE%20CODING/Anshul%20Drive%20App/documentation/TEST_PLAN.md) | Driver Mode, Admin Mode, Offline/Sync, and Security verification matrices |
| [Installation Guide](file:///d:/02%20Project%20-%20VIBE%20CODING/Anshul%20Drive%20App/documentation/guides/INSTALLATION_GUIDE.md) | Phone APK install & local Wi-Fi testing setup |
| [Driver Guide](file:///d:/02%20Project%20-%20VIBE%20CODING/Anshul%20Drive%20App/documentation/guides/DRIVER_GUIDE.md) | 30–60s fuel entry & offline sync instructions |
| [Admin Guide](file:///d:/02%20Project%20-%20VIBE%20CODING/Anshul%20Drive%20App/documentation/guides/ADMIN_GUIDE.md) | Admin dashboard, fleet, anomalies, reports & audit guide |
| [Deployment Guide](file:///d:/02%20Project%20-%20VIBE%20CODING/Anshul%20Drive%20App/infrastructure/DEPLOYMENT_GUIDE.md) | Supabase & production deployment steps |
| [Backup Strategy](file:///d:/02%20Project%20-%20VIBE%20CODING/Anshul%20Drive%20App/infrastructure/BACKUP_STRATEGY.md) | Database, storage & keystore backup procedures |
| [Project Progress](file:///d:/02%20Project%20-%20VIBE%20CODING/Anshul%20Drive%20App/PROJECT_PROGRESS.md) | Live phase status, technical decisions log, known issues/blockers |

---

## Repository Structure (Target Monorepo)

```text
anshul-drive-app/
├── README.md
├── PROJECT_PROGRESS.md
├── mobile/                # Flutter Android application (Phase 1+)
├── backend/               # Node.js + TypeScript Express API (Phase 2+)
├── database/              # PostgreSQL schema, migrations & seeds (Phase 2+)
├── documentation/         # Architecture, specs, UI/UX, roadmap, test plan & guides
└── infrastructure/        # Docker, deployment & backup configurations (Phase 2/7)
```

---

## Current Status

**Phase 0 – Discovery & Architecture** is complete and awaiting stakeholder review/approval before Phase 1 implementation begins.
