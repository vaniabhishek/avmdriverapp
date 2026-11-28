import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../../core/constants/app_colors.dart';
import '../../../core/localization/app_strings.dart';
import '../../../core/network/api_client.dart';
import '../../../core/storage/secure_storage.dart';
import '../../../core/utils/ist_formatter.dart';

class AdminFuelRecordsScreen extends ConsumerStatefulWidget {
  const AdminFuelRecordsScreen({super.key});

  @override
  ConsumerState<AdminFuelRecordsScreen> createState() => _AdminFuelRecordsScreenState();
}

class _AdminFuelRecordsScreenState extends ConsumerState<AdminFuelRecordsScreen> {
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

  Future<void> _showAddHistoricalDialog(AppStrings s) async {
    final vehiclesRes = await ApiClient.dio.get<Map<String, dynamic>>('/vehicles');
    final vehicles = (vehiclesRes.data?['data'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>();
    if (!mounted || vehicles.isEmpty) return;

    String selectedVehicleId = vehicles.first['id'] as String;
    DateTime selectedDate = IstFormatter.nowIst();
    final odoCtrl = TextEditingController();
    final qtyCtrl = TextEditingController();
    final amtCtrl = TextEditingController();
    final remCtrl = TextEditingController();

    final created = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: Text(s.t('add_historical_entry')),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                DropdownButtonFormField<String>(
                  initialValue: selectedVehicleId,
                  decoration: InputDecoration(labelText: s.t('vehicle')),
                  items: vehicles
                      .map((v) => DropdownMenuItem(value: v['id'] as String, child: Text(v['vehicle_name'] as String)))
                      .toList(),
                  onChanged: (v) {
                    if (v != null) setDialogState(() => selectedVehicleId = v);
                  },
                ),
                const SizedBox(height: 8),
                OutlinedButton(
                  onPressed: () async {
                    final picked = await showDatePicker(
                      context: ctx,
                      initialDate: selectedDate,
                      firstDate: DateTime(2024),
                      lastDate: DateTime.now(),
                    );
                    if (picked != null) setDialogState(() => selectedDate = picked);
                  },
                  child: Text('${s.t('date')}: ${IstFormatter.formatDate(selectedDate)}'),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: odoCtrl,
                  keyboardType: TextInputType.number,
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                  decoration: InputDecoration(labelText: '${s.t('current_reading')} (km) *'),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: qtyCtrl,
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  decoration: InputDecoration(labelText: '${s.t('fuel_quantity')} *'),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: amtCtrl,
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  decoration: InputDecoration(labelText: '${s.t('fuel_amount')} *'),
                ),
                const SizedBox(height: 8),
                TextField(controller: remCtrl, decoration: InputDecoration(labelText: s.t('remarks_optional'))),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
            ElevatedButton(
              onPressed: () async {
                final odo = int.tryParse(odoCtrl.text.trim());
                final qty = double.tryParse(qtyCtrl.text.trim());
                final amt = double.tryParse(amtCtrl.text.trim());
                if (odo == null || qty == null || qty <= 0 || amt == null || amt <= 0) return;

                await ApiClient.dio.post<void>('/fuel-records/admin', data: {
                  'vehicleId': selectedVehicleId,
                  'fuelDateIso': DateFormat('yyyy-MM-dd').format(selectedDate),
                  'odometerKm': odo,
                  'fuelQuantityLitres': qty,
                  'fuelAmountInr': amt,
                  if (remCtrl.text.trim().isNotEmpty) 'remarks': remCtrl.text.trim(),
                });
                if (ctx.mounted) Navigator.pop(ctx, true);
              },
              child: const Text('Save'),
            ),
          ],
        ),
      ),
    );
    if (created == true && mounted) _reload();
  }

  Future<void> _openFilterSheet(AppStrings s) async {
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
                Text(s.t('filters_sort'), style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                const SizedBox(height: 12),
                DropdownButtonFormField<String?>(
                  initialValue: veh,
                  decoration: InputDecoration(labelText: s.t('vehicle')),
                  items: [
                    const DropdownMenuItem(value: null, child: Text('All Vehicles')),
                    ...vehicles.map((v) => DropdownMenuItem(value: v['id'] as String, child: Text(v['vehicle_name'] as String))),
                  ],
                  onChanged: (v) => setModalState(() => veh = v),
                ),
                const SizedBox(height: 10),
                DropdownButtonFormField<String?>(
                  initialValue: drv,
                  decoration: InputDecoration(labelText: s.t('assigned_driver')),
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
                    DropdownMenuItem(value: 'CANCELLED', child: Text('CANCELLED')),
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
                            lastDate: DateTime.now(),
                          );
                          if (picked != null) setModalState(() => from = picked);
                        },
                        child: Text(from == null ? s.t('from_date') : IstFormatter.formatDate(from!)),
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
                            lastDate: DateTime.now(),
                          );
                          if (picked != null) setModalState(() => to = picked);
                        },
                        child: Text(to == null ? s.t('to_date') : IstFormatter.formatDate(to!)),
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
                        child: Text(s.t('reset_filters')),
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
    final s = AppStrings(ref.watch(localeProvider));
    return Scaffold(
      floatingActionButton: FloatingActionButton(
        heroTag: 'addHistoricalFuel',
        backgroundColor: AppColors.primaryBlue,
        onPressed: () => _showAddHistoricalDialog(s),
        child: const Icon(Icons.add, color: Colors.white),
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
            child: Column(
              children: [
                TextField(
                  controller: _searchCtrl,
                  decoration: InputDecoration(
                    hintText: s.t('search_records_hint'),
                    prefixIcon: const Icon(Icons.search),
                    suffixIcon: IconButton(
                      icon: const Icon(Icons.arrow_forward),
                      onPressed: _reload,
                    ),
                  ),
                  onSubmitted: (_) => _reload(),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    FilterChip(
                      label: Text(s.t('flagged_only')),
                      selected: _flaggedOnly,
                      selectedColor: AppColors.schoolYellow.withValues(alpha: 0.4),
                      onSelected: (val) {
                        _flaggedOnly = val;
                        _reload();
                      },
                    ),
                    ActionChip(
                      avatar: const Icon(Icons.tune, size: 18),
                      label: Text(s.t('filters_sort')),
                      onPressed: () => _openFilterSheet(s),
                    ),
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
                    final cancelled = row['record_status'] == 'CANCELLED';
                    return Card(
                      color: cancelled ? AppColors.backgroundGrey : AppColors.surfaceWhite,
                      child: ListTile(
                        onTap: () async {
                          await Navigator.of(context).push(
                            MaterialPageRoute<void>(
                              builder: (_) => AdminFuelRecordDetailScreen(recordId: row['id'] as String),
                            ),
                          );
                          if (mounted) _reload();
                        },
                        title: Row(
                          children: [
                            Expanded(
                              child: Text(
                                '${row['vehicle_name']} • ${row['driver_name']}',
                                style: TextStyle(
                                  fontWeight: FontWeight.w700,
                                  decoration: cancelled ? TextDecoration.lineThrough : null,
                                ),
                              ),
                            ),
                            if (flagged)
                              const Icon(Icons.flag, size: 18, color: AppColors.warningAmber),
                          ],
                        ),
                        subtitle: Text(
                          '${row['transaction_code']} • ${row['fuelDateDisplay']} ${row['fuelTimeDisplay']}\n'
                          'Odo: ${row['odometer_km']} km • ${row['fuel_quantity_litres']} L'
                          '${row['mileageKmPerLitre'] != null ? ' • ${row['mileageKmPerLitre']} km/L' : ''}',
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
      ),
    );
  }
}

class AdminFuelRecordDetailScreen extends ConsumerStatefulWidget {
  final String recordId;

  const AdminFuelRecordDetailScreen({super.key, required this.recordId});

  @override
  ConsumerState<AdminFuelRecordDetailScreen> createState() => _AdminFuelRecordDetailScreenState();
}

class _AdminFuelRecordDetailScreenState extends ConsumerState<AdminFuelRecordDetailScreen> {
  String? _token;
  late Future<Map<String, dynamic>> _detailFuture;

  @override
  void initState() {
    super.initState();
    SecureSessionStorage.getAdminToken().then((t) {
      if (mounted) setState(() => _token = t);
    });
    _detailFuture = _loadDetail();
  }

  Future<Map<String, dynamic>> _loadDetail() async {
    final res = await ApiClient.dio.get<Map<String, dynamic>>('/fuel-records/${widget.recordId}');
    return (res.data?['data'] as Map<String, dynamic>?) ?? {};
  }

  Future<void> _editRecord(Map<String, dynamic> d, AppStrings s) async {
    final odoCtrl = TextEditingController(text: '${d['odometer_km']}');
    final qtyCtrl = TextEditingController(text: '${d['fuel_quantity_litres']}');
    final amtCtrl = TextEditingController(text: '${d['fuel_amount_inr']}');
    final remCtrl = TextEditingController(text: d['remarks'] as String? ?? '');
    String status = d['record_status'] as String? ?? 'SUBMITTED';

    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: Text(s.t('edit_entry')),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: odoCtrl,
                  keyboardType: TextInputType.number,
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                  decoration: InputDecoration(labelText: '${s.t('current_reading')} (km)'),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: qtyCtrl,
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  decoration: InputDecoration(labelText: s.t('fuel_quantity')),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: amtCtrl,
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  decoration: InputDecoration(labelText: s.t('fuel_amount')),
                ),
                const SizedBox(height: 8),
                DropdownButtonFormField<String>(
                  initialValue: status,
                  decoration: const InputDecoration(labelText: 'Status'),
                  items: const [
                    DropdownMenuItem(value: 'SUBMITTED', child: Text('SUBMITTED')),
                    DropdownMenuItem(value: 'UNDER_REVIEW', child: Text('UNDER_REVIEW')),
                    DropdownMenuItem(value: 'VERIFIED', child: Text('VERIFIED')),
                    DropdownMenuItem(value: 'CANCELLED', child: Text('CANCELLED')),
                  ],
                  onChanged: (v) {
                    if (v != null) setDialogState(() => status = v);
                  },
                ),
                const SizedBox(height: 8),
                TextField(controller: remCtrl, decoration: InputDecoration(labelText: s.t('remarks_optional'))),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
            ElevatedButton(
              onPressed: () async {
                await ApiClient.dio.patch<void>('/fuel-records/${widget.recordId}', data: {
                  'odometerKm': int.parse(odoCtrl.text.trim()),
                  'fuelQuantityLitres': double.parse(qtyCtrl.text.trim()),
                  'fuelAmountInr': double.parse(amtCtrl.text.trim()),
                  'recordStatus': status,
                  'remarks': remCtrl.text.trim().isEmpty ? null : remCtrl.text.trim(),
                });
                if (ctx.mounted) Navigator.pop(ctx, true);
              },
              child: const Text('Save & Recalculate'),
            ),
          ],
        ),
      ),
    );
    if (saved == true && mounted) {
      setState(() => _detailFuture = _loadDetail());
    }
  }

  Future<void> _cancelRecord(AppStrings s) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(s.t('delete_entry')),
        content: const Text('Mark this entry as CANCELLED and recalculate subsequent mileage/KM for this vehicle?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('No')),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: AppColors.errorRed),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Confirm Cancel'),
          ),
        ],
      ),
    );
    if (confirm != true) return;
    await ApiClient.dio.delete<void>('/fuel-records/${widget.recordId}');
    if (mounted) setState(() => _detailFuture = _loadDetail());
  }

  @override
  Widget build(BuildContext context) {
    final s = AppStrings(ref.watch(localeProvider));
    return Scaffold(
      appBar: AppBar(
        title: Text(s.t('fuel_records')),
        actions: const [GlobalLanguageToggle()],
      ),
      body: FutureBuilder<Map<String, dynamic>>(
        future: _detailFuture,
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
                      Text('${s.t('vehicle')}: ${d['vehicle_name']} (${d['vehicle_category']})'),
                      Text('${s.t('assigned_driver')}: ${d['driver_name']}'),
                      Text('${s.t('date')} & ${s.t('time')}: ${d['fuelDateDisplay']} • ${d['fuelTimeDisplay']}'),
                      Text('${s.t('current_reading')}: ${d['odometer_km']} km (${s.t('previous_reading')}: ${d['previous_odometer_km'] ?? 'N/A'})'),
                      Text('${s.t('kilometres')}: ${d['distance_travelled_km'] != null ? '${d['distance_travelled_km']} km' : 'N/A'}'),
                      Text('${s.t('mileage')}: ${d['mileageKmPerLitre'] != null ? '${d['mileageKmPerLitre']} km/L' : 'N/A'}'),
                      Text('${s.t('fuel_quantity')}: ${d['fuel_quantity_litres']} L'),
                      Text('${s.t('fuel_amount')}: ${IstFormatter.formatInr(amount)}'),
                      Text('Source: ${d['submission_source']} • Status: ${d['record_status']}'),
                      if (d['remarks'] != null) Text('Remarks: ${d['remarks']}'),
                      const SizedBox(height: 12),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          OutlinedButton.icon(
                            onPressed: () => _editRecord(d, s),
                            icon: const Icon(Icons.edit, size: 18),
                            label: Text(s.t('edit_entry')),
                          ),
                          if (d['record_status'] != 'CANCELLED')
                            OutlinedButton.icon(
                              style: OutlinedButton.styleFrom(foregroundColor: AppColors.errorRed),
                              onPressed: () => _cancelRecord(s),
                              icon: const Icon(Icons.cancel_outlined, size: 18),
                              label: Text(s.t('delete_entry')),
                            ),
                        ],
                      ),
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
                        errorBuilder: (_, __, ___) => const Center(child: Text('No receipt image attached.')),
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
