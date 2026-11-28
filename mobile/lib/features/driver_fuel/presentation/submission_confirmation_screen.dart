import 'package:flutter/material.dart';
import '../../../core/constants/app_colors.dart';
import '../../../core/storage/local_db.dart';
import '../../../core/utils/ist_formatter.dart';
import '../../../core/widgets/school_branding.dart';
import '../domain/fleet_models.dart';
import 'fuel_entry_screen.dart';

class SubmissionConfirmationScreen extends StatelessWidget {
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
  Widget build(BuildContext context) {
    final isSynced = record.syncStatus == 'SYNCED_SUCCESSFULLY';
    return Scaffold(
      appBar: AppBar(
        automaticallyImplyLeading: false,
        title: const Text('Submission Status'),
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
                isSynced ? 'Fuel Entry Submitted' : 'Saved Locally (Pending Sync)',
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
                        label: 'Transaction ID',
                        value: record.serverTransactionCode ?? 'LOCAL-${record.clientTransactionId.substring(0, 8)}',
                      ),
                      _RowItem(label: 'Vehicle', value: record.vehicleName),
                      _RowItem(label: 'Driver', value: record.driverName),
                      _RowItem(label: 'Fuel Date', value: '${record.fuelDateDisplay} • ${record.fuelTimeDisplay}'),
                      _RowItem(label: 'Odometer', value: '${record.odometerKm} km'),
                      _RowItem(label: 'Fuel Quantity', value: '${record.fuelQuantityLitres.toStringAsFixed(2)} L'),
                      _RowItem(label: 'Fuel Amount', value: IstFormatter.formatInr(record.fuelAmountInr)),
                    ],
                  ),
                ),
              ),
              const Spacer(),
              ElevatedButton(
                onPressed: () => Navigator.of(context).popUntil((route) => route.isFirst),
                child: const Text('Return to Dashboard'),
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
                child: const Text('Add Another Entry'),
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
          Text(label, style: const TextStyle(color: AppColors.mutedText, fontWeight: FontWeight.w500)),
          Text(value, style: const TextStyle(fontWeight: FontWeight.w700, color: AppColors.darkText)),
        ],
      ),
    );
  }
}
