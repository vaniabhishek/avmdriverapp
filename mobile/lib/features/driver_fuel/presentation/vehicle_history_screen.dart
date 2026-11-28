import 'package:flutter/material.dart';
import '../../../core/constants/app_colors.dart';
import '../../../core/network/api_client.dart';
import '../../../core/utils/ist_formatter.dart';
import '../domain/fleet_models.dart';

class VehicleHistoryScreen extends StatelessWidget {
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
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text('${vehicle.vehicleName} • Fuel History')),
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
            return const Center(child: Text('No fuel transactions recorded for this vehicle yet.'));
          }
          return ListView.separated(
            padding: const EdgeInsets.all(16),
            itemCount: items.length,
            separatorBuilder: (_, __) => const SizedBox(height: 10),
            itemBuilder: (context, index) {
              final item = items[index];
              final amount = double.tryParse(item['fuel_amount_inr'].toString()) ?? 0;
              return Card(
                child: ListTile(
                  title: Text(
                    '${item['fuelDateDisplay']} • ${item['fuelTimeDisplay']}',
                    style: const TextStyle(fontWeight: FontWeight.w700),
                  ),
                  subtitle: Text(
                    'Odometer: ${item['odometer_km']} km • ${item['fuel_quantity_litres']} L • ${item['driver_name']}',
                  ),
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
