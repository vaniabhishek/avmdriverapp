import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/constants/app_colors.dart';
import '../../../core/localization/app_strings.dart';
import '../../../core/network/api_client.dart';
import '../../../core/services/notification_service.dart';
import '../../../core/storage/secure_storage.dart';
import '../../../core/widgets/school_branding.dart';
import '../anomalies/admin_anomalies_screen.dart';
import '../audit_settings/admin_audit_settings_screen.dart';
import '../fleet/admin_fleet_screen.dart';
import '../fuel_records/admin_fuel_records_screen.dart';
import '../holidays/admin_holidays_screen.dart';
import '../notifications/admin_notifications_screen.dart';
import '../reports/admin_reports_screen.dart';
import 'admin_dashboard_screen.dart';

class AdminShellScreen extends ConsumerStatefulWidget {
  const AdminShellScreen({super.key});

  @override
  ConsumerState<AdminShellScreen> createState() => _AdminShellScreenState();
}

class _AdminShellScreenState extends ConsumerState<AdminShellScreen> {
  int _selectedIndex = 0;

  static const _titleKeys = [
    'admin_dashboard',
    'fuel_records',
    'fleet_drivers',
    'flagged_review',
    'reports_export',
    'audit_settings',
  ];

  Future<void> _logout() async {
    await NotificationService.unregisterOnLogout();
    try {
      await ApiClient.dio.post<void>('/auth/admin/logout');
    } catch (_) {}
    await SecureSessionStorage.clearAdminSession();
    if (!mounted) return;
    Navigator.of(context).popUntil((route) => route.isFirst);
  }

  @override
  Widget build(BuildContext context) {
    final s = AppStrings(ref.watch(localeProvider));
    final unreadCount = ref.watch(unreadNotificationCountProvider).valueOrNull ?? 0;

    const screens = [
      AdminDashboardBody(),
      AdminFuelRecordsScreen(),
      AdminFleetScreen(),
      AdminAnomaliesScreen(),
      AdminReportsScreen(),
      AdminAuditSettingsScreen(),
    ];

    return Scaffold(
      appBar: AppBar(
        titleSpacing: 8,
        title: Row(
          children: [
            const SchoolLogoWidget(size: 30),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                s.t(_titleKeys[_selectedIndex]),
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(fontSize: 16),
              ),
            ),
          ],
        ),
        actions: [
          const GlobalLanguageToggle(),
          IconButton(
            tooltip: s.t('holidays'),
            onPressed: () {
              Navigator.of(context).push(
                MaterialPageRoute<void>(builder: (_) => const AdminHolidaysScreen()),
              );
            },
            icon: const Icon(Icons.event_busy_outlined),
          ),
          IconButton(
            tooltip: s.t('notifications'),
            onPressed: () async {
              await Navigator.of(context).push(
                MaterialPageRoute<void>(builder: (_) => const AdminNotificationsScreen()),
              );
              ref.invalidate(unreadNotificationCountProvider);
            },
            icon: unreadCount > 0
                ? Badge(
                    label: Text('$unreadCount'),
                    backgroundColor: AppColors.schoolYellow,
                    textColor: AppColors.primaryBlue,
                    child: const Icon(Icons.notifications_outlined),
                  )
                : const Icon(Icons.notifications_outlined),
          ),
          IconButton(
            tooltip: 'Logout',
            onPressed: _logout,
            icon: const Icon(Icons.logout),
          ),
        ],
      ),
      body: IndexedStack(
        index: _selectedIndex,
        children: screens,
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _selectedIndex,
        indicatorColor: AppColors.schoolYellow.withValues(alpha: 0.35),
        onDestinationSelected: (idx) => setState(() => _selectedIndex = idx),
        labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
        destinations: [
          NavigationDestination(icon: const Icon(Icons.dashboard_outlined), label: s.t('nav_home')),
          NavigationDestination(icon: const Icon(Icons.receipt_long_outlined), label: s.t('nav_records')),
          NavigationDestination(icon: const Icon(Icons.directions_bus_outlined), label: s.t('nav_fleet')),
          NavigationDestination(icon: const Icon(Icons.flag_outlined), label: s.t('nav_alerts')),
          NavigationDestination(icon: const Icon(Icons.bar_chart_outlined), label: s.t('nav_reports')),
          NavigationDestination(icon: const Icon(Icons.settings_outlined), label: s.t('nav_more')),
        ],
      ),
    );
  }
}
