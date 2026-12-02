import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/constants/app_colors.dart';
import '../../../core/localization/app_strings.dart';
import '../../../core/storage/local_db.dart';
import '../../../core/utils/ist_formatter.dart';
import '../../../core/widgets/school_branding.dart';
import '../domain/fleet_models.dart';
import 'fuel_entry_screen.dart';

class SubmissionConfirmationScreen extends ConsumerWidget {
  final LocalFuelQueueRecord record;
  final VehicleModel vehicle;
  final List<DriverModel> drivers;
  final DriverRules rules;

  const SubmissionConfirmationScreen({
    super.key,
    required this.record,
    required this.vehicle,
    required this.drivers,
    required this.rules,
  });

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = AppStrings(ref.watch(localeProvider));
    final isSynced = record.syncStatus == 'SYNCED_SUCCESSFULLY';
    return Scaffold(
      appBar: AppBar(
        automaticallyImplyLeading: false,
        title: Text(s.t('entry_successful')),
        actions: const [GlobalLanguageToggle()],
      ),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Center(child: SchoolLogoWidget(size: 72)),
              const SizedBox(height: 16),
              Center(
                child: Icon(
                  isSynced ? Icons.check_circle : Icons.cloud_queue,
                  size: 54,
                  color: isSynced ? AppColors.successGreen : AppColors.warningAmber,
                ),
              ),
              const SizedBox(height: 10),
              Text(
                isSynced ? s.t('entry_successful') : s.t('saved_locally_pending'),
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 8),
              Center(child: SyncStatusBadge.fromStatus(record.syncStatus)),
              const SizedBox(height: 18),
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    children: [
                      _RowItem(
                        label: s.t('transaction_id'),
                        value: record.serverTransactionCode ?? 'LOCAL-${record.clientTransactionId.substring(0, 8)}',
                      ),
                      _RowItem(label: s.t('vehicle'), value: record.vehicleName),
                      _RowItem(label: s.t('assigned_driver'), value: record.driverName),
                      _RowItem(label: s.t('date'), value: '${record.fuelDateDisplay} • ${record.fuelTimeDisplay}'),
                      _RowItem(
                        label: s.t('current_reading'),
                        value: record.odometerKm != null ? '${record.odometerKm} km' : s.t('not_entered'),
                      ),
                      _RowItem(label: s.t('fuel_quantity'), value: '${record.fuelQuantityLitres.toStringAsFixed(2)} L'),
                      _RowItem(label: s.t('fuel_amount'), value: IstFormatter.formatInr(record.fuelAmountInr)),
                    ],
                  ),
                ),
              ),
              const Spacer(),
              ElevatedButton(
                onPressed: () => Navigator.of(context).popUntil((route) => route.isFirst),
                child: Text(s.t('return_dashboard')),
              ),
              const SizedBox(height: 10),
              OutlinedButton(
                style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(48)),
                onPressed: () {
                  Navigator.of(context).pushReplacement(
                    MaterialPageRoute<void>(
                      builder: (_) => FuelEntryScreen(
                        vehicle: vehicle,
                        drivers: drivers,
                        rules: rules,
                      ),
                    ),
                  );
                },
                child: Text(s.t('add_another_entry')),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _RowItem extends StatelessWidget {
  final String label;
  final String value;

  const _RowItem({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Flexible(
            child: Text(
              label,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(color: AppColors.mutedText, fontWeight: FontWeight.w500),
            ),
          ),
          const SizedBox(width: 8),
          Text(value, style: const TextStyle(fontWeight: FontWeight.w700, color: AppColors.darkText)),
        ],
      ),
    );
  }
}
