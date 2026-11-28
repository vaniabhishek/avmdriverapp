import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import '../../../core/constants/app_colors.dart';
import '../../../core/localization/app_strings.dart';
import '../../../core/network/api_client.dart';
import '../../../core/utils/ist_formatter.dart';
import '../../driver_fuel/domain/fleet_models.dart';
import '../../driver_fuel/presentation/vehicle_history_screen.dart';

class AdminFleetScreen extends ConsumerStatefulWidget {
  const AdminFleetScreen({super.key});

  @override
  ConsumerState<AdminFleetScreen> createState() => _AdminFleetScreenState();
}

class _AdminFleetScreenState extends ConsumerState<AdminFleetScreen> with SingleTickerProviderStateMixin {
  late final TabController _tabs;
  late Future<List<Map<String, dynamic>>> _vehiclesFuture;
  late Future<List<Map<String, dynamic>>> _driversFuture;

  @override
  void initState() {
    super.initState();
    _tabs = TabController(length: 2, vsync: this);
    _reload();
  }

  void _reload() {
    _vehiclesFuture = _fetch('/vehicles');
    _driversFuture = _fetch('/drivers');
  }

  Future<List<Map<String, dynamic>>> _fetch(String path) async {
    final res = await ApiClient.dio.get<Map<String, dynamic>>(path);
    return (res.data?['data'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>();
  }

  Future<void> _showVehicleDialog({Map<String, dynamic>? existing}) async {
    final nameCtrl = TextEditingController(text: existing?['vehicle_name'] as String? ?? '');
    final numCtrl = TextEditingController(text: existing?['vehicle_number'] as String? ?? '');
    final catCtrl = TextEditingController(text: existing?['vehicle_category'] as String? ?? 'School Bus');
    final capCtrl = TextEditingController(
      text: existing?['tank_capacity_litres'] != null ? '${existing!['tank_capacity_litres']}' : '',
    );
    String fuelType = existing?['fuel_type'] as String? ?? 'DIESEL';
    String status = existing?['status'] as String? ?? 'ACTIVE';
    String? assignedDriverId = existing?['assigned_driver_id'] as String?;

    final drivers = await _fetch('/drivers');
    if (!mounted) return;

    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: Text(existing == null ? 'Add Vehicle' : 'Edit ${existing['vehicle_name']}'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'Vehicle Name *')),
                const SizedBox(height: 8),
                TextField(controller: numCtrl, decoration: const InputDecoration(labelText: 'Vehicle Number')),
                const SizedBox(height: 8),
                TextField(controller: catCtrl, decoration: const InputDecoration(labelText: 'Category (School Bus / Force Vehicle) *')),
                const SizedBox(height: 8),
                TextField(
                  controller: capCtrl,
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  decoration: const InputDecoration(labelText: 'Tank Capacity (Litres, Optional)'),
                ),
                const SizedBox(height: 8),
                DropdownButtonFormField<String>(
                  initialValue: fuelType,
                  decoration: const InputDecoration(labelText: 'Fuel Type'),
                  items: const [
                    DropdownMenuItem(value: 'DIESEL', child: Text('DIESEL')),
                    DropdownMenuItem(value: 'PETROL', child: Text('PETROL')),
                    DropdownMenuItem(value: 'CNG', child: Text('CNG')),
                    DropdownMenuItem(value: 'ELECTRIC', child: Text('ELECTRIC')),
                  ],
                  onChanged: (v) {
                    if (v != null) setDialogState(() => fuelType = v);
                  },
                ),
                const SizedBox(height: 8),
                DropdownButtonFormField<String?>(
                  initialValue: drivers.any((d) => d['id'] == assignedDriverId) ? assignedDriverId : null,
                  decoration: const InputDecoration(labelText: 'Assigned Driver'),
                  items: [
                    const DropdownMenuItem(value: null, child: Text('Unassigned')),
                    ...drivers
                        .where((d) => d['status'] == 'ACTIVE')
                        .map((d) => DropdownMenuItem(value: d['id'] as String, child: Text(d['full_name'] as String))),
                  ],
                  onChanged: (v) => setDialogState(() => assignedDriverId = v),
                ),
                if (existing != null) ...[
                  const SizedBox(height: 8),
                  DropdownButtonFormField<String>(
                    initialValue: status,
                    decoration: const InputDecoration(labelText: 'Status'),
                    items: const [
                      DropdownMenuItem(value: 'ACTIVE', child: Text('ACTIVE')),
                      DropdownMenuItem(value: 'INACTIVE', child: Text('INACTIVE')),
                    ],
                    onChanged: (v) {
                      if (v != null) setDialogState(() => status = v);
                    },
                  ),
                ],
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
            ElevatedButton(
              onPressed: () async {
                final cap = double.tryParse(capCtrl.text.trim());
                final payload = {
                  'vehicleName': nameCtrl.text.trim(),
                  'vehicleNumber': numCtrl.text.trim().isEmpty ? null : numCtrl.text.trim(),
                  'vehicleCategory': catCtrl.text.trim(),
                  'fuelType': fuelType,
                  'tankCapacityLitres': cap,
                  'assignedDriverId': assignedDriverId,
                  if (existing != null) 'status': status,
                };
                if (existing == null) {
                  await ApiClient.dio.post<void>('/vehicles', data: payload);
                } else {
                  await ApiClient.dio.patch<void>('/vehicles/${existing['id']}', data: payload);
                }
                if (ctx.mounted) Navigator.pop(ctx, true);
              },
              child: const Text('Save'),
            ),
          ],
        ),
      ),
    );
    if (saved == true && mounted) setState(_reload);
  }

  Future<void> _uploadVehiclePhoto(String vehicleId) async {
    final picker = ImagePicker();
    final picked = await picker.pickImage(source: ImageSource.gallery, imageQuality: 80, maxWidth: 1200);
    if (picked == null) return;
    try {
      final form = FormData.fromMap({
        'photo': await MultipartFile.fromFile(picked.path, filename: 'vehicle.jpg'),
      });
      await ApiClient.dio.post<void>('/vehicles/$vehicleId/photo', data: form);
      if (!mounted) return;
      setState(_reload);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Vehicle photo updated.')),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(ApiClient.extractErrorMessage(e))),
      );
    }
  }

  Future<void> _showDriverDialog({Map<String, dynamic>? existing}) async {
    final nameCtrl = TextEditingController(text: existing?['full_name'] as String? ?? '');
    final phoneCtrl = TextEditingController(text: existing?['mobile_number'] as String? ?? '');
    String status = existing?['status'] as String? ?? 'ACTIVE';
    String? assignedVehicleId = existing?['assigned_vehicle_id'] as String?;

    final vehicles = await _fetch('/vehicles');
    if (!mounted) return;

    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: Text(existing == null ? 'Add Driver' : 'Edit ${existing['full_name']}'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'Full Name *')),
                const SizedBox(height: 8),
                TextField(
                  controller: phoneCtrl,
                  keyboardType: TextInputType.phone,
                  decoration: const InputDecoration(labelText: 'Mobile Number'),
                ),
                if (existing != null) ...[
                  const SizedBox(height: 8),
                  DropdownButtonFormField<String>(
                    initialValue: status,
                    decoration: const InputDecoration(labelText: 'Status'),
                    items: const [
                      DropdownMenuItem(value: 'ACTIVE', child: Text('ACTIVE')),
                      DropdownMenuItem(value: 'INACTIVE', child: Text('INACTIVE')),
                    ],
                    onChanged: (v) {
                      if (v != null) setDialogState(() => status = v);
                    },
                  ),
                  const SizedBox(height: 8),
                  DropdownButtonFormField<String?>(
                    initialValue: vehicles.any((v) => v['id'] == assignedVehicleId) ? assignedVehicleId : null,
                    decoration: const InputDecoration(labelText: 'Assign to Vehicle'),
                    items: [
                      const DropdownMenuItem(value: null, child: Text('Keep / None')),
                      ...vehicles
                          .where((v) => v['status'] == 'ACTIVE')
                          .map((v) => DropdownMenuItem(value: v['id'] as String, child: Text(v['vehicle_name'] as String))),
                    ],
                    onChanged: (v) => setDialogState(() => assignedVehicleId = v),
                  ),
                ],
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
            ElevatedButton(
              onPressed: () async {
                final payload = {
                  'fullName': nameCtrl.text.trim(),
                  'mobileNumber': phoneCtrl.text.trim().isEmpty ? null : phoneCtrl.text.trim(),
                  if (existing != null) 'status': status,
                };
                if (existing == null) {
                  await ApiClient.dio.post<void>('/drivers', data: payload);
                } else {
                  await ApiClient.dio.patch<void>('/drivers/${existing['id']}', data: payload);
                  if (assignedVehicleId != null && assignedVehicleId != existing['assigned_vehicle_id']) {
                    await ApiClient.dio.patch<void>(
                      '/drivers/${existing['id']}/assign-vehicle',
                      data: {'vehicleId': assignedVehicleId},
                    );
                  }
                }
                if (ctx.mounted) Navigator.pop(ctx, true);
              },
              child: const Text('Save'),
            ),
          ],
        ),
      ),
    );
    if (saved == true && mounted) setState(_reload);
  }

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final s = AppStrings(ref.watch(localeProvider));
    return Column(
      children: [
        TabBar(
          controller: _tabs,
          labelColor: AppColors.primaryBlue,
          indicatorColor: AppColors.schoolYellow,
          tabs: [
            Tab(text: s.t('vehicles')),
            Tab(text: s.t('drivers')),
          ],
        ),
        Expanded(
          child: TabBarView(
            controller: _tabs,
            children: [
              Scaffold(
                floatingActionButton: FloatingActionButton(
                  heroTag: 'addVehicle',
                  backgroundColor: AppColors.primaryBlue,
                  onPressed: () => _showVehicleDialog(),
                  child: const Icon(Icons.add, color: Colors.white),
                ),
                body: FutureBuilder<List<Map<String, dynamic>>>(
                  future: _vehiclesFuture,
                  builder: (context, snapshot) {
                    if (!snapshot.hasData) return const Center(child: CircularProgressIndicator());
                    final vehicles = snapshot.data!;
                    return RefreshIndicator(
                      onRefresh: () async => setState(_reload),
                      child: ListView.separated(
                        padding: const EdgeInsets.all(16),
                        itemCount: vehicles.length,
                        separatorBuilder: (_, __) => const SizedBox(height: 8),
                        itemBuilder: (context, index) {
                          final v = vehicles[index];
                          return Card(
                            child: ListTile(
                              title: Text('${v['vehicle_name']} (${v['vehicle_category']})', style: const TextStyle(fontWeight: FontWeight.w700)),
                              subtitle: Text('Driver: ${v['assigned_driver_name'] ?? 'Unassigned'} • ${v['vehicle_number'] ?? 'No plate'} • ${v['status']}'),
                              trailing: PopupMenuButton<String>(
                                onSelected: (action) {
                                  if (action == 'edit') _showVehicleDialog(existing: v);
                                  if (action == 'photo') _uploadVehiclePhoto(v['id'] as String);
                                  if (action == 'history') {
                                    Navigator.of(context).push(
                                      MaterialPageRoute<void>(
                                        builder: (_) => VehicleHistoryScreen(vehicle: VehicleModel.fromJson(v)),
                                      ),
                                    );
                                  }
                                },
                                itemBuilder: (_) => const [
                                  PopupMenuItem(value: 'edit', child: Text('Edit / Assign Driver')),
                                  PopupMenuItem(value: 'photo', child: Text('Upload Photo')),
                                  PopupMenuItem(value: 'history', child: Text('Fuel History')),
                                ],
                              ),
                            ),
                          );
                        },
                      ),
                    );
                  },
                ),
              ),
              Scaffold(
                floatingActionButton: FloatingActionButton(
                  heroTag: 'addDriver',
                  backgroundColor: AppColors.primaryBlue,
                  onPressed: () => _showDriverDialog(),
                  child: const Icon(Icons.person_add, color: Colors.white),
                ),
                body: FutureBuilder<List<Map<String, dynamic>>>(
                  future: _driversFuture,
                  builder: (context, snapshot) {
                    if (!snapshot.hasData) return const Center(child: CircularProgressIndicator());
                    final drivers = snapshot.data!;
                    return RefreshIndicator(
                      onRefresh: () async => setState(_reload),
                      child: ListView.separated(
                        padding: const EdgeInsets.all(16),
                        itemCount: drivers.length,
                        separatorBuilder: (_, __) => const SizedBox(height: 8),
                        itemBuilder: (context, index) {
                          final d = drivers[index];
                          return Card(
                            child: ListTile(
                              title: Text(d['full_name'] as String, style: const TextStyle(fontWeight: FontWeight.w700)),
                              subtitle: Text('Vehicle: ${d['assigned_vehicle_name'] ?? 'Unassigned'} • ${d['mobile_number'] ?? '-'} • ${d['status']}'),
                              trailing: PopupMenuButton<String>(
                                onSelected: (action) {
                                  if (action == 'edit') _showDriverDialog(existing: d);
                                  if (action == 'history') {
                                    Navigator.of(context).push(
                                      MaterialPageRoute<void>(
                                        builder: (_) => _DriverFuelHistoryScreen(
                                          driverId: d['id'] as String,
                                          driverName: d['full_name'] as String,
                                        ),
                                      ),
                                    );
                                  }
                                },
                                itemBuilder: (_) => const [
                                  PopupMenuItem(value: 'edit', child: Text('Edit / Assign Vehicle')),
                                  PopupMenuItem(value: 'history', child: Text('Driver Fuel History')),
                                ],
                              ),
                            ),
                          );
                        },
                      ),
                    );
                  },
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _DriverFuelHistoryScreen extends StatelessWidget {
  final String driverId;
  final String driverName;

  const _DriverFuelHistoryScreen({required this.driverId, required this.driverName});

  Future<List<Map<String, dynamic>>> _fetch() async {
    final res = await ApiClient.dio.get<Map<String, dynamic>>('/drivers/$driverId/fuel-records');
    return (res.data?['data'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text('$driverName • Fuel History')),
      body: FutureBuilder<List<Map<String, dynamic>>>(
        future: _fetch(),
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator());
          }
          if (snapshot.hasError) {
            return Center(child: Text(ApiClient.extractErrorMessage(snapshot.error!)));
          }
          final rows = snapshot.data ?? [];
          if (rows.isEmpty) {
            return const Center(child: Text('No fuel records submitted by this driver yet.'));
          }
          return ListView.separated(
            padding: const EdgeInsets.all(16),
            itemCount: rows.length,
            separatorBuilder: (_, __) => const SizedBox(height: 8),
            itemBuilder: (context, index) {
              final r = rows[index];
              final amount = double.tryParse(r['fuel_amount_inr'].toString()) ?? 0;
              return Card(
                child: ListTile(
                  title: Text('${r['vehicle_name']} • ${r['fuelDateDisplay']}'),
                  subtitle: Text('${r['fuelTimeDisplay']} • ${r['odometer_km']} km • ${r['fuel_quantity_litres']} L'),
                  trailing: Text(
                    IstFormatter.formatInr(amount),
                    style: const TextStyle(fontWeight: FontWeight.w800, color: AppColors.primaryBlue),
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
