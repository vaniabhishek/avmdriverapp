import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/constants/app_colors.dart';
import '../../../core/localization/app_strings.dart';
import '../../../core/network/api_client.dart';
import '../../../core/utils/ist_formatter.dart';
import '../../../core/widgets/gap_breakdown_dialog.dart';
import '../data/fleet_repository.dart';
import '../domain/fleet_models.dart';

class VehicleHistoryScreen extends ConsumerWidget {
  final VehicleModel vehicle;

  const VehicleHistoryScreen({super.key, required this.vehicle});

  Future<List<Map<String, dynamic>>> _fetchHistory() async {
    final res = await ApiClient.dio.get<Map<String, dynamic>>(
      '/fuel-records/vehicle-history/${vehicle.id}',
    );
    final list = res.data?['data'] as List<dynamic>? ?? [];
    return list.cast<Map<String, dynamic>>();
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = AppStrings(ref.watch(localeProvider));
    return Scaffold(
      appBar: AppBar(
        title: Text('${vehicle.vehicleName} • ${s.t('entry_history')}'),
        actions: const [GlobalLanguageToggle()],
      ),
      body: FutureBuilder<List<Map<String, dynamic>>>(
        future: _fetchHistory(),
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator());
          }
          if (snapshot.hasError) {
            return Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Text(
                  ApiClient.extractErrorMessage(snapshot.error!),
                  textAlign: TextAlign.center,
                ),
              ),
            );
          }
          final items = snapshot.data ?? [];
          if (items.isEmpty) {
            return Center(child: Text(s.t('no_history_yet')));
          }
          final holidayDates = {
            for (final h in (ref.watch(bootstrapProvider).valueOrNull?.holidays ?? const []))
              if (!h.isWorkingDayOverride && (h.vehicleId == null || h.vehicleId == vehicle.id))
                h.holidayDate: h,
          };
          return ListView.separated(
            padding: const EdgeInsets.all(16),
            itemCount: items.length,
            separatorBuilder: (_, __) => const SizedBox(height: 10),
            itemBuilder: (context, index) {
              final item = items[index];
              final amount = double.tryParse(item['fuel_amount_inr'].toString()) ?? 0;
              final km = item['distance_travelled_km'];
              final mileage = item['mileageKmPerLitre'];
              final gap = item['gapDays'] ?? item['fuel_filling_gap_days'];
              final breakdown = item['gapBreakdown'] as Map<String, dynamic>?;
              final isoDate = (item['fuel_date_ist']?.toString() ?? '').split('T').first;
              final isHoliday = holidayDates.containsKey(isoDate);
              return Card(
                color: isHoliday ? AppColors.errorBg : null,
                child: ListTile(
                  onTap: breakdown != null
                      ? () => showGapBreakdownDialog(context, s, breakdown)
                      : null,
                  title: Row(
                    children: [
                      Expanded(
                        child: Text(
                          '${item['fuelDateDisplay']} • ${item['fuelTimeDisplay']}',
                          style: const TextStyle(fontWeight: FontWeight.w700),
                        ),
                      ),
                      if (isHoliday)
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                          decoration: BoxDecoration(
                            color: AppColors.errorRed,
                            borderRadius: BorderRadius.circular(5),
                          ),
                          child: Text(
                            s.t('holiday_tag'),
                            style: const TextStyle(color: Colors.white, fontSize: 9, fontWeight: FontWeight.w800),
                          ),
                        ),
                    ],
                  ),
                  subtitle: Text(
                    '${s.t('current_reading')}: ${item['odometer_km']} km • ${item['fuel_quantity_litres']} L\n'
                    '${s.t('kilometres')}: ${km != null ? '$km km' : 'N/A'} • ${s.t('mileage')}: ${mileage != null ? '$mileage km/L' : 'N/A'}\n'
                    '${s.t('working_day_gap')}: ${gap != null ? '$gap ${s.t('days_unit')}' : 'N/A'}',
                  ),
                  isThreeLine: true,
                  trailing: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(
                        IstFormatter.formatInr(amount),
                        style: const TextStyle(
                          fontWeight: FontWeight.w800,
                          color: AppColors.primaryBlue,
                        ),
                      ),
                      Text(
                        item['record_status'] as String? ?? 'SUBMITTED',
                        style: const TextStyle(fontSize: 11, color: AppColors.mutedText),
                      ),
                    ],
                  ),
                ),
              );
            },
          );
        },
      ),
    );
  }
}
