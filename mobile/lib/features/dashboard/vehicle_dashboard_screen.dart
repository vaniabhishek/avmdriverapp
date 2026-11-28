import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/config/app_config.dart';
import '../../core/constants/app_colors.dart';
import '../../core/localization/app_strings.dart';
import '../../core/network/api_client.dart';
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
                    return _VehicleCard(
                      vehicle: vehicle,
                      showHistoryButton: data.rules.allowDriverViewVehicleHistory,
                      onTap: () async {
                        await Navigator.of(context).push(
                          MaterialPageRoute<void>(
                            builder: (_) => FuelEntryScreen(
                              vehicle: vehicle,
                              drivers: data.drivers,
                              rules: data.rules,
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
              const SizedBox(height: 16),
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
  final VoidCallback onTap;
  final VoidCallback onHistoryTap;

  const _VehicleCard({
    required this.vehicle,
    required this.showHistoryButton,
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
              child: vehicle.hasPhoto
                  ? Image.network(
                      '${ApiClient.currentBaseUrl}/vehicles/${vehicle.id}/photo',
                      fit: BoxFit.cover,
                      errorBuilder: (_, __, ___) => _PlaceholderVehicleArt(isBus: isBus),
                    )
                  : _PlaceholderVehicleArt(isBus: isBus),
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
