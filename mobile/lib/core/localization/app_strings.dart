import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../constants/app_colors.dart';
import '../network/api_client.dart';
import '../storage/local_db.dart';
import '../storage/secure_storage.dart';

class LocaleNotifier extends StateNotifier<String> {
  LocaleNotifier() : super('en') {
    _loadSaved();
  }

  Future<void> _loadSaved() async {
    try {
      final code = await LocalAppDatabase.loadLanguageCode();
      if (mounted) state = code;
    } catch (_) {}
  }

  Future<void> setLanguage(String code) async {
    final normalized = code == 'hi' ? 'hi' : 'en';
    if (state == normalized) return;
    state = normalized;
    try {
      await LocalAppDatabase.saveLanguageCode(normalized);
    } catch (_) {}

    // Sync Admin notification language preference silently if signed in
    try {
      final token = await SecureSessionStorage.getAdminToken();
      if (token != null && token.isNotEmpty) {
        await ApiClient.dio.patch<void>(
          '/notifications/language',
          data: {'preferredLanguage': normalized},
        );
      }
    } catch (_) {}
  }
}

final localeProvider = StateNotifierProvider<LocaleNotifier, String>(
  (ref) => LocaleNotifier(),
);

class GlobalLanguageToggle extends ConsumerWidget {
  const GlobalLanguageToggle({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final lang = ref.watch(localeProvider);
    final isHi = lang == 'hi';

    return Container(
      margin: const EdgeInsets.symmetric(vertical: 8, horizontal: 4),
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.16),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: AppColors.schoolYellow.withValues(alpha: 0.8), width: 1),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          _LangPill(
            label: 'EN',
            selected: !isHi,
            onTap: () => ref.read(localeProvider.notifier).setLanguage('en'),
          ),
          _LangPill(
            label: 'हिंदी',
            selected: isHi,
            onTap: () => ref.read(localeProvider.notifier).setLanguage('hi'),
          ),
        ],
      ),
    );
  }
}

class _LangPill extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _LangPill({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      borderRadius: BorderRadius.circular(16),
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
        decoration: BoxDecoration(
          color: selected ? AppColors.schoolYellow : Colors.transparent,
          borderRadius: BorderRadius.circular(16),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 11,
            fontWeight: FontWeight.w800,
            color: selected ? AppColors.primaryBlue : Colors.white,
          ),
        ),
      ),
    );
  }
}

class AppStrings {
  final String lang;

  const AppStrings(this.lang);

  bool get isHi => lang == 'hi';

  String t(String key) {
    final map = isHi ? _hi : _en;
    return map[key] ?? _en[key] ?? key;
  }

  static const Map<String, String> _en = {
    'select_vehicle': 'Select Vehicle for Fuel Entry',
    'offline_banner': 'Offline mode active. Entries will save locally and sync automatically.',
    'no_vehicles': 'No active vehicles found. Pull down to refresh once connected to the backend.',
    'admin_mode': 'Admin Mode',
    'admin_card_sub': 'Review fuel records, manage fleet & view reports',
    'pending': 'Pending',
    'fuel_entry': 'Fuel Entry',
    'vehicle': 'Vehicle',
    'assigned_driver': 'Assigned Driver',
    'no_driver_assigned': 'No fixed driver assigned (contact Admin)',
    'date': 'Date',
    'time': 'Time',
    'previous_reading': 'Previous Reading',
    'current_reading': 'Current Reading',
    'fuel_quantity': 'Fuel Quantity (Litres)',
    'fuel_amount': 'Fuel Amount (₹)',
    'kilometres': 'Kilometres',
    'mileage': 'Mileage',
    'receipt_photo': 'Fuel Receipt Photo *',
    'capture_upload_receipt': 'Capture or Upload Receipt',
    'replace_receipt': 'Replace Receipt Photo',
    'attach_receipt_title': 'Attach Fuel Receipt',
    'capture_camera': 'Capture with Camera',
    'upload_gallery': 'Upload from Gallery',
    'remarks_optional': 'Remarks (Optional)',
    'submit_entry': 'Submit Entry',
    'submitting': 'Submitting...',
    'entry_history': 'Entry History',
    'entry_successful': 'Entry Successful',
    'saved_locally_pending': 'Saved Locally (Pending Sync)',
    'transaction_id': 'Transaction ID',
    'return_dashboard': 'Return to Dashboard',
    'add_another_entry': 'Add Another Entry',
    'offline_sync_status': 'Offline Sync Status',
    'sync_now': 'Sync Now',
    'no_offline_entries': 'No local offline fuel entries recorded yet.',
    'no_history_yet': 'No fuel transactions recorded for this vehicle yet.',
    'enter_odometer': 'Enter odometer reading',
    'invalid_odometer': 'Enter a valid reading',
    'odometer_lower_err': 'Cannot be less than previous reading',
    'optional': 'Optional',
    'not_entered': 'Not Entered',
    'backdate_entry': 'Backdate Entry',
    'must_be_gt_zero': 'Must be > 0',
    'receipt_mandatory_err': 'Fuel receipt photo is mandatory before submitting.',
    'admin_login': 'Admin Login',
    'admin_access': 'Administrator Access',
    'admin_access_key': 'Admin Access Key',
    'enter_access_key': 'Enter Admin Access Key',
    'login_admin_btn': 'Login to Admin Mode',
    'admin_dashboard': 'Admin Dashboard',
    'fuel_records': 'Fuel Records',
    'fleet_drivers': 'Fleet & Drivers',
    'flagged_review': 'Flagged Review',
    'reports_export': 'Reports & Export',
    'audit_settings': 'Settings & About',
    'nav_home': 'Home',
    'nav_records': 'Records',
    'nav_fleet': 'Fleet',
    'nav_alerts': 'Alerts',
    'nav_reports': 'Reports',
    'nav_more': 'More',
    'monthly_fleet_overview': 'Monthly & Fleet Overview',
    'total_vehicles': 'Total Vehicles',
    'active_vehicles': 'Active Vehicles',
    'active_drivers': 'Active Drivers',
    'todays_entries': "Today's Entries",
    'monthly_expense': 'Monthly Expense',
    'total_litres': 'Total Litres',
    'flagged_transactions': 'Flagged Transactions (Requires Review)',
    'recent_transactions': 'Recent Fuel Transactions',
    'open_flagged_alerts': 'Open Flagged Alerts',
    'bus_wise_report': 'Bus-wise Report',
    'monthly_report': 'Monthly Report',
    'select_vehicle_label': 'Select Vehicle',
    'from_date': 'From Date',
    'to_date': 'To Date',
    'generate_report': 'Generate Report',
    'reset_filters': 'Reset Filters',
    'select_month': 'Select Month',
    'select_year': 'Select Year',
    'avg_gap_days': 'Avg Working Day Gap',
    'working_day_gap': 'Working Day Gap',
    'gap_breakdown_title': 'Working Day Gap Breakdown',
    'previous_fuel_entry': 'Previous Fuel Entry',
    'current_fuel_entry': 'Current Fuel Entry',
    'total_calendar_days': 'Total Calendar Days',
    'sundays_label': 'Sundays (Weekly Off)',
    'other_holidays_label': 'Other Holidays',
    'total_unique_non_working': 'Total Unique Non-Working Days',
    'actual_working_day_gap': 'Actual Working Day Gap',
    'days_unit': 'Days',
    'excluded_dates_list': 'Excluded Non-Working Dates:',
    'working_day_tag': 'WORKING DAY',
    'mark_holiday': 'Holiday (Non-Working)',
    'mark_working_day': 'Working Day Override',
    'holiday_category_label': 'Category',
    'applies_to_label': 'Applies To',
    'all_vehicles_label': 'All Vehicles (School-wide)',
    'block_driver_entry_label': 'Block driver fuel entry on this date',
    'weekly_off_note': 'Sundays are excluded automatically in Working Day Gap calculations unless marked as a Working Day.',
    'total_km': 'Total KM Travelled',
    'overall_mileage': 'Overall Mileage (km/L)',
    'total_fuel_litres': 'Total Fuel Filled (L)',
    'total_fuel_amount': 'Total Fuel Amount (₹)',
    'grand_total_fuel': 'Grand Total Fuel Filled (Litres)',
    'grand_total_expense': 'Grand Total Fuel Expenditure (₹)',
    'download_pdf': 'Download PDF',
    'download_excel': 'Download Excel (.xlsx)',
    'download_csv': 'Download CSV',
    'notifications': 'Notifications',
    'mark_all_read': 'Mark All as Read',
    'clear_history': 'Clear History',
    'no_notifications': 'No notifications yet.',
    'about_app': 'About Application',
    'vehicles': 'Vehicles',
    'drivers': 'Drivers',
    'audit_logs': 'Audit Logs',
    'settings': 'Settings',
    'change_admin_key': 'Change Admin Access Key',
    'search_records_hint': 'Search vehicle, driver, or transaction ID...',
    'flagged_only': 'Flagged Only',
    'filters_sort': 'Filters & Sort',
    'add_historical_entry': 'Add Historical Entry',
    'edit_entry': 'Edit Entry',
    'delete_entry': 'Cancel / Delete Entry',
    'retry': 'Retry',
    'holidays': 'Holidays',
    'holiday_management': 'Holiday Calendar & Blocking',
    'block_holiday': 'Block Holiday',
    'block_sundays': 'Block Month Sundays',
    'unblock_holiday': 'Unblock',
    'holiday_blocked_today': 'Holiday Today — Fuel Entry Blocked',
    'holiday_entry_disabled_msg': 'Today is marked as a holiday. Drivers cannot submit fuel entries today.',
    'upcoming_holidays': 'Highlighted Holidays',
    'no_holidays_blocked': 'No holidays blocked yet.',
    'holiday_title_label': 'Holiday Title (English) *',
    'holiday_title_hi_label': 'Holiday Title (Hindi - optional)',
    'holiday_reason_label': 'Reason / Note (optional)',
    'select_date': 'Select Date',
    'holiday_tag': 'HOLIDAY',
    'import_excel': 'Import Excel (.xlsx)',
    'download_import_format': 'Download Import Format (.xlsx)',
    'select_excel_file': 'Choose .xlsx File & Import',
    'importing_excel': 'Importing Excel data...',
    'import_summary_title': 'Excel Import Summary',
    'rows_imported': 'Rows Imported',
    'duplicates_skipped': 'Duplicates Skipped',
    'flagged_entries': 'Flagged for Review',
    'row_errors': 'Row Warnings / Errors',
    'privacy_policy': 'Privacy Policy',
    'terms_conditions': 'Terms & Conditions',
    'app_pin_title': 'School App Access PIN',
    'app_pin_subtitle': 'Authorized Anshul Vidhya Mandir drivers & staff only.',
    'enter_app_pin': 'Enter 6-digit School App PIN',
    'verify_continue': 'Verify & Open App',
    'need_pin_contact': 'If you need a PIN, please contact the School Admin Office (anshulbhabra@gmail.com).',
    'invalid_app_pin': 'Invalid PIN. If you need a PIN, contact School Admin Office.',
    'change_app_pin': 'Change School App PIN',
    'lock_app_pin': 'Lock App Access PIN (This Device)',
  };

  static const Map<String, String> _hi = {
    'select_vehicle': 'ईंधन एंट्री के लिए वाहन चुनें',
    'offline_banner': 'ऑफलाइन मोड सक्रिय है। एंट्री फोन में सुरक्षित होगी और इंटरनेट आने पर सिंक होगी।',
    'no_vehicles': 'कोई सक्रिय वाहन नहीं मिला। पुनः प्रयास करने के लिए नीचे खींचें।',
    'admin_mode': 'एडमिन मोड',
    'admin_card_sub': 'ईंधन रिकॉर्ड देखें, वाहन प्रबंधन और रिपोर्ट देखें',
    'pending': 'बाकी',
    'fuel_entry': 'ईंधन एंट्री',
    'vehicle': 'वाहन',
    'assigned_driver': 'नियुक्त ड्राइवर',
    'no_driver_assigned': 'कोई ड्राइवर नियुक्त नहीं है (एडमिन से संपर्क करें)',
    'date': 'दिनांक',
    'time': 'समय',
    'previous_reading': 'पिछली मीटर रीडिंग',
    'current_reading': 'वर्तमान मीटर रीडिंग',
    'fuel_quantity': 'ईंधन की मात्रा',
    'fuel_amount': 'ईंधन की राशि',
    'kilometres': 'किलोमीटर',
    'mileage': 'माइलेज',
    'receipt_photo': 'रसीद की फोटो *',
    'capture_upload_receipt': 'रसीद की फोटो लें या चुनें',
    'replace_receipt': 'रसीद की फोटो बदलें',
    'attach_receipt_title': 'ईंधन रसीद संलग्न करें',
    'capture_camera': 'कैमरे से फोटो लें',
    'upload_gallery': 'गैलरी से चुनें',
    'remarks_optional': 'टिप्पणी (वैकल्पिक)',
    'submit_entry': 'एंट्री जमा करें',
    'submitting': 'जमा हो रहा है...',
    'entry_history': 'पिछली एंट्री',
    'entry_successful': 'एंट्री सफलतापूर्वक दर्ज हुई',
    'saved_locally_pending': 'फोन में सहेजी गई (सिंक बाकी)',
    'transaction_id': 'लेन-देन क्रमांक',
    'return_dashboard': 'होम पेज पर जाएं',
    'add_another_entry': 'नई एंट्री जोड़ें',
    'offline_sync_status': 'ऑफलाइन सिंक स्थिति',
    'sync_now': 'अभी सिंक करें',
    'no_offline_entries': 'कोई स्थानीय ऑफलाइन एंट्री नहीं है।',
    'no_history_yet': 'इस वाहन की अभी तक कोई ईंधन एंट्री नहीं है।',
    'enter_odometer': 'मीटर रीडिंग दर्ज करें',
    'invalid_odometer': 'सही मीटर रीडिंग दर्ज करें',
    'odometer_lower_err': 'पिछली रीडिंग से कम नहीं हो सकती',
    'optional': 'वैकल्पिक',
    'not_entered': 'दर्ज नहीं',
    'backdate_entry': 'पिछली तिथि की एंट्री',
    'must_be_gt_zero': '0 से अधिक होना चाहिए',
    'receipt_mandatory_err': 'जमा करने से पहले रसीद की फोटो आवश्यक है।',
    'admin_login': 'एडमिन लॉगिन',
    'admin_access': 'प्रशासक प्रवेश',
    'admin_access_key': 'एडमिन एक्सेस कुंजी',
    'enter_access_key': 'एडमिन एक्सेस कुंजी दर्ज करें',
    'login_admin_btn': 'एडमिन मोड में लॉगिन करें',
    'admin_dashboard': 'एडमिन डैशबोर्ड',
    'fuel_records': 'ईंधन रिकॉर्ड',
    'fleet_drivers': 'वाहन और ड्राइवर',
    'flagged_review': 'अलर्ट समीक्षा',
    'reports_export': 'रिपोर्ट और डाउनलोड',
    'audit_settings': 'सेटिंग्स और जानकारी',
    'nav_home': 'डैशबोर्ड',
    'nav_records': 'रिकॉर्ड',
    'nav_fleet': 'वाहन',
    'nav_alerts': 'अलर्ट',
    'nav_reports': 'रिपोर्ट',
    'nav_more': 'अधिक',
    'monthly_fleet_overview': 'मासिक एवं वाहन सारांश',
    'total_vehicles': 'कुल वाहन',
    'active_vehicles': 'सक्रिय वाहन',
    'active_drivers': 'सक्रिय ड्राइवर',
    'todays_entries': 'आज की एंट्री',
    'monthly_expense': 'मासिक खर्च',
    'total_litres': 'कुल ईंधन (लीटर)',
    'flagged_transactions': 'समीक्षा हेतु चिन्हित एंट्री',
    'recent_transactions': 'हाल की ईंधन एंट्री',
    'open_flagged_alerts': 'लंबित अलर्ट',
    'bus_wise_report': 'बस-वार रिपोर्ट',
    'monthly_report': 'मासिक रिपोर्ट',
    'select_vehicle_label': 'वाहन चुनें',
    'from_date': 'दिनांक से',
    'to_date': 'दिनांक तक',
    'generate_report': 'रिपोर्ट बनाएं',
    'reset_filters': 'रीसेट करें',
    'select_month': 'माह चुनें',
    'select_year': 'वर्ष चुनें',
    'avg_gap_days': 'औसत कार्य दिवस अंतराल',
    'working_day_gap': 'कार्य दिवसों का अंतराल',
    'gap_breakdown_title': 'कार्य दिवस अंतराल विवरण',
    'previous_fuel_entry': 'पिछली ईंधन एंट्री',
    'current_fuel_entry': 'वर्तमान ईंधन एंट्री',
    'total_calendar_days': 'कुल कैलेंडर दिन',
    'sundays_label': 'रविवार (साप्ताहिक अवकाश)',
    'other_holidays_label': 'अन्य अवकाश',
    'total_unique_non_working': 'कुल अद्वितीय गैर-कार्य दिवस',
    'actual_working_day_gap': 'वास्तविक कार्य दिवस अंतराल',
    'days_unit': 'दिन',
    'excluded_dates_list': 'शामिल नहीं किए गए अवकाश:',
    'working_day_tag': 'कार्य दिवस',
    'mark_holiday': 'अवकाश (गैर-कार्य दिवस)',
    'mark_working_day': 'कार्य दिवस अपवाद (Working Day)',
    'holiday_category_label': 'श्रेणी',
    'applies_to_label': 'किस वाहन पर लागू',
    'all_vehicles_label': 'सभी वाहन (पूरे विद्यालय के लिए)',
    'block_driver_entry_label': 'इस दिन ड्राइवर की ईंधन एंट्री बंद रखें',
    'weekly_off_note': 'कार्य दिवस अंतराल में रविवार स्वतः घटते हैं, जब तक उसे कार्य दिवस न बनाया जाए।',
    'total_km': 'कुल किलोमीटर',
    'overall_mileage': 'कुल माइलेज (km/L)',
    'total_fuel_litres': 'कुल ईंधन (लीटर)',
    'total_fuel_amount': 'कुल राशि (₹)',
    'grand_total_fuel': 'महायोग कुल ईंधन (लीटर)',
    'grand_total_expense': 'महायोग कुल ईंधन व्यय (₹)',
    'download_pdf': 'PDF डाउनलोड करें',
    'download_excel': 'Excel (.xlsx) डाउनलोड करें',
    'download_csv': 'CSV डाउनलोड करें',
    'notifications': 'सूचना केंद्र',
    'mark_all_read': 'सभी पढ़ा हुआ चिह्नित करें',
    'clear_history': 'सूचना इतिहास साफ़ करें',
    'no_notifications': 'अभी कोई सूचना नहीं है।',
    'about_app': 'ऐप के बारे में',
    'vehicles': 'वाहन',
    'drivers': 'ड्राइवर',
    'audit_logs': 'ऑडिट लॉग',
    'settings': 'सेटिंग्स',
    'change_admin_key': 'एडमिन कुंजी बदलें',
    'search_records_hint': 'वाहन, ड्राइवर या लेन-देन आईडी खोजें...',
    'flagged_only': 'केवल चिन्हित',
    'filters_sort': 'फ़िल्टर और क्रम',
    'add_historical_entry': 'पुरानी एंट्री जोड़ें',
    'edit_entry': 'एंट्री संपादित करें',
    'delete_entry': 'एंट्री रद्द करें',
    'retry': 'पुनः प्रयास करें',
    'holidays': 'अवकाश कैलेंडर',
    'holiday_management': 'अवकाश कैलेंडर और एंट्री रोक',
    'block_holiday': 'अवकाश जोड़ें / रोकें',
    'block_sundays': 'इस माह के सभी रविवार ब्लॉक करें',
    'unblock_holiday': 'अवकाश हटाएं',
    'holiday_blocked_today': 'आज अवकाश है — ईंधन एंट्री बंद है',
    'holiday_entry_disabled_msg': 'आज अवकाश घोषित है। ड्राइवर आज नई ईंधन एंट्री जमा नहीं कर सकते।',
    'upcoming_holidays': 'घोषित अवकाश तिथियां',
    'no_holidays_blocked': 'अभी कोई अवकाश निर्धारित नहीं है।',
    'holiday_title_label': 'अवकाश का नाम (अंग्रेज़ी) *',
    'holiday_title_hi_label': 'अवकाश का नाम (हिंदी - वैकल्पिक)',
    'holiday_reason_label': 'कारण / विवरण (वैकल्पिक)',
    'select_date': 'दिनांक चुनें',
    'holiday_tag': 'अवकाश',
    'import_excel': 'Excel (.xlsx) इम्पोर्ट करें',
    'download_import_format': 'इम्पोर्ट फ़ॉर्मेट (.xlsx) डाउनलोड करें',
    'select_excel_file': '.xlsx फ़ाइल चुनें और इम्पोर्ट करें',
    'importing_excel': 'Excel डेटा इम्पोर्ट हो रहा है...',
    'import_summary_title': 'Excel इम्पोर्ट सारांश',
    'rows_imported': 'इम्पोर्ट हुई एंट्री',
    'duplicates_skipped': 'डुप्लिकेट छोड़ी गई',
    'flagged_entries': 'समीक्षा हेतु चिन्हित',
    'row_errors': 'पंक्ति त्रुटियां / चेतावनी',
    'privacy_policy': 'गोपनीयता नीति (Privacy Policy)',
    'terms_conditions': 'नियम और शर्तें (Terms)',
    'app_pin_title': 'स्कूल ऐप एक्सेस पिन',
    'app_pin_subtitle': 'केवल अंशुल विद्या मंदिर के अधिकृत ड्राइवर और स्टाफ के लिए।',
    'enter_app_pin': '6-अंकीय स्कूल ऐप पिन दर्ज करें',
    'verify_continue': 'सत्यापित करें और ऐप खोलें',
    'need_pin_contact': 'यदि आपको पिन चाहिए, तो कृपया स्कूल एडमिन कार्यालय (anshulbhabra@gmail.com) से संपर्क करें।',
    'invalid_app_pin': 'गलत पिन। पिन के लिए स्कूल एडमिन कार्यालय से संपर्क करें।',
    'change_app_pin': 'स्कूल ऐप पिन बदलें',
    'lock_app_pin': 'इस डिवाइस पर ऐप पिन लॉक करें',
  };
}
