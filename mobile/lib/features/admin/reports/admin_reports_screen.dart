import 'dart:io';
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
    return (res.data?['data'] as Map<String, dynamic>?) ??
        {'rows': res.data?['data'] ?? []};
  }

  Future<void> _export(String format) async {
    try {
      final dir = await getTemporaryDirectory();
      final ext = format == 'xlsx' ? 'xlsx' : 'csv';
      final filePath = p.join(dir.path, 'anshul-fuel-report.$ext');
      await ApiClient.dio.download(
        '/reports/export',
        filePath,
        queryParameters: {'format': format, 'reportType': 'fuel_records'},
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
          value: _selectedReport,
          decoration: const InputDecoration(labelText: 'Select Report'),
          items: const [
            DropdownMenuItem(value: 'vehicle-expenses', child: Text('Vehicle-wise Fuel Expense & Consumption')),
            DropdownMenuItem(value: 'driver-records', child: Text('Driver-wise Fuel Records')),
            DropdownMenuItem(value: 'fuel-efficiency', child: Text('Fuel Efficiency & Cost per KM')),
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
                onPressed: () => _export('csv_excel'),
                icon: const Icon(Icons.table_view_outlined),
                label: const Text('Export CSV'),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: ElevatedButton.icon(
                onPressed: () => _export('xlsx'),
                icon: const Icon(Icons.download),
                label: const Text('Export XLSX'),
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
                  return Card(
                    margin: const EdgeInsets.only(bottom: 8),
                    child: ListTile(
                      title: Text(r['vehicleName'] as String, style: const TextStyle(fontWeight: FontWeight.w700)),
                      subtitle: Text('${r['transactionCount']} entries • ${r['totalLitres']} L'),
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
