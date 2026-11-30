import { Router } from 'express';

function renderLegalPageHtml(params: {
  title: string;
  effectiveDate: string;
  bodyHtml: string;
  otherLinkHref: string;
  otherLinkLabel: string;
}): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${params.title} | Anshul – Drive App</title>
  <style>
    :root {
      --primary: #31358E;
      --accent: #E8C914;
      --bg: #F3F4F6;
      --card: #FFFFFF;
      --text: #1F2937;
      --muted: #6B7280;
      --border: #E5E7EB;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.65;
    }
    header {
      background: var(--primary);
      color: #FFFFFF;
      padding: 24px 16px;
      border-bottom: 4px solid var(--accent);
      text-align: center;
    }
    header h1 {
      margin: 0;
      font-size: 24px;
      font-weight: 800;
    }
    header p {
      margin: 6px 0 0;
      font-size: 13px;
      color: rgba(255, 255, 255, 0.85);
    }
    main {
      max-width: 820px;
      margin: 24px auto 48px;
      padding: 0 16px;
    }
    .card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 24px;
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.04);
    }
    .meta {
      background: #EEF2FF;
      border-left: 4px solid var(--primary);
      padding: 12px 14px;
      border-radius: 6px;
      font-size: 13px;
      margin-bottom: 20px;
    }
    h2 {
      color: var(--primary);
      font-size: 17px;
      margin: 22px 0 8px;
      border-bottom: 1px solid var(--border);
      padding-bottom: 4px;
    }
    ul {
      margin: 8px 0 14px;
      padding-left: 20px;
    }
    li { margin-bottom: 6px; }
    .nav {
      margin-top: 24px;
      padding-top: 16px;
      border-top: 1px solid var(--border);
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 10px;
      font-size: 13px;
    }
    a {
      color: var(--primary);
      font-weight: 700;
      text-decoration: none;
    }
    a:hover { text-decoration: underline; }
    footer {
      text-align: center;
      color: var(--muted);
      font-size: 12px;
      margin-top: 18px;
    }
  </style>
</head>
<body>
  <header>
    <h1>${params.title}</h1>
    <p>Anshul – Drive App • Anshul Vidhya Mandir Higher Secondary School</p>
  </header>
  <main>
    <div class="card">
      <div class="meta">
        <strong>Effective Date:</strong> ${params.effectiveDate}<br />
        <strong>Organization:</strong> Anshul Vidhya Mandir Higher Secondary School, C.S. Azad Nagar, Bhabra, Dist. Alirajpur (M.P.), India<br />
        <strong>Contact Email:</strong> <a href="mailto:anshulbhabra@gmail.com">anshulbhabra@gmail.com</a>
      </div>
      ${params.bodyHtml}
      <div class="nav">
        <a href="/">← Anshul – Drive App Home</a>
        <a href="${params.otherLinkHref}">${params.otherLinkLabel} →</a>
      </div>
    </div>
    <footer>
      © 2026 Anshul Vidhya Mandir Higher Secondary School. All rights reserved.
    </footer>
  </main>
</body>
</html>`;
}

const PRIVACY_BODY_HTML = `
  <h2>1. Overview &amp; Purpose</h2>
  <p><strong>Anshul – Drive App</strong> ("the App") is an internal school fleet and fuel management application operated exclusively by <strong>Anshul Vidhya Mandir Higher Secondary School</strong> ("the School"). It enables assigned school vehicle drivers to record full-tank diesel/fuel entries with receipt verification and enables authorized School Administrators to monitor vehicle mileage, review alerts, manage holiday calendars, and generate financial fuel reports.</p>

  <h2>2. Information We Collect</h2>
  <ul>
    <li><strong>Vehicle &amp; Driver Operational Records:</strong> Assigned vehicle details (<code>Bus 01</code>–<code>Bus 06</code>, <code>Force 01</code>–<code>Force 03</code>), driver name/code (and optional institutional contact number), odometer readings (km), fuel quantity (litres), fuel expenditure (₹), date/time (IST), working-day gap metrics, and optional remarks.</li>
    <li><strong>Fuel Receipt &amp; Vehicle Photos:</strong> Photos captured via camera or chosen from gallery to verify fuel pump receipts or vehicle profiles. Images are compressed on the device and stored securely in private cloud object storage accessible only to authorized Administrators.</li>
    <li><strong>Administrator Session &amp; Audit Logs:</strong> Admin username, encrypted session tokens, IP/user-agent audit context, and administrative edit logs.</li>
    <li><strong>Device Notification Tokens (Optional):</strong> Firebase Cloud Messaging device token and display language preference (<code>EN</code>/<code>HI</code>) for signed-in Administrators (deactivated on logout).</li>
    <li><strong>Local Offline Storage:</strong> Unsynced offline fuel entries, cached fleet directory, and language preferences stored locally in device SQLite and encrypted token storage.</li>
  </ul>

  <h2>3. Information We Do NOT Collect</h2>
  <ul>
    <li>No continuous GPS or background location tracking.</li>
    <li>No personal contacts, SMS, call logs, bank/card details, or advertising identifiers.</li>
    <li>No third-party advertisements, behavioral profiling, or data sales.</li>
  </ul>

  <h2>4. How Information Is Used</h2>
  <p>Collected data is used solely for school transport fuel tracking, mileage verification, anomaly detection, holiday enforcement, Bus-wise &amp; Monthly reporting (PDF/Excel/CSV), and Admin operational alerts.</p>

  <h2>5. Service Providers &amp; Data Security</h2>
  <ul>
    <li>Data is stored in managed PostgreSQL &amp; private object storage (Supabase), served over encrypted HTTPS (<code>TLS</code>) via Render, and optionally dispatched via Google Firebase Cloud Messaging.</li>
    <li>Cleartext HTTP traffic is disabled, Admin keys are cryptographically hashed, and access is strictly role-restricted.</li>
  </ul>

  <h2>6. Permissions Used</h2>
  <ul>
    <li><strong>Internet &amp; Network State:</strong> To sync fuel records, fleet updates, and exported reports.</li>
    <li><strong>Camera &amp; Photo Gallery:</strong> To capture and attach fuel receipt photographs.</li>
    <li><strong>Notifications:</strong> To send operational fuel alerts to signed-in Administrators.</li>
  </ul>

  <h2>7. Data Retention &amp; Deletion Requests</h2>
  <p>Operational records are retained per institutional school transport and accounting audit policies. Authorized users may email <a href="mailto:anshulbhabra@gmail.com">anshulbhabra@gmail.com</a> to request profile corrections, token deactivation, or data inquiries.</p>

  <h2>8. Children's Privacy</h2>
  <p>This App is intended exclusively for adult school drivers and School Administrators and does not knowingly collect personal information from students or children.</p>
`;

const TERMS_BODY_HTML = `
  <h2>1. Acceptance of Terms</h2>
  <p>By downloading or using <strong>Anshul – Drive App</strong>, you agree to these Terms and Conditions of <strong>Anshul Vidhya Mandir Higher Secondary School</strong>. Unauthorized individuals must not access or use the App.</p>

  <h2>2. Authorized Institutional Use</h2>
  <ul>
    <li>Use is restricted to official fuel management, odometer logging, holiday compliance, and reporting for School vehicles.</li>
    <li>Sharing Admin access keys, falsifying odometer readings, or submitting fabricated receipts is strictly prohibited.</li>
  </ul>

  <h2>3. Driver Responsibilities</h2>
  <ul>
    <li>Drivers must submit fuel entries exclusively for their fixed assigned vehicle following the School's full-tank-to-full-tank procedure.</li>
    <li>Every submission requires truthful odometer readings, fuel litres, amount (₹), and a clear official fuel receipt photograph.</li>
    <li>Drivers must respect blocked holiday dates configured by Administration and sync offline entries promptly when internet connectivity resumes.</li>
  </ul>

  <h2>4. Administrator Responsibilities</h2>
  <ul>
    <li>Administrators must protect Admin access credentials, keep vehicle/driver records accurate, manage holidays/working-day exceptions properly, and verify flagged entries.</li>
    <li>All historical record edits, cancellations, and Excel bulk imports are recorded in the institutional audit log.</li>
  </ul>

  <h2>5. Intellectual Property</h2>
  <p>The School name, emblem/logo, software application, reports, and documentation remain the exclusive property of <strong>Anshul Vidhya Mandir Higher Secondary School</strong>.</p>

  <h2>6. Disclaimer &amp; Limitation of Liability</h2>
  <p>The App is provided on an institutional operational basis. The School is not liable for indirect or consequential damages resulting from temporary internet outages, cloud downtime, or inaccurate manual inputs.</p>

  <h2>7. Governing Law &amp; Contact</h2>
  <p>These Terms are governed by the laws of <strong>India</strong> (jurisdiction: Alirajpur / Madhya Pradesh). Questions or support requests may be sent to <a href="mailto:anshulbhabra@gmail.com">anshulbhabra@gmail.com</a>.</p>
`;

export function createLegalRouter(): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    res.type('html').send(
      renderLegalPageHtml({
        title: 'Anshul – Drive App',
        effectiveDate: '30 November 2026',
        bodyHtml: `
          <h2>Official School Transport Fuel Management System</h2>
          <p><strong>Anshul – Drive App</strong> is the dedicated internal mobile application for <strong>Anshul Vidhya Mandir Higher Secondary School</strong> to manage bus and Force vehicle fuel logs, full-tank mileage, holiday calendars, and reports.</p>
          <ul>
            <li><a href="/privacy-policy">View Privacy Policy</a></li>
            <li><a href="/terms-and-conditions">View Terms &amp; Conditions</a></li>
            <li><a href="/api/v1/health">API Health Check (JSON)</a></li>
          </ul>
        `,
        otherLinkHref: '/privacy-policy',
        otherLinkLabel: 'Privacy Policy',
      })
    );
  });

  router.get('/privacy-policy', (_req, res) => {
    res.type('html').send(
      renderLegalPageHtml({
        title: 'Privacy Policy',
        effectiveDate: '30 November 2026',
        bodyHtml: PRIVACY_BODY_HTML,
        otherLinkHref: '/terms-and-conditions',
        otherLinkLabel: 'Terms & Conditions',
      })
    );
  });

  router.get(['/terms', '/terms-and-conditions'], (_req, res) => {
    res.type('html').send(
      renderLegalPageHtml({
        title: 'Terms & Conditions',
        effectiveDate: '30 November 2026',
        bodyHtml: TERMS_BODY_HTML,
        otherLinkHref: '/privacy-policy',
        otherLinkLabel: 'Privacy Policy',
      })
    );
  });

  return router;
}
