import 'package:flutter/material.dart';
import '../../../core/constants/app_colors.dart';
import '../../../core/network/api_client.dart';
import '../../../core/storage/secure_storage.dart';
import '../../../core/widgets/school_branding.dart';
import '../anomalies/admin_anomalies_screen.dart';
import '../audit_settings/admin_audit_settings_screen.dart';
import '../fleet/admin_fleet_screen.dart';
import '../fuel_records/admin_fuel_records_screen.dart';
import '../reports/admin_reports_screen.dart';
import 'admin_dashboard_screen.dart';

class AdminShellScreen extends StatefulWidget {
  const AdminShellScreen({super.key});

  @override
  State<AdminShellScreen> createState() => _AdminShellScreenState();
}

class _AdminShellScreenState extends State<AdminShellScreen> {
  int _selectedIndex = 0;

  static const _titles = [
    'Admin Dashboard',
    'Fuel Records',
    'Fleet & Drivers',
    'Flagged Review',
    'Reports & Export',
    'Audit & Settings',
  ];

  Future<void> _logout() async {
    try {
      await ApiClient.dio.post<void>('/auth/admin/logout');
    } catch (_) {}
    await SecureSessionStorage.clearAdminSession();
    if (!mounted) return;
    Navigator.of(context).popUntil((route) => route.isFirst);
  }

  @override
  Widget build(BuildContext context) {
    final screens = const [
      AdminDashboardBody(),
      AdminFuelRecordsScreen(),
      AdminFleetScreen(),
      AdminAnomaliesScreen(),
      AdminReportsScreen(),
      AdminAuditSettingsScreen(),
    ];

    return Scaffold(
      appBar: AppBar(
        title: Row(
          children: [
            const SchoolLogoWidget(size: 32),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                _titles[_selectedIndex],
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ],
        ),
        actions: [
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
        destinations: const [
          NavigationDestination(icon: Icon(Icons.dashboard_outlined), label: 'Home'),
          NavigationDestination(icon: Icon(Icons.receipt_long_outlined), label: 'Records'),
          NavigationDestination(icon: Icon(Icons.directions_bus_outlined), label: 'Fleet'),
          NavigationDestination(icon: Icon(Icons.flag_outlined), label: 'Alerts'),
          NavigationDestination(icon: Icon(Icons.bar_chart_outlined), label: 'Reports'),
          NavigationDestination(icon: Icon(Icons.settings_outlined), label: 'More'),
        ],
      ),
    );
  }
}
