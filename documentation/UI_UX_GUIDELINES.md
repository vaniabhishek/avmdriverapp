# UI/UX GUIDELINES & SCREEN PLAN — ANSHUL - DRIVE APP

**Document Status:** Phase 0 – Discovery & Architecture (Pending Approval)  
**Brand:** Anshul Vidhya Mandir (English Medium) — *Learn | Lead | Shine*  
**Version:** 1.0  

---

## 1. Visual Identity & Design System

### 1.1 Official Branding Rules
- Use the official **Anshul Vidhya Mandir** logo exactly as provided (original aspect ratio, colors, and emblem intact—no distortion, recoloring, or cropping).
- Display the logo consistently on:
  - Splash Screen
  - Vehicle Dashboard header
  - Admin Login Screen
  - Admin Dashboard header
  - Submission Confirmation Screen

### 1.2 Color Palette
| Token | Hex | Usage |
| :--- | :--- | :--- |
| `primaryBlue` | `#31358E` | Primary buttons, AppBar headers, active navigation, key headings |
| `schoolYellow` | `#E8C914` | Highlights, active badges, selected card borders, accent indicators |
| `surfaceWhite` | `#FFFFFF` | Cards, form containers, modal sheets, content surfaces |
| `backgroundGrey` | `#F3F4F6` | Page scaffold backgrounds, secondary panels, subtle separation |
| `darkText` | `#1F2937` | Primary body copy, labels, numbers |
| `mutedText` | `#6B7280` | Helper captions, secondary timestamps, placeholders |
| `successGreen` | `#15803D` | `Synced Successfully`, active vehicle badges |
| `warningAmber` | `#B45309` | `Pending Sync`, `Saved Locally`, neutral anomaly labels (`Requires Review`) |
| `errorRed` | `#B91C1C` | Validation errors, `Sync Failed`, invalid input borders |

### 1.3 Typography, Spacing & Components
- **Font Family:** Clean legible sans-serif (`Roboto` / `Noto Sans` for crisp `₹` rupee symbol rendering).
- **Spacing Scale:** `4dp`, `8dp`, `12dp`, `16dp`, `24dp` base grid; `16dp` screen edge padding.
- **Touch Targets:** Minimum `48dp` height for all buttons, dropdowns, and inputs (`52dp` primary CTA buttons in Driver Mode for effortless gloved/outdoor tapping).
- **Cards:** `12dp`–`16dp` rounded corners, subtle `1dp` border (`#E5E7EB`) or soft elevation `1–2`, clean `#FFFFFF` surface on `#F3F4F6` scaffold.
- **Style Discipline:** Flat, clean, high-contrast school branding. No heavy gradients, decorative clutter, or excessive animations.

---

## 2. Screen Plan — Driver Mode (8 Core Screens/States)

### Flow Overview
`Splash Screen -> Vehicle Dashboard -> Vehicle Selection -> Fuel Entry (with Receipt Capture) -> Submission Confirmation`

| # | Screen | Purpose & Layout | Key UX Details |
| :- | :--- | :--- | :--- |
| **D1** | **Splash Screen** | Official logo centered on `#FFFFFF` / subtle `#31358E` accent; app name `Anshul - Drive App`, `Anshul Vidhya Mandir`, `Learn | Lead | Shine`; subtle fade/scale (`<= 1.2s`) while bootstrapping local DB & directory cache. | Never stalls on slow networks; falls back to cached vehicle directory immediately. |
| **D2** | **Vehicle Dashboard (Home)** | Top school header with logo + Offline Sync pill (if pending items exist). 2-column responsive grid of active vehicles (6 Buses + 3 Force initially) with photo/placeholder, Name, Category, Number. Distinct **Admin Mode Card** pinned below grid. | Tapping a vehicle card opens Fuel Entry; long-press or quick "History" icon on card opens that vehicle's Fuel History (if enabled). |
| **D3** | **Fuel Entry Form** | Simple single-column form on `#F3F4F6` with white card sections. **Strictly 9 fields:** (1) Locked Vehicle banner, (2) Driver Dropdown (auto-preselected), (3) Auto Fuel Date (`DD-MM-YYYY`), (4) Auto Fuel Time (IST), (5) Current Odometer (KM) + previous reading hint, (6) Fuel Quantity (Litres), (7) Fuel Amount (`₹`), (8) Mandatory Receipt Photo box, (9) Optional Remarks. | Target completion: **30–60 seconds**. Numeric keyboards for odometer/litres/amount. **Fuel Station Name is strictly absent.** |
| **D4** | **Receipt Capture Sheet** | Bottom sheet / inline action offering **Take Photo (Camera)** and **Choose from Gallery**; shows crisp thumbnail preview, compression indicator, **Retake/Replace** button, and upload progress bar on submit. | Prevents accidental submission without a receipt photo. |
| **D5** | **Submission Confirmation** | Official school emblem badge, clear status header (`Synced Successfully` in green OR `Saved Locally – Pending Sync` in amber), Transaction/Ref ID, Vehicle, Driver, Date, Quantity, Amount (`₹`), and two large actions: **Return to Dashboard** and **Add Another Entry**. | Honest status: never shows green "Synced" if saved only locally. |
| **D6** | **Vehicle Fuel History** | Read-only chronological cards for the selected vehicle showing Date, Time, Odometer, Litres, Amount (`₹`), and Status badge. | Shown only when `allow_driver_view_vehicle_history` is enabled. No edit/delete buttons. |
| **D7** | **Offline Sync Queue** | Accessible from dashboard pending badge. Lists locally queued records grouped by status (`Saved Locally`, `Pending Sync`, `Sync Failed`, `Synced Successfully`) with error reason and **Retry / Sync Now** button. | Preserves unsent receipt previews and prevents duplicate sync. |
| **D8** | **Error & Empty States** | Clean friendly cards for camera permission denied, network timeout (offering Save Locally fallback), and empty search/history states. | Actionable recovery button on every error state. |

---

## 3. Screen Plan — Admin Mode (10 Screens)

### Flow Overview
`Vehicle Dashboard -> Admin Card -> Admin Login -> Admin Dashboard (with Bottom Nav / Drawer)`

| # | Screen | Purpose & Layout |
| :- | :--- | :--- |
| **A1** | **Admin Login** | Official school logo, "Admin Portal" title, masked Access Key field with eye toggle, Login button, loading spinner, inline error banner (including throttling cooldown countdown if triggered). |
| **A2** | **Admin Dashboard** | Top AppBar with logo + Logout icon. Scrollable 2-column KPI grid (Total Vehicles, Active Vehicles, Total Drivers, Today's Entries, Monthly Expense `₹`, Total Litres, Flagged Count), horizontal/swipeable mobile charts (`fl_chart`), plus Recent Transactions, Flagged Alerts, Vehicle Summaries, and Recent Admin Activity cards. |
| **A3** | **Fuel Records List** | Search bar + Filter chip bar (Date range, Vehicle, Driver, Amount/Qty/Odometer range, Status, Flagged) + Sort selector. Mobile-friendly summary cards (no cramped multi-column desktop tables) + Export action. |
| **A4** | **Fuel Record Details** | Full metadata card, zoomable full-screen Receipt Photo viewer, odometer delta breakdown, remarks, linked Anomaly Flags (with quick Review action), and record Audit Trail. |
| **A5** | **Vehicle Management** | List of all vehicles (Active/Inactive filter), Add/Edit Vehicle form (Name, Number, Category, Fuel Type, Status), Vehicle Photo uploader, Assign/Reassign Driver selector, and link to Vehicle Fuel History. |
| **A6** | **Driver Management** | List of all drivers, Add/Edit Driver form (Name, Mobile Number, Status), Assign/Reassign Vehicle selector, and link to Driver Fuel History. |
| **A7** | **Reports & Analytics** | Tabbed or card-hub mobile reporting covering all 7 reports (Vehicle Expense, Monthly Expense, Vehicle Consumption, Driver Records, Fuel Efficiency with data-sufficiency guard/disclaimer, Cost per KM, Anomaly Report) + **Export (CSV / Excel CSV / XLSX)** share sheet. |
| **A8** | **Flagged Records (Anomalies)** | Dedicated review queue with neutral filter pills (`Requires Review`, `Unusual Entry`, `Odometer Validation`, `Duplicate Suspected`, `Quantity Review`). Review dialog to add remarks and mark **Resolved** or **Dismissed**. |
| **A9** | **Audit Logs** | Filterable chronological timeline showing actor, action, timestamp (IST), record ID, and expandable `Previous vs New` value diff cards. |
| **A10** | **Settings** | Manage anomaly thresholds (max litres, max amount, odometer jump, duplicate window), driver dropdown override rule, driver history visibility, and Admin Access Key rotation. |
