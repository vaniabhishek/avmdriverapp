import 'package:flutter/material.dart';
import '../../../core/config/app_config.dart';
import '../../../core/constants/app_colors.dart';
import '../../../core/network/api_client.dart';
import '../../../core/storage/secure_storage.dart';
import '../../../core/utils/ist_formatter.dart';

class AdminFuelRecordsScreen extends StatefulWidget {
  const AdminFuelRecordsScreen({super.key});

  @override
  State<AdminFuelRecordsScreen> createState() => _AdminFuelRecordsScreenState();
}

class _AdminFuelRecordsScreenState extends State<AdminFuelRecordsScreen> {
  final _searchCtrl = TextEditingController();
  bool _flaggedOnly = false;
  late Future<List<Map<String, dynamic>>> _recordsFuture;

  @override
  void initState() {
    super.initState();
    _recordsFuture = _fetchRecords();
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<List<Map<String, dynamic>>> _fetchRecords() async {
    final res = await ApiClient.dio.get<Map<String, dynamic>>(
      '/fuel-records',
      queryParameters: {
        if (_searchCtrl.text.trim().isNotEmpty) 'search': _searchCtrl.text.trim(),
        if (_flaggedOnly) 'isFlagged': 'true',
        'limit': 50,
      },
    );
    return (res.data?['data'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>();
  }

  void _reload() => setState(() => _recordsFuture = _fetchRecords());

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
          child: Column(
            children: [
              TextField(
                controller: _searchCtrl,
                decoration: InputDecoration(
                  hintText: 'Search vehicle, driver, or transaction ID...',
                  prefixIcon: const Icon(Icons.search),
                  suffixIcon: IconButton(
                    icon: const Icon(Icons.arrow_forward),
                    onPressed: _reload,
                  ),
                ),
                onSubmitted: (_) => _reload(),
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  FilterChip(
                    label: const Text('Flagged Only'),
                    selected: _flaggedOnly,
                    selectedColor: AppColors.schoolYellow.withValues(alpha: 0.4),
                    onSelected: (val) {
                      _flaggedOnly = val;
                      _reload();
                    },
                  ),
                  const Spacer(),
                  IconButton(onPressed: _reload, icon: const Icon(Icons.refresh)),
                ],
              ),
            ],
          ),
        ),
        Expanded(
          child: FutureBuilder<List<Map<String, dynamic>>>(
            future: _recordsFuture,
            builder: (context, snapshot) {
              if (snapshot.connectionState == ConnectionState.waiting) {
                return const Center(child: CircularProgressIndicator());
              }
              if (snapshot.hasError) {
                return Center(child: Text(ApiClient.extractErrorMessage(snapshot.error!)));
              }
              final rows = snapshot.data ?? [];
              if (rows.isEmpty) {
                return const Center(child: Text('No fuel records match your filters.'));
              }
              return ListView.separated(
                padding: const EdgeInsets.all(16),
                itemCount: rows.length,
                separatorBuilder: (_, __) => const SizedBox(height: 10),
                itemBuilder: (context, index) {
                  final row = rows[index];
                  final amount = double.tryParse(row['fuel_amount_inr'].toString()) ?? 0;
                  final flagged = row['is_flagged'] == true;
                  return Card(
                    child: ListTile(
                      onTap: () {
                        Navigator.of(context).push(
                          MaterialPageRoute<void>(
                            builder: (_) => AdminFuelRecordDetailScreen(recordId: row['id'] as String),
                          ),
                        );
                      },
                      title: Row(
                        children: [
                          Expanded(
                            child: Text(
                              '${row['vehicle_name']} • ${row['driver_name']}',
                              style: const TextStyle(fontWeight: FontWeight.w700),
                            ),
                          ),
                          if (flagged)
                            const Icon(Icons.flag, size: 18, color: AppColors.warningAmber),
                        ],
                      ),
                      subtitle: Text(
                        '${row['transaction_code']} • ${row['fuelDateDisplay']} ${row['fuelTimeDisplay']}\nOdo: ${row['odometer_km']} km • ${row['fuel_quantity_litres']} L',
                      ),
                      isThreeLine: true,
                      trailing: Text(
                        IstFormatter.formatInr(amount),
                        style: const TextStyle(
                          fontWeight: FontWeight.w800,
                          color: AppColors.primaryBlue,
                        ),
                      ),
                    ),
                  );
                },
              );
            },
          ),
        ),
      ],
    );
  }
}

class AdminFuelRecordDetailScreen extends StatefulWidget {
  final String recordId;

  const AdminFuelRecordDetailScreen({super.key, required this.recordId});

  @override
  State<AdminFuelRecordDetailScreen> createState() => _AdminFuelRecordDetailScreenState();
}

class _AdminFuelRecordDetailScreenState extends State<AdminFuelRecordDetailScreen> {
  String? _token;

  @override
  void initState() {
    super.initState();
    SecureSessionStorage.getAdminToken().then((t) {
      if (mounted) setState(() => _token = t);
    });
  }

  Future<Map<String, dynamic>> _loadDetail() async {
    final res = await ApiClient.dio.get<Map<String, dynamic>>('/fuel-records/${widget.recordId}');
    return (res.data?['data'] as Map<String, dynamic>?) ?? {};
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Fuel Record Details')),
      body: FutureBuilder<Map<String, dynamic>>(
        future: _loadDetail(),
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator());
          }
          if (snapshot.hasError) {
            return Center(child: Text(ApiClient.extractErrorMessage(snapshot.error!)));
          }
          final d = snapshot.data ?? {};
          final amount = double.tryParse(d['fuel_amount_inr'].toString()) ?? 0;

          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '${d['transaction_code']}',
                        style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: AppColors.primaryBlue),
                      ),
                      const Divider(),
                      Text('Vehicle: ${d['vehicle_name']} (${d['vehicle_category']})'),
                      Text('Driver: ${d['driver_name']}'),
                      Text('Date & Time (IST): ${d['fuelDateDisplay']} • ${d['fuelTimeDisplay']}'),
                      Text('Odometer: ${d['odometer_km']} km (Prev: ${d['previous_odometer_km'] ?? '-'})'),
                      if (d['distance_travelled_km'] != null)
                        Text('Distance Travelled: ${d['distance_travelled_km']} km'),
                      Text('Fuel Quantity: ${d['fuel_quantity_litres']} L'),
                      Text('Fuel Amount: ${IstFormatter.formatInr(amount)}'),
                      Text('Source: ${d['submission_source']} • Status: ${d['record_status']}'),
                      if (d['remarks'] != null) Text('Remarks: ${d['remarks']}'),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 14),
              const Text('Receipt Image', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
              const SizedBox(height: 8),
              if (_token != null)
                Card(
                  clipBehavior: Clip.antiAlias,
                  child: Image.network(
                    '${AppConfig.apiBaseUrl}/fuel-records/${widget.recordId}/receipt',
                    headers: {'Authorization': 'Bearer $_token'},
                    height: 280,
                    fit: BoxFit.contain,
                    errorBuilder: (_, __, ___) => const Padding(
                      padding: EdgeInsets.all(24),
                      child: Center(child: Text('Unable to load receipt image.')),
                    ),
                  ),
                ),
            ],
          );
        },
      ),
    );
  }
}
