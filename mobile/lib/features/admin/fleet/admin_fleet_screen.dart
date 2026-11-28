import 'package:flutter/material.dart';
import '../../../core/constants/app_colors.dart';
import '../../../core/network/api_client.dart';

class AdminFleetScreen extends StatefulWidget {
  const AdminFleetScreen({super.key});

  @override
  State<AdminFleetScreen> createState() => _AdminFleetScreenState();
}

class _AdminFleetScreenState extends State<AdminFleetScreen> with SingleTickerProviderStateMixin {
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

  Future<void> _showAddVehicleDialog() async {
    final nameCtrl = TextEditingController();
    final numCtrl = TextEditingController();
    final catCtrl = TextEditingController(text: 'School Bus');

    final created = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Add Vehicle'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'Vehicle Name (e.g. Bus 07)')),
            const SizedBox(height: 8),
            TextField(controller: numCtrl, decoration: const InputDecoration(labelText: 'Vehicle Number')),
            const SizedBox(height: 8),
            TextField(controller: catCtrl, decoration: const InputDecoration(labelText: 'Category (School Bus / Force Vehicle)')),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          ElevatedButton(
            onPressed: () async {
              await ApiClient.dio.post<void>('/vehicles', data: {
                'vehicleName': nameCtrl.text.trim(),
                if (numCtrl.text.trim().isNotEmpty) 'vehicleNumber': numCtrl.text.trim(),
                'vehicleCategory': catCtrl.text.trim(),
              });
              if (ctx.mounted) Navigator.pop(ctx, true);
            },
            child: const Text('Save'),
          ),
        ],
      ),
    );
    if (created == true && mounted) setState(_reload);
  }

  Future<void> _showAddDriverDialog() async {
    final nameCtrl = TextEditingController();
    final phoneCtrl = TextEditingController();

    final created = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Add Driver'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'Full Name')),
            const SizedBox(height: 8),
            TextField(
              controller: phoneCtrl,
              keyboardType: TextInputType.phone,
              decoration: const InputDecoration(labelText: 'Mobile Number'),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          ElevatedButton(
            onPressed: () async {
              await ApiClient.dio.post<void>('/drivers', data: {
                'fullName': nameCtrl.text.trim(),
                if (phoneCtrl.text.trim().isNotEmpty) 'mobileNumber': phoneCtrl.text.trim(),
              });
              if (ctx.mounted) Navigator.pop(ctx, true);
            },
            child: const Text('Save'),
          ),
        ],
      ),
    );
    if (created == true && mounted) setState(_reload);
  }

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        TabBar(
          controller: _tabs,
          labelColor: AppColors.primaryBlue,
          indicatorColor: AppColors.schoolYellow,
          tabs: const [
            Tab(text: 'Vehicles'),
            Tab(text: 'Drivers'),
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
                  onPressed: _showAddVehicleDialog,
                  child: const Icon(Icons.add, color: Colors.white),
                ),
                body: FutureBuilder<List<Map<String, dynamic>>>(
                  future: _vehiclesFuture,
                  builder: (context, snapshot) {
                    if (!snapshot.hasData) return const Center(child: CircularProgressIndicator());
                    final vehicles = snapshot.data!;
                    return ListView.separated(
                      padding: const EdgeInsets.all(16),
                      itemCount: vehicles.length,
                      separatorBuilder: (_, __) => const SizedBox(height: 8),
                      itemBuilder: (context, index) {
                        final v = vehicles[index];
                        return Card(
                          child: ListTile(
                            title: Text('${v['vehicle_name']} (${v['vehicle_category']})', style: const TextStyle(fontWeight: FontWeight.w700)),
                            subtitle: Text('Driver: ${v['assigned_driver_name'] ?? 'Unassigned'} • ${v['vehicle_number'] ?? 'No plate'}'),
                            trailing: Chip(label: Text(v['status'] as String? ?? 'ACTIVE')),
                          ),
                        );
                      },
                    );
                  },
                ),
              ),
              Scaffold(
                floatingActionButton: FloatingActionButton(
                  heroTag: 'addDriver',
                  backgroundColor: AppColors.primaryBlue,
                  onPressed: _showAddDriverDialog,
                  child: const Icon(Icons.person_add, color: Colors.white),
                ),
                body: FutureBuilder<List<Map<String, dynamic>>>(
                  future: _driversFuture,
                  builder: (context, snapshot) {
                    if (!snapshot.hasData) return const Center(child: CircularProgressIndicator());
                    final drivers = snapshot.data!;
                    return ListView.separated(
                      padding: const EdgeInsets.all(16),
                      itemCount: drivers.length,
                      separatorBuilder: (_, __) => const SizedBox(height: 8),
                      itemBuilder: (context, index) {
                        final d = drivers[index];
                        return Card(
                          child: ListTile(
                            title: Text(d['full_name'] as String, style: const TextStyle(fontWeight: FontWeight.w700)),
                            subtitle: Text('Vehicle: ${d['assigned_vehicle_name'] ?? 'Unassigned'} • ${d['mobile_number'] ?? '-'}'),
                            trailing: Chip(label: Text(d['status'] as String? ?? 'ACTIVE')),
                          ),
                        );
                      },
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
