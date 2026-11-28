import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import '../../../core/constants/app_colors.dart';
import '../../../core/network/api_client.dart';
import '../../../core/utils/ist_formatter.dart';

class AdminReportsScreen extends StatefulWidget {
  const AdminReportsScreen({super.key});

  @override
  State<AdminReportsScreen> createState() => _AdminReportsScreenState();
}

class _AdminReportsScreenState extends State<AdminReportsScreen> {
  String _selectedReport = 'vehicle-expenses';
  late Future<Map<String, dynamic>> _reportFuture;

  @override
  void initState() {
    super.initState();
    _reportFuture = _loadReport();
  }

  Future<Map<String, dynamic>> _loadReport() async {
    final res = await ApiClient.dio.get<Map<String, dynamic>>('/reports/$_selectedReport');
    final raw = res.data?['data'];
    if (raw is List) {
      return {'rows': raw};
    }
    return (raw as Map<String, dynamic>?) ?? {'rows': []};
  }

  Future<void> _export(String format) async {
    try {
      final dir = await getTemporaryDirectory();
      final ext = format == 'xlsx' ? 'xlsx' : 'csv';
      final filePath = p.join(dir.path, 'anshul-fuel-report.$ext');
      final reportType = _selectedReport == 'vehicle-expenses' ? 'vehicle_expenses' : 'fuel_records';
      await ApiClient.dio.download(
        '/reports/export',
        filePath,
        queryParameters: {'format': format, 'reportType': reportType},
        options: Options(responseType: ResponseType.bytes),
      );
      await Share.shareXFiles([XFile(filePath)], text: 'Anshul - Drive App Fuel Report');
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Export failed: ${ApiClient.extractErrorMessage(e)}')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        DropdownButtonFormField<String>(
          initialValue: _selectedReport,
          decoration: const InputDecoration(labelText: 'Select Report (1–7)'),
          items: const [
            DropdownMenuItem(value: 'vehicle-expenses', child: Text('1. Vehicle-wise Fuel Expense')),
            DropdownMenuItem(value: 'monthly-expenses', child: Text('2. Monthly Fuel Expense')),
            DropdownMenuItem(value: 'vehicle-consumption', child: Text('3. Vehicle-wise Consumption & Distance')),
            DropdownMenuItem(value: 'driver-records', child: Text('4. Driver-wise Fuel Records')),
            DropdownMenuItem(value: 'fuel-efficiency', child: Text('5 & 6. Fuel Efficiency & Cost per KM')),
            DropdownMenuItem(value: 'anomalies', child: Text('7. Anomaly Report')),
          ],
          onChanged: (val) {
            if (val == null) return;
            setState(() {
              _selectedReport = val;
              _reportFuture = _loadReport();
            });
          },
        ),
        const SizedBox(height: 12),
        Row(
          children: [
            Expanded(
              child: OutlinedButton.icon(
                onPressed: () => _export('csv'),
                icon: const Icon(Icons.description_outlined, size: 18),
                label: const Text('CSV'),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: OutlinedButton.icon(
                onPressed: () => _export('csv_excel'),
                icon: const Icon(Icons.table_view_outlined, size: 18),
                label: const Text('Excel CSV'),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: ElevatedButton.icon(
                onPressed: () => _export('xlsx'),
                icon: const Icon(Icons.download, size: 18),
                label: const Text('XLSX'),
              ),
            ),
          ],
        ),
        const SizedBox(height: 16),
        FutureBuilder<Map<String, dynamic>>(
          future: _reportFuture,
          builder: (context, snapshot) {
            if (snapshot.connectionState == ConnectionState.waiting) {
              return const Center(child: CircularProgressIndicator());
            }
            if (snapshot.hasError) {
              return Text(ApiClient.extractErrorMessage(snapshot.error!));
            }
            final payload = snapshot.data ?? {};
            final disclaimer = payload['efficiencyDisclaimer'] as String?;
            final rows = (payload['rows'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>();

            if (rows.isEmpty) {
              return const Card(
                child: Padding(
                  padding: EdgeInsets.all(16),
                  child: Text('No records found for this report period.'),
                ),
              );
            }

            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (disclaimer != null)
                  Container(
                    margin: const EdgeInsets.only(bottom: 12),
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: AppColors.warningBg,
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Text(disclaimer, style: const TextStyle(fontSize: 12)),
                  ),
                ...rows.map((r) {
                  if (_selectedReport == 'monthly-expenses') {
                    return Card(
                      margin: const EdgeInsets.only(bottom: 8),
                      child: ListTile(
                        title: Text(r['month'] as String, style: const TextStyle(fontWeight: FontWeight.w700)),
                        subtitle: Text('${r['transactionCount']} entries • ${r['totalLitres']} L'),
                        trailing: Text(
                          IstFormatter.formatInr((r['totalAmountInr'] as num?) ?? 0),
                          style: const TextStyle(fontWeight: FontWeight.w800, color: AppColors.primaryBlue),
                        ),
                      ),
                    );
                  }
                  if (_selectedReport == 'fuel-efficiency') {
                    final sufficient = r['dataSufficiencyStatus'] == 'SUFFICIENT';
                    return Card(
                      margin: const EdgeInsets.only(bottom: 8),
                      child: ListTile(
                        title: Text(r['vehicleName'] as String, style: const TextStyle(fontWeight: FontWeight.w700)),
                        subtitle: Text(
                          sufficient
                              ? '${r['distanceTravelledKm']} km • ${r['fuelConsumedLitres']} L • Cost/km: ₹${r['costPerKmInr']}'
                              : 'Insufficient sequential odometer data (${r['entryCount']} entry)',
                        ),
                        trailing: Text(
                          sufficient ? '${r['fuelEfficiencyKmPerLitre']} km/L' : '--',
                          style: const TextStyle(fontWeight: FontWeight.w800, color: AppColors.primaryBlue),
                        ),
                      ),
                    );
                  }
                  if (_selectedReport == 'driver-records') {
                    return Card(
                      margin: const EdgeInsets.only(bottom: 8),
                      child: ListTile(
                        title: Text(r['driverName'] as String, style: const TextStyle(fontWeight: FontWeight.w700)),
                        subtitle: Text('Vehicle: ${r['assignedVehicleName'] ?? '-'} • ${r['totalEntries']} entries • ${r['totalLitres']} L'),
                        trailing: Text(
                          IstFormatter.formatInr((r['totalAmountInr'] as num?) ?? 0),
                          style: const TextStyle(fontWeight: FontWeight.w800, color: AppColors.primaryBlue),
                        ),
                      ),
                    );
                  }
                  if (_selectedReport == 'anomalies') {
                    return Card(
                      margin: const EdgeInsets.only(bottom: 8),
                      child: ListTile(
                        leading: const Icon(Icons.flag, color: AppColors.warningAmber),
                        title: Text('${r['vehicle_name']} • ${r['display_label']}'),
                        subtitle: Text('${r['transaction_code']} • ${r['description']}'),
                        trailing: Chip(label: Text(r['resolution_status'] as String? ?? 'OPEN')),
                      ),
                    );
                  }
                  return Card(
                    margin: const EdgeInsets.only(bottom: 8),
                    child: ListTile(
                      title: Text(r['vehicleName'] as String, style: const TextStyle(fontWeight: FontWeight.w700)),
                      subtitle: Text(
                        '${r['transactionCount']} entries • ${r['totalLitres']} L${r['distanceTravelledKm'] != null ? ' • ${r['distanceTravelledKm']} km' : ''}',
                      ),
                      trailing: Text(
                        IstFormatter.formatInr((r['totalAmountInr'] as num?) ?? 0),
                        style: const TextStyle(fontWeight: FontWeight.w800, color: AppColors.primaryBlue),
                      ),
                    ),
                  );
                }),
              ],
            );
          },
        ),
      ],
    );
  }
}
