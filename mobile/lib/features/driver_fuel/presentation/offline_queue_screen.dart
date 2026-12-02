import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/localization/app_strings.dart';
import '../../../core/storage/local_db.dart';
import '../../../core/utils/ist_formatter.dart';
import '../../../core/widgets/school_branding.dart';
import '../data/fleet_repository.dart';

class OfflineQueueScreen extends ConsumerStatefulWidget {
  const OfflineQueueScreen({super.key});

  @override
  ConsumerState<OfflineQueueScreen> createState() => _OfflineQueueScreenState();
}

class _OfflineQueueScreenState extends ConsumerState<OfflineQueueScreen> {
  bool _syncing = false;
  late Future<List<LocalFuelQueueRecord>> _queueFuture;

  @override
  void initState() {
    super.initState();
    _queueFuture = LocalAppDatabase.listQueue();
  }

  Future<void> _syncNow() async {
    setState(() => _syncing = true);
    final synced = await ref.read(fleetRepositoryProvider).syncPendingQueue();
    if (!mounted) return;
    setState(() {
      _syncing = false;
      _queueFuture = LocalAppDatabase.listQueue();
    });
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text('Synchronized $synced record(s).')),
    );
  }

  @override
  Widget build(BuildContext context) {
    final s = AppStrings(ref.watch(localeProvider));
    return Scaffold(
      appBar: AppBar(
        title: Text(s.t('offline_sync_status'), overflow: TextOverflow.ellipsis),
        actions: [
          const GlobalLanguageToggle(),
          TextButton.icon(
            onPressed: _syncing ? null : _syncNow,
            icon: const Icon(Icons.sync, color: Colors.white),
            label: Text(s.t('sync_now'), style: const TextStyle(color: Colors.white)),
          ),
        ],
      ),
      body: FutureBuilder<List<LocalFuelQueueRecord>>(
        future: _queueFuture,
        builder: (context, snapshot) {
          if (!snapshot.hasData) {
            return const Center(child: CircularProgressIndicator());
          }
          final items = snapshot.data!;
          if (items.isEmpty) {
            return Center(child: Text(s.t('no_offline_entries')));
          }
          return ListView.separated(
            padding: const EdgeInsets.all(16),
            itemCount: items.length,
            separatorBuilder: (_, __) => const SizedBox(height: 10),
            itemBuilder: (context, index) {
              final item = items[index];
              return Card(
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(item.vehicleName, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
                          SyncStatusBadge.fromStatus(item.syncStatus),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Text('${item.driverName} • ${item.fuelDateDisplay} ${item.fuelTimeDisplay}'),
                      Text(
                        '${item.odometerKm != null ? '${item.odometerKm} km' : s.t('not_entered')} • ${item.fuelQuantityLitres.toStringAsFixed(2)} L • ${IstFormatter.formatInr(item.fuelAmountInr)}',
                        style: const TextStyle(fontWeight: FontWeight.w600),
                      ),
                      if (item.lastError != null && item.syncStatus != 'SYNCED_SUCCESSFULLY')
                        Padding(
                          padding: const EdgeInsets.only(top: 4),
                          child: Text(
                            item.lastError!,
                            style: const TextStyle(fontSize: 12, color: Colors.red),
                          ),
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
