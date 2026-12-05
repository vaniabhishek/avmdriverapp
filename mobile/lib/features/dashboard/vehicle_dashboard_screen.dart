import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:share_plus/share_plus.dart';
import '../../core/config/app_config.dart';
import '../../core/constants/app_colors.dart';
import '../../core/localization/app_strings.dart';
import '../../core/network/api_client.dart';
import '../../core/widgets/legal_documents_dialog.dart';
import '../../core/widgets/school_branding.dart';
import '../admin/auth/admin_login_screen.dart';
import '../driver_fuel/data/fleet_repository.dart';
import '../driver_fuel/domain/fleet_models.dart';
import '../driver_fuel/presentation/fuel_entry_screen.dart';
import '../driver_fuel/presentation/offline_queue_screen.dart';
import '../driver_fuel/presentation/vehicle_history_screen.dart';

class VehicleDashboardScreen extends ConsumerWidget {
  const VehicleDashboardScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final bootstrapAsync = ref.watch(bootstrapProvider);
    final pendingCountAsync = ref.watch(pendingQueueCountProvider);
    final pendingCount = pendingCountAsync.valueOrNull ?? 0;
    final s = AppStrings(ref.watch(localeProvider));

    final bootData = bootstrapAsync.valueOrNull;
    if (bootData != null &&
        !bootData.isFromOfflineCache &&
        AppConfig.appVersionCode < bootData.appUpdate.minVersionCode) {
      final update = bootData.appUpdate;
      return Scaffold(
        appBar: AppBar(title: const Text(AppConfig.appTitle)),
        body: SafeArea(
          child: Center(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Card(
                child: Padding(
                  padding: const EdgeInsets.all(20),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(Icons.system_update, size: 56, color: AppColors.primaryBlue),
                      const SizedBox(height: 12),
                      const Text(
                        'App Update Required',
                        style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: AppColors.primaryBlue),
                      ),
                      const SizedBox(height: 8),
                      Text(
                        update.forceUpdateMessage ??
                            'A newer version of Anshul – Drive App is required to continue.',
                        textAlign: TextAlign.center,
                        style: const TextStyle(fontSize: 14, color: AppColors.darkText),
                      ),
                      const SizedBox(height: 14),
                      Text(
                        'Installed: ${AppConfig.appVersionDisplay}\nLatest: v${update.latestVersionName} (Build ${update.latestVersionCode})',
                        textAlign: TextAlign.center,
                        style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: AppColors.mutedText),
                      ),
                      if (update.apkDownloadUrl != null && update.apkDownloadUrl!.isNotEmpty) ...[
                        const SizedBox(height: 16),
                        ElevatedButton.icon(
                          onPressed: () => Share.share(update.apkDownloadUrl!),
                          icon: const Icon(Icons.download),
                          label: const Text('Get Update APK'),
                        ),
                        const SizedBox(height: 8),
                        TextButton.icon(
                          onPressed: () {
                            Clipboard.setData(ClipboardData(text: update.apkDownloadUrl!));
                            ScaffoldMessenger.of(context).showSnackBar(
                              const SnackBar(content: Text('Download link copied')),
                            );
                          },
                          icon: const Icon(Icons.copy, size: 16),
                          label: const Text('Copy Download Link'),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      );
    }

    return Scaffold(
      appBar: AppBar(
        titleSpacing: 10,
        title: const Row(
          children: [
            SchoolLogoWidget(size: 34),
            SizedBox(width: 8),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    AppConfig.appTitle,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
                  ),
                  Text(
                    AppConfig.schoolName,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 10, color: Colors.white70),
                  ),
                ],
              ),
            ),
          ],
        ),
        actions: [
          const GlobalLanguageToggle(),
          if (pendingCount > 0)
            IconButton(
              tooltip: '$pendingCount ${s.t('pending')}',
              onPressed: () async {
                await Navigator.of(context).push(
                  MaterialPageRoute<void>(builder: (_) => const OfflineQueueScreen()),
                );
                ref.invalidate(pendingQueueCountProvider);
              },
              icon: Badge(
                label: Text('$pendingCount'),
                backgroundColor: AppColors.schoolYellow,
                textColor: AppColors.primaryBlue,
                child: const Icon(Icons.cloud_upload, color: AppColors.schoolYellow),
              ),
            ),
          IconButton(
            tooltip: 'Refresh',
            onPressed: () {
              ref.invalidate(bootstrapProvider);
              ref.invalidate(pendingQueueCountProvider);
            },
            icon: const Icon(Icons.refresh),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () async {
          ref.invalidate(bootstrapProvider);
          ref.invalidate(pendingQueueCountProvider);
          await ref.read(bootstrapProvider.future);
        },
        child: bootstrapAsync.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, _) => ListView(
            padding: const EdgeInsets.all(24),
            children: [
              Text('$err'),
              const SizedBox(height: 12),
              ElevatedButton(
                onPressed: () => ref.invalidate(bootstrapProvider),
                child: Text(s.t('retry')),
              ),
            ],
          ),
          data: (data) => ListView(
            padding: const EdgeInsets.all(16),
            children: [
              if (data.isFromOfflineCache)
                Container(
                  margin: const EdgeInsets.only(bottom: 12),
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                  decoration: BoxDecoration(
                    color: AppColors.warningBg,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: AppColors.warningAmber.withValues(alpha: 0.4)),
                  ),
                  child: Row(
                    children: [
                      const Icon(Icons.wifi_off, color: AppColors.warningAmber, size: 18),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          s.t('offline_banner'),
                          style: const TextStyle(fontSize: 12, color: AppColors.darkText, fontWeight: FontWeight.w600),
                        ),
                      ),
                    ],
                  ),
                ),
              if (data.todayHoliday != null)
                Container(
                  margin: const EdgeInsets.only(bottom: 12),
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: AppColors.errorBg,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: AppColors.errorRed, width: 1.5),
                  ),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Icon(Icons.event_busy, color: AppColors.errorRed, size: 26),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              s.t('holiday_blocked_today'),
                              style: const TextStyle(
                                color: AppColors.errorRed,
                                fontWeight: FontWeight.w800,
                                fontSize: 14,
                              ),
                            ),
                            const SizedBox(height: 3),
                            Text(
                              '${data.todayHoliday!.localizedTitle(ref.watch(localeProvider))} (${data.todayHoliday!.holidayDateDisplay})'
                              '${data.todayHoliday!.reason != null && data.todayHoliday!.reason!.isNotEmpty ? ' • ${data.todayHoliday!.reason}' : ''}',
                              style: const TextStyle(
                                color: AppColors.darkText,
                                fontWeight: FontWeight.w700,
                                fontSize: 13,
                              ),
                            ),
                            const SizedBox(height: 3),
                            Text(
                              s.t('holiday_entry_disabled_msg'),
                              style: const TextStyle(fontSize: 12, color: AppColors.darkText),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              if (data.holidays.isNotEmpty)
                Container(
                  margin: const EdgeInsets.only(bottom: 12),
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                  decoration: BoxDecoration(
                    color: AppColors.warningBg,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: AppColors.schoolYellow),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          const Icon(Icons.calendar_month, size: 16, color: AppColors.warningAmber),
                          const SizedBox(width: 6),
                          Text(
                            s.t('upcoming_holidays'),
                            style: const TextStyle(
                              fontWeight: FontWeight.w800,
                              fontSize: 12,
                              color: AppColors.warningAmber,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Wrap(
                        spacing: 6,
                        runSpacing: 6,
                        children: data.holidays.take(6).map((h) {
                          return Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                            decoration: BoxDecoration(
                              color: h.isToday ? AppColors.errorRed : AppColors.surfaceWhite,
                              borderRadius: BorderRadius.circular(8),
                              border: Border.all(
                                color: h.isToday ? AppColors.errorRed : AppColors.warningAmber.withValues(alpha: 0.5),
                              ),
                            ),
                            child: Text(
                              '${h.holidayDateDisplay} • ${h.localizedTitle(ref.watch(localeProvider))}',
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w700,
                                color: h.isToday ? Colors.white : AppColors.darkText,
                              ),
                            ),
                          );
                        }).toList(),
                      ),
                    ],
                  ),
                ),
              Text(
                s.t('select_vehicle'),
                style: const TextStyle(
                  fontSize: 17,
                  fontWeight: FontWeight.w800,
                  color: AppColors.darkText,
                ),
              ),
              const SizedBox(height: 12),
              if (data.vehicles.isEmpty)
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(20),
                    child: Text(s.t('no_vehicles'), textAlign: TextAlign.center),
                  ),
                )
              else
                GridView.builder(
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                    crossAxisCount: 2,
                    crossAxisSpacing: 12,
                    mainAxisSpacing: 12,
                    childAspectRatio: 0.86,
                  ),
                  itemCount: data.vehicles.length,
                  itemBuilder: (context, index) {
                    final vehicle = data.vehicles[index];
                    final vehicleHoliday = data.blockingHolidayForVehicle(vehicle.id);
                    return _VehicleCard(
                      vehicle: vehicle,
                      showHistoryButton: data.rules.allowDriverViewVehicleHistory,
                      isHolidayBlocked: vehicleHoliday != null,
                      holidayBadgeText: s.t('holiday_tag'),
                      onTap: () async {
                        await Navigator.of(context).push(
                          MaterialPageRoute<void>(
                            builder: (_) => FuelEntryScreen(
                              vehicle: vehicle,
                              drivers: data.drivers,
                              rules: data.rules,
                              todayHoliday: vehicleHoliday,
                            ),
                          ),
                        );
                        ref.invalidate(pendingQueueCountProvider);
                      },
                      onHistoryTap: () {
                        Navigator.of(context).push(
                          MaterialPageRoute<void>(
                            builder: (_) => VehicleHistoryScreen(vehicle: vehicle),
                          ),
                        );
                      },
                    );
                  },
                ),
              const SizedBox(height: 20),
              InkWell(
                borderRadius: BorderRadius.circular(16),
                onTap: () {
                  Navigator.of(context).push(
                    MaterialPageRoute<void>(builder: (_) => const AdminLoginScreen()),
                  );
                },
                child: Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: AppColors.primaryBlue,
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(color: AppColors.schoolYellow, width: 2),
                  ),
                  child: Row(
                    children: [
                      const CircleAvatar(
                        radius: 22,
                        backgroundColor: AppColors.schoolYellow,
                        child: Icon(Icons.admin_panel_settings, color: AppColors.primaryBlue, size: 26),
                      ),
                      const SizedBox(width: 14),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              s.t('admin_mode'),
                              style: const TextStyle(
                                color: AppColors.surfaceWhite,
                                fontSize: 16,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              s.t('admin_card_sub'),
                              style: const TextStyle(color: Colors.white70, fontSize: 12),
                            ),
                          ],
                        ),
                      ),
                      const Icon(Icons.arrow_forward_ios, color: AppColors.schoolYellow, size: 18),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 10),
              Wrap(
                alignment: WrapAlignment.center,
                spacing: 8,
                children: [
                  TextButton(
                    onPressed: () => showLegalDocumentDialog(
                      context,
                      type: LegalDocumentType.privacyPolicy,
                    ),
                    child: Text(s.t('privacy_policy'), style: const TextStyle(fontSize: 12)),
                  ),
                  TextButton(
                    onPressed: () => showLegalDocumentDialog(
                      context,
                      type: LegalDocumentType.termsAndConditions,
                    ),
                    child: Text(s.t('terms_conditions'), style: const TextStyle(fontSize: 12)),
                  ),
                ],
              ),
              const SizedBox(height: 12),
            ],
          ),
        ),
      ),
    );
  }
}

class _VehicleCard extends StatelessWidget {
  final VehicleModel vehicle;
  final bool showHistoryButton;
  final bool isHolidayBlocked;
  final String holidayBadgeText;
  final VoidCallback onTap;
  final VoidCallback onHistoryTap;

  const _VehicleCard({
    required this.vehicle,
    required this.showHistoryButton,
    this.isHolidayBlocked = false,
    this.holidayBadgeText = 'HOLIDAY',
    required this.onTap,
    required this.onHistoryTap,
  });

  @override
  Widget build(BuildContext context) {
    final isBus = vehicle.vehicleCategory.toLowerCase().contains('bus');
    return Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Expanded(
              child: Stack(
                fit: StackFit.expand,
                children: [
                  vehicle.hasPhoto
                      ? Image.network(
                          '${ApiClient.currentBaseUrl}/vehicles/${vehicle.id}/photo',
                          fit: BoxFit.cover,
                          errorBuilder: (_, __, ___) => _PlaceholderVehicleArt(isBus: isBus),
                        )
                      : _PlaceholderVehicleArt(isBus: isBus),
                  if (isHolidayBlocked)
                    Positioned(
                      top: 6,
                      right: 6,
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                        decoration: BoxDecoration(
                          color: AppColors.errorRed,
                          borderRadius: BorderRadius.circular(6),
                        ),
                        child: Text(
                          holidayBadgeText,
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 9,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                      ),
                    ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(10, 8, 10, 10),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          vehicle.vehicleName,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w800,
                            color: AppColors.primaryBlue,
                          ),
                        ),
                      ),
                      if (showHistoryButton)
                        InkWell(
                          onTap: onHistoryTap,
                          child: const Padding(
                            padding: EdgeInsets.all(2),
                            child: Icon(Icons.history, size: 18, color: AppColors.mutedText),
                          ),
                        ),
                    ],
                  ),
                  const SizedBox(height: 2),
                  Text(
                    vehicle.vehicleCategory,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 12, color: AppColors.mutedText, fontWeight: FontWeight.w600),
                  ),
                  if (vehicle.vehicleNumber != null && vehicle.vehicleNumber!.isNotEmpty)
                    Text(
                      vehicle.vehicleNumber!,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 11, color: AppColors.darkText),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _PlaceholderVehicleArt extends StatelessWidget {
  final bool isBus;

  const _PlaceholderVehicleArt({required this.isBus});

  @override
  Widget build(BuildContext context) {
    return Container(
      color: AppColors.primaryBlue.withValues(alpha: 0.07),
      child: Center(
        child: Icon(
          isBus ? Icons.directions_bus_rounded : Icons.airport_shuttle_rounded,
          size: 48,
          color: AppColors.primaryBlue,
        ),
      ),
    );
  }
}
