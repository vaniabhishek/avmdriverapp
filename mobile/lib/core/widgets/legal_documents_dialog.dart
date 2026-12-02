import 'package:flutter/material.dart';
import '../config/app_config.dart';
import '../constants/app_colors.dart';

enum LegalDocumentType { privacyPolicy, termsAndConditions }

/// Base URL for the public GitHub Pages legal documents repository.
/// Hosted at: https://github.com/vaniabhishek/anshul-drive-legal
const String _legalBaseUrl = 'https://vaniabhishek.github.io/anshul-drive-legal';

Future<void> showLegalDocumentDialog(
  BuildContext context, {
  required LegalDocumentType type,
}) {
  final isPrivacy = type == LegalDocumentType.privacyPolicy;
  final title = isPrivacy ? 'Privacy Policy' : 'Terms & Conditions';
  final publicUrl = isPrivacy
      ? '$_legalBaseUrl/privacy-policy.html'
      : '$_legalBaseUrl/terms.html';

  return showDialog<void>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(title, style: const TextStyle(fontWeight: FontWeight.w800, color: AppColors.primaryBlue)),
      content: SizedBox(
        width: double.maxFinite,
        child: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                '${AppConfig.appTitle}\n${AppConfig.schoolName}\n${AppConfig.schoolLocation}\nEffective Date: 30 November 2026\nEmail: anshulbhabra@gmail.com',
                style: const TextStyle(fontSize: 12, color: AppColors.mutedText, height: 1.45),
              ),
              const SizedBox(height: 8),
              SelectableText(
                'Public URL: $publicUrl',
                style: const TextStyle(fontSize: 11, color: AppColors.primaryBlue, fontWeight: FontWeight.w700),
              ),
              const Divider(height: 18),
              Text(
                isPrivacy ? _privacySummary : _termsSummary,
                style: const TextStyle(fontSize: 13, color: AppColors.darkText, height: 1.5),
              ),
            ],
          ),
        ),
      ),
      actions: [
        ElevatedButton(
          onPressed: () => Navigator.pop(ctx),
          child: const Text('Close'),
        ),
      ],
    ),
  );
}

const String _privacySummary = '''
1. Purpose
Anshul – Drive App is an internal fleet & fuel management application exclusively for Anshul Vidhya Mandir Higher Secondary School.

2. Information Collected
• Vehicle & Driver Operational Records: Assigned bus/Force vehicle, driver name/code, odometer readings (km), fuel litres, amount (₹), date/time (IST), and working-day gap metrics.
• Receipt & Vehicle Photos: Camera/gallery images uploaded to verify fuel bills and vehicle records, stored securely in private cloud storage accessible only to authorized Administrators.
• Admin Auth & Push Tokens: Encrypted Admin session tokens, audit logs, and optional FCM device tokens (deactivated on logout).
• Local Storage: Offline fuel queue and EN/हिंदी language preferences saved locally on the device.

3. What Is NOT Collected
• No continuous GPS/background location tracking.
• No personal contacts, SMS, call logs, bank/card details, ads, or third-party data sales.

4. Security & Retention
All network calls use encrypted HTTPS (TLS). Records are retained per institutional school audit policies. Contact anshulbhabra@gmail.com for corrections, token deactivation, or data requests.
''';

const String _termsSummary = '''
1. Authorized Institutional Use Only
By using Anshul – Drive App, you agree to these Terms & Conditions of Anshul Vidhya Mandir Higher Secondary School. Only authorized School transport staff and Administrators may access the App.

2. Driver Responsibilities
• Submit fuel entries strictly for your fixed assigned vehicle using full-tank-to-full-tank entries.
• Provide truthful odometer readings, fuel quantity (L), amount (₹), and genuine fuel receipt photos.
• Comply with blocked school holidays configured by Administration and sync offline entries promptly.

3. Administrator Responsibilities
Safeguard Admin access keys, maintain accurate fleet/holiday configurations, and use historical edits/imports solely to preserve accurate school records. All Admin changes are logged in the audit trail.

4. Intellectual Property & Governing Law
All School logos, app branding, reports, and data belong to Anshul Vidhya Mandir Higher Secondary School. Governed by the laws of India (jurisdiction: Alirajpur / Madhya Pradesh). Contact: anshulbhabra@gmail.com.
''';
