# Privacy Policy — Anshul – Drive App

**Effective Date:** 30 November 2026  
**Last Updated:** 30 November 2026  
**Organization:** Anshul Vidhya Mandir Higher Secondary School  
**Address:** C.S. Azad Nagar, Bhabra, Dist. Alirajpur (M.P.), India  
**Application Name:** Anshul – Drive App  
**Contact Email:** anshulbhabra@gmail.com

---

## 1. Overview & Purpose

**Anshul – Drive App** ("the App") is an internal school fleet and fuel management mobile application developed exclusively for **Anshul Vidhya Mandir Higher Secondary School** ("the School", "we", "our", or "us"). It enables assigned school bus and Force vehicle drivers to record full-tank diesel/fuel entries with receipt verification, and enables authorized School Administrators to monitor vehicle mileage, review alerts, manage holiday calendars, and generate financial fuel reports.

By installing or using the App, you acknowledge and agree to the practices described in this Privacy Policy.

---

## 2. Information We Collect

The App collects only operational and institutional records necessary for school transport management:

1. **Vehicle & Driver Operational Records:**
   - Assigned vehicle identifier, vehicle name, registration number, and category (`Bus 01`–`Bus 06`, `Force 01`–`Force 03`).
   - Assigned driver name and institutional driver code (and optional work contact number recorded by School Administration).
   - Odometer readings (`km`), fuel quantity (`litres`), fuel expenditure (`₹`), transaction date and time (`Asia/Kolkata`), working-day gap metrics, and optional operational remarks.
2. **Fuel Receipt & Vehicle Photos (Camera / Photo Gallery):**
   - Photographs of fuel receipts/odometer meters captured via the device camera or uploaded from the gallery by drivers or administrators.
   - Photos are compressed on the device and stored securely in private cloud object storage accessible only to authenticated School Administrators.
3. **Administrator Account & Audit Data:**
   - Administrator username/display name, encrypted authentication session tokens, IP address/user-agent metadata for security auditing, and administrative actions logged in the School audit trail.
4. **Device Notification Tokens (Optional):**
   - When Firebase Cloud Messaging (FCM) push notifications are enabled, the device push token and preferred display language (`English` or `Hindi`) are stored for signed-in Administrators and deactivated upon logout.
5. **Local Device Storage (Offline Queue & Preferences):**
   - Unsynced offline fuel entries, locally cached vehicle lists, and language preferences (`EN` / `हिंदी`) are stored on the device using encrypted session storage and local SQLite storage.

---

## 3. Information We Do NOT Collect

- We do **not** collect continuous GPS or background location tracking data.
- We do **not** track or store personal contacts, SMS, call logs, financial bank/UPI/credit-card details, or advertising IDs.
- We do **not** display third-party advertisements or sell, rent, or share any user data with third-party data brokers or marketing networks.

---

## 4. How We Use Information

All collected data is used strictly for legitimate school transport administration:
- Recording, validating, and auditing vehicle fuel consumption and full-tank mileage.
- Detecting unusual odometer or fuel quantity entries for administrative review.
- Enforcing school holiday and working-day schedules.
- Generating Bus-wise and Monthly fuel expenditure reports (`PDF`, `Excel`, `CSV`) for school accounting and compliance.
- Delivering real-time fuel submission and review alerts to authorized Administrators.

---

## 5. Third-Party Infrastructure & Service Providers

To deliver secure cloud synchronization, storage, and notifications, the App relies on trusted service providers acting strictly as data processors for the School:
- **PostgreSQL Database & Private Object Storage (Supabase):** Stores vehicle/fuel records and encrypted receipt images under restricted access controls.
- **Cloud API Hosting (Render):** Processes encrypted HTTPS API requests (`TLS/SSL`).
- **Google Firebase Cloud Messaging (optional, when configured):** Delivers real-time notification payloads to Administrator devices.

No data is shared outside these operational infrastructure providers except where required by applicable law.

---

## 6. Permissions Requested on Your Device

- **Internet / Network State:** To sync fuel records, download fleet/holiday updates, and export reports.
- **Camera / Photo Access:** To capture and attach mandatory fuel receipt photos and optional vehicle photos.
- **Notifications (Android 13+ / iOS):** To alert signed-in Administrators about submitted or flagged fuel entries.

---

## 7. Data Security & Retention

- All network communication uses HTTPS (`TLS`) encryption; cleartext HTTP traffic is disabled.
- Administrator sessions use signed tokens stored in secure hardware-backed keystore storage (`flutter_secure_storage`), and access keys are stored using cryptographic hashing.
- Fuel, odometer, and audit records are retained as part of the School's institutional transport and financial records for as long as required by school audit and regulatory policies.

---

## 8. User Rights & Data Deletion Requests

Authorized drivers and administrators may contact the School Transport Administration at **anshulbhabra@gmail.com** to:
- Request correction of inaccurate driver/vehicle profile records.
- Request deactivation of notification device tokens or administrator accounts.
- Submit questions, privacy concerns, or deletion inquiries (note that historical financial/fuel audit logs required for school accounting may be retained per institutional compliance).

---

## 9. Children's Privacy

This application is a strictly internal institutional management tool intended solely for adult transport staff and School Administrators. It is not directed at children under 13 (or 18) years of age and does not knowingly collect personal information from students.

---

## 10. Updates to This Policy

Anshul Vidhya Mandir Higher Secondary School may update this Privacy Policy from time to time to reflect operational, legal, or feature updates. The updated effective date will be posted on this page.

---

**Anshul Vidhya Mandir Higher Secondary School**  
C.S. Azad Nagar, Bhabra, Dist. Alirajpur (M.P.), India  
Email: **anshulbhabra@gmail.com**
