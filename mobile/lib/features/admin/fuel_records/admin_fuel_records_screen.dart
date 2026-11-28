import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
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
  String? _selectedVehicleId;
  String? _selectedDriverId;
  String? _selectedStatus;
  DateTime? _fromDate;
  DateTime? _toDate;
  String _sortBy = 'date';
  String _sortOrder = 'desc';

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
        if (_selectedVehicleId != null) 'vehicleId': _selectedVehicleId,
        if (_selectedDriverId != null) 'driverId': _selectedDriverId,
        if (_selectedStatus != null) 'recordStatus': _selectedStatus,
        if (_fromDate != null) 'fromDate': DateFormat('yyyy-MM-dd').format(_fromDate!),
        if (_toDate != null) 'toDate': DateFormat('yyyy-MM-dd').format(_toDate!),
        'sortBy': _sortBy,
        'sortOrder': _sortOrder,
        'limit': 50,
      },
    );
    return (res.data?['data'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>();
  }

  void _reload() => setState(() => _recordsFuture = _fetchRecords());

  Future<void> _openFilterSheet() async {
    final responses = await Future.wait([
      ApiClient.dio.get<Map<String, dynamic>>('/vehicles'),
      ApiClient.dio.get<Map<String, dynamic>>('/drivers'),
    ]);
    final vehicles = (responses[0].data?['data'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>();
    final drivers = (responses[1].data?['data'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>();

    if (!mounted) return;
    String? veh = _selectedVehicleId;
    String? drv = _selectedDriverId;
    String? status = _selectedStatus;
    DateTime? from = _fromDate;
    DateTime? to = _toDate;
    String sort = _sortBy;
    String order = _sortOrder;

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(18))),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => Padding(
          padding: EdgeInsets.fromLTRB(16, 16, 16, MediaQuery.of(ctx).viewInsets.bottom + 16),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text('Filter & Sort Records', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                const SizedBox(height: 12),
                DropdownButtonFormField<String?>(
                  initialValue: veh,
                  decoration: const InputDecoration(labelText: 'Vehicle'),
                  items: [
                    const DropdownMenuItem(value: null, child: Text('All Vehicles')),
                    ...vehicles.map((v) => DropdownMenuItem(value: v['id'] as String, child: Text(v['vehicle_name'] as String))),
                  ],
                  onChanged: (v) => setModalState(() => veh = v),
                ),
                const SizedBox(height: 10),
                DropdownButtonFormField<String?>(
                  initialValue: drv,
                  decoration: const InputDecoration(labelText: 'Driver'),
                  items: [
                    const DropdownMenuItem(value: null, child: Text('All Drivers')),
                    ...drivers.map((d) => DropdownMenuItem(value: d['id'] as String, child: Text(d['full_name'] as String))),
                  ],
                  onChanged: (v) => setModalState(() => drv = v),
                ),
                const SizedBox(height: 10),
                DropdownButtonFormField<String?>(
                  initialValue: status,
                  decoration: const InputDecoration(labelText: 'Record Status'),
                  items: const [
                    DropdownMenuItem(value: null, child: Text('All Statuses')),
                    DropdownMenuItem(value: 'SUBMITTED', child: Text('SUBMITTED')),
                    DropdownMenuItem(value: 'UNDER_REVIEW', child: Text('UNDER_REVIEW')),
                    DropdownMenuItem(value: 'VERIFIED', child: Text('VERIFIED')),
                  ],
                  onChanged: (v) => setModalState(() => status = v),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton(
                        onPressed: () async {
                          final picked = await showDatePicker(
                            context: ctx,
                            initialDate: from ?? DateTime.now(),
                            firstDate: DateTime(2024),
                            lastDate: DateTime(2030),
                          );
                          if (picked != null) setModalState(() => from = picked);
                        },
                        child: Text(from == null ? 'From Date' : IstFormatter.formatDate(from!)),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: OutlinedButton(
                        onPressed: () async {
                          final picked = await showDatePicker(
                            context: ctx,
                            initialDate: to ?? DateTime.now(),
                            firstDate: DateTime(2024),
                            lastDate: DateTime(2030),
                          );
                          if (picked != null) setModalState(() => to = picked);
                        },
                        child: Text(to == null ? 'To Date' : IstFormatter.formatDate(to!)),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        initialValue: sort,
                        decoration: const InputDecoration(labelText: 'Sort By'),
                        items: const [
                          DropdownMenuItem(value: 'date', child: Text('Date')),
                          DropdownMenuItem(value: 'amount', child: Text('Amount')),
                          DropdownMenuItem(value: 'quantity', child: Text('Litres')),
                          DropdownMenuItem(value: 'odometer', child: Text('Odometer')),
                        ],
                        onChanged: (v) {
                          if (v != null) setModalState(() => sort = v);
                        },
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        initialValue: order,
                        decoration: const InputDecoration(labelText: 'Order'),
                        items: const [
                          DropdownMenuItem(value: 'desc', child: Text('Newest / High')),
                          DropdownMenuItem(value: 'asc', child: Text('Oldest / Low')),
                        ],
                        onChanged: (v) {
                          if (v != null) setModalState(() => order = v);
                        },
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton(
                        onPressed: () {
                          _selectedVehicleId = null;
                          _selectedDriverId = null;
                          _selectedStatus = null;
                          _fromDate = null;
                          _toDate = null;
                          _sortBy = 'date';
                          _sortOrder = 'desc';
                          Navigator.pop(ctx);
                          _reload();
                        },
                        child: const Text('Reset'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: ElevatedButton(
                        onPressed: () {
                          _selectedVehicleId = veh;
                          _selectedDriverId = drv;
                          _selectedStatus = status;
                          _fromDate = from;
                          _toDate = to;
                          _sortBy = sort;
                          _sortOrder = order;
                          Navigator.pop(ctx);
                          _reload();
                        },
                        child: const Text('Apply'),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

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
                  const SizedBox(width: 8),
                  ActionChip(
                    avatar: const Icon(Icons.tune, size: 18),
                    label: const Text('Filters & Sort'),
                    onPressed: _openFilterSheet,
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
          final flags = (d['anomalyFlags'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>();
          final audits = (d['auditHistory'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>();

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
              const Text('Receipt Image (Pinch to Zoom)', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800)),
              const SizedBox(height: 8),
              if (_token != null)
                Card(
                  clipBehavior: Clip.antiAlias,
                  child: SizedBox(
                    height: 300,
                    child: InteractiveViewer(
                      minScale: 1,
                      maxScale: 4,
                      child: Image.network(
                        '${ApiClient.currentBaseUrl}/fuel-records/${widget.recordId}/receipt',
                        headers: {'Authorization': 'Bearer $_token'},
                        fit: BoxFit.contain,
                        errorBuilder: (_, __, ___) => const Center(child: Text('Unable to load receipt image.')),
                      ),
                    ),
                  ),
                ),
              if (flags.isNotEmpty) ...[
                const SizedBox(height: 16),
                const Text('Anomaly Flags', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800)),
                const SizedBox(height: 8),
                ...flags.map(
                  (f) => Card(
                    margin: const EdgeInsets.only(bottom: 8),
                    child: ListTile(
                      leading: const Icon(Icons.flag, color: AppColors.warningAmber),
                      title: Text('${f['display_label']} (${f['resolution_status']})'),
                      subtitle: Text(f['description'] as String? ?? ''),
                    ),
                  ),
                ),
              ],
              if (audits.isNotEmpty) ...[
                const SizedBox(height: 16),
                const Text('Record Audit Trail', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800)),
                const SizedBox(height: 8),
                ...audits.map(
                  (a) => Card(
                    margin: const EdgeInsets.only(bottom: 8),
                    child: ListTile(
                      dense: true,
                      leading: const Icon(Icons.history_edu, color: AppColors.primaryBlue),
                      title: Text(a['action'] as String? ?? ''),
                      subtitle: Text('${a['actor_label']} • ${a['created_at']}'),
                    ),
                  ),
                ),
              ],
            ],
          );
        },
      ),
    );
  }
}
