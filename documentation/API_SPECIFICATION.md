# API SPECIFICATION — ANSHUL - DRIVE APP

**Document Status:** Phase 0 – Discovery & Architecture (Pending Approval)  
**Base Path:** `/api/v1`  
**Format:** JSON (`application/json`), File Uploads (`multipart/form-data`)  
**Version:** 1.0  

---

## 1. API Conventions & Standardization

### 1.1 Standard Response Envelope
**Success:**
```json
{
  "success": true,
  "message": "Fuel record submitted successfully",
  "data": { ... },
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 94,
    "totalPages": 5
  }
}
```
**Error:**
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Odometer reading cannot be lower than previous valid reading (45210 km)",
    "details": [
      { "field": "odometerKm", "issue": "Must be >= 45210" }
    ]
  },
  "requestId": "req_8f91c2a0"
}
```

### 1.2 Access Tiers
- **Driver / Public App Scope (`DriverScope`):** Read active vehicles/drivers, read permitted vehicle fuel history, upload fuel receipts, submit/sync fuel records, read public app settings (like `allowDriverViewVehicleHistory`). Protected by rate limiting, payload validation, and idempotency keys.
- **Admin Authenticated Scope (`AdminAuth`):** Requires `Authorization: Bearer <JWT>` validated against `admin_sessions` (`revoked_at IS NULL`, `expires_at > NOW()`).

---

## 2. Endpoint Reference

### 2.1 Health & System
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Public | Liveness & DB connectivity check |
| `GET` | `/api/v1/app/bootstrap` | DriverScope | Returns active vehicles (with latest odometer & assigned driver), active drivers, and driver-relevant `application_settings` in one call for fast splash/offline cache sync |

### 2.2 Authentication (Admin)
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/admin/login` | Public (Throttled) | Verifies Admin Access Key (and optional username); returns JWT + session metadata; logs `ADMIN_LOGIN_SUCCESS` or `ADMIN_LOGIN_FAILED` |
| `POST` | `/api/v1/auth/admin/logout` | AdminAuth | Revokes current `admin_sessions` row; logs `ADMIN_LOGOUT` |
| `GET` | `/api/v1/auth/admin/session` | AdminAuth | Validates active session and returns current admin profile |
| `POST` | `/api/v1/auth/admin/change-key` | AdminAuth | Allows authenticated Admin to rotate Access Key (requires current key); revokes other sessions and logs audit entry |

### 2.3 Vehicles
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/vehicles` | DriverScope / AdminAuth | List vehicles (DriverScope returns `ACTIVE` only; Admin can filter `ACTIVE`/`INACTIVE` & search) |
| `GET` | `/api/v1/vehicles/:id` | DriverScope / AdminAuth | Vehicle details + latest valid odometer + assigned driver |
| `GET` | `/api/v1/vehicles/:id/photo` | DriverScope / AdminAuth | Streams vehicle photo securely (or 404 if none so client shows placeholder) |
| `POST` | `/api/v1/vehicles` | AdminAuth | Create new vehicle; writes `audit_logs` |
| `PATCH` | `/api/v1/vehicles/:id` | AdminAuth | Update name, number, category, fuel type, status, display order; writes `previous_values`/`new_values` to `audit_logs` |
| `POST` | `/api/v1/vehicles/:id/photo` | AdminAuth | Multipart upload (`photo`) validated by magic bytes; stores in private bucket |
| `PATCH` | `/api/v1/vehicles/:id/assign-driver` | AdminAuth | Assigns/unassigns/reassigns driver and closes prior `vehicle_driver_assignments` row |

### 2.4 Drivers
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/drivers` | DriverScope / AdminAuth | List drivers (DriverScope returns `ACTIVE` only) |
| `GET` | `/api/v1/drivers/:id` | AdminAuth | Driver details, assigned vehicle, and summary stats |
| `POST` | `/api/v1/drivers` | AdminAuth | Create driver; writes `audit_logs` |
| `PATCH` | `/api/v1/drivers/:id` | AdminAuth | Update name, mobile number, status (`ACTIVE`/`INACTIVE`); writes `audit_logs` |
| `PATCH` | `/api/v1/drivers/:id/assign-vehicle` | AdminAuth | Assigns driver to a vehicle cleanly |
| `GET` | `/api/v1/drivers/:id/fuel-records` | AdminAuth | Paginated fuel history for a specific driver |

### 2.5 Fuel Records & Receipts
> **Strict Rule:** `fuelStationName` is NOT accepted or returned anywhere in these payloads.

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/fuel-records/receipts` | DriverScope | Multipart upload (`receipt` image) validated (`jpeg/png/webp`, <= 5 MB); returns `{ attachmentToken / storageKey, sha256, fileSizeBytes }` |
| `POST` | `/api/v1/fuel-records` | DriverScope | Create fuel record (requires `clientTransactionId`, `vehicleId`, `driverId`, `capturedAt`, `odometerKm`, `fuelQuantityLitres`, `fuelAmountInr`, `receiptUploadId`, optional `remarks`); runs anomaly check & audit log atomically |
| `POST` | `/api/v1/fuel-records/sync` | DriverScope | Batch/single offline sync endpoint preserving `capturedAt` and `submissionSource = 'OFFLINE_SYNC'`; idempotent on `clientTransactionId` |
| `GET` | `/api/v1/vehicles/:id/fuel-history` | DriverScope | Returns read-only recent fuel records for vehicle if `allow_driver_view_vehicle_history` is enabled (date, time, odometer, litres, amount, status) |
| `GET` | `/api/v1/fuel-records` | AdminAuth | Paginated, searchable, sortable, filterable list (`fromDate`, `toDate`, `vehicleId`, `driverId`, `minAmount`, `maxAmount`, `minQty`, `maxQty`, `minOdometer`, `maxOdometer`, `recordStatus`, `isFlagged`, `search`, `sortBy`, `sortOrder`) |
| `GET` | `/api/v1/fuel-records/:id` | AdminAuth | Full transaction detail including vehicle, driver, attachments metadata, anomaly flags, and audit history |
| `GET` | `/api/v1/fuel-records/:id/receipt` | AdminAuth | Authorized receipt image access (streams image bytes or returns short-lived signed URL) |

### 2.6 Anomaly Monitoring
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/anomalies` | AdminAuth | List flagged records / anomaly flags filtered by `resolutionStatus` (`OPEN`, `REVIEWED`, `RESOLVED`, `DISMISSED`), `ruleCode`, `vehicleId`, date range |
| `PATCH` | `/api/v1/anomalies/:flagId/review` | AdminAuth | Update `resolutionStatus` (`REVIEWED`/`RESOLVED`/`DISMISSED`) + `reviewRemarks`; updates parent `fuel_records.is_flagged` if no open flags remain; writes `audit_logs` |

### 2.7 Reports, Dashboard & Exports
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/reports/dashboard` | AdminAuth | Returns KPI cards, monthly expense chart series, vehicle-wise expense/consumption series, entries-over-time series, recent records, open flagged items, and recent admin activity |
| `GET` | `/api/v1/reports/vehicle-expenses` | AdminAuth | Report 1: Vehicle-wise fuel expense for date range |
| `GET` | `/api/v1/reports/monthly-expenses` | AdminAuth | Report 2: Monthly fuel expense across fleet |
| `GET` | `/api/v1/reports/vehicle-consumption` | AdminAuth | Report 3: Vehicle-wise litres, expense, odometer span, distance |
| `GET` | `/api/v1/reports/driver-records` | AdminAuth | Report 4: Driver-wise entries, litres, expense |
| `GET` | `/api/v1/reports/fuel-efficiency` | AdminAuth | Report 5 & 6: Fuel efficiency (km/L) & Cost per km where sufficient valid odometer pairs exist, returning `dataSufficiencyStatus` and non-full-tank disclaimer |
| `GET` | `/api/v1/reports/anomalies` | AdminAuth | Report 7: Anomaly report summary & details |
| `GET` | `/api/v1/reports/export` | AdminAuth | Exports any report or filtered fuel records (`reportType`, `format=csv\|csv_excel\|xlsx`, filters); logs `REPORT_EXPORTED` in `audit_logs` |

### 2.8 Administration (Audit Logs & Settings)
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/audit-logs` | AdminAuth | Paginated audit trail filtered by `action`, `entityType`, `actorType`, `fromDate`, `toDate` |
| `GET` | `/api/v1/settings` | AdminAuth | Fetch all `application_settings` |
| `PATCH` | `/api/v1/settings` | AdminAuth | Update thresholds or driver rules; writes `previous_values` & `new_values` to `audit_logs` |

---

## 3. Sample Payload Contracts

### `POST /api/v1/fuel-records` Request
```json
{
  "clientTransactionId": "b6d8a6d4-4c91-4d39-9e6c-58b7cb27a12f",
  "vehicleId": "3d8c9a12-1044-4a53-b022-2b35d6e19a01",
  "driverId": "91a4e812-8871-4090-a210-12a4d6e8f003",
  "capturedAt": "2026-11-28T08:02:15.000Z",
  "odometerKm": 45380,
  "fuelQuantityLitres": 40.5,
  "fuelAmountInr": 3847.5,
  "receiptUploadId": "rcpt_7a921f04-83b2-4e1a-b9a8-2a190c8e7d11",
  "remarks": "Regular refill after morning route",
  "submissionSource": "ONLINE"
}
```

### `POST /api/v1/fuel-records` Response (`201 Created`)
```json
{
  "success": true,
  "message": "Fuel record submitted successfully",
  "data": {
    "id": "88f12c09-6c44-4e11-9431-91b7c2d4a512",
    "transactionCode": "AVM-20261128-0014",
    "clientTransactionId": "b6d8a6d4-4c91-4d39-9e6c-58b7cb27a12f",
    "vehicleName": "Bus 01",
    "driverName": "Ramesh Kumar",
    "fuelDateIst": "28-11-2026",
    "fuelTimeIst": "01:32 PM",
    "odometerKm": 45380,
    "previousOdometerKm": 45210,
    "distanceTravelledKm": 170,
    "fuelQuantityLitres": 40.5,
    "fuelAmountInr": 3847.5,
    "recordStatus": "SUBMITTED",
    "isFlagged": false,
    "idempotentReplay": false
  }
}
```
