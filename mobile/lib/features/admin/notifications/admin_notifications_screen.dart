import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/constants/app_colors.dart';
import '../../../core/localization/app_strings.dart';
import '../../../core/network/api_client.dart';
import '../fuel_records/admin_fuel_records_screen.dart';

final unreadNotificationCountProvider = FutureProvider<int>((ref) async {
  try {
    final lang = ref.watch(localeProvider);
    final res = await ApiClient.dio.get<Map<String, dynamic>>(
      '/notifications',
      queryParameters: {'lang': lang},
    );
    return (res.data?['data']?['unreadCount'] as num?)?.toInt() ?? 0;
  } catch (_) {
    return 0;
  }
});

class AdminNotificationsScreen extends ConsumerStatefulWidget {
  const AdminNotificationsScreen({super.key});

  @override
  ConsumerState<AdminNotificationsScreen> createState() => _AdminNotificationsScreenState();
}

class _AdminNotificationsScreenState extends ConsumerState<AdminNotificationsScreen> {
  late Future<List<Map<String, dynamic>>> _future;
  String? _loadedLang;

  Future<List<Map<String, dynamic>>> _fetch(String lang) async {
    final res = await ApiClient.dio.get<Map<String, dynamic>>(
      '/notifications',
      queryParameters: {'lang': lang},
    );
    return (res.data?['data']?['items'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>();
  }

  Future<void> _markAllRead() async {
    await ApiClient.dio.patch<void>('/notifications/read-all');
    ref.invalidate(unreadNotificationCountProvider);
    if (mounted) setState(() => _future = _fetch(ref.read(localeProvider)));
  }

  Future<void> _clearHistory() async {
    await ApiClient.dio.delete<void>('/notifications/clear');
    ref.invalidate(unreadNotificationCountProvider);
    if (mounted) setState(() => _future = _fetch(ref.read(localeProvider)));
  }

  Future<void> _openRecord(Map<String, dynamic> item) async {
    final id = item['id'] as String;
    final fuelRecordId = item['fuelRecordId'] as String;
    if (item['isRead'] != true) {
      try {
        await ApiClient.dio.patch<void>('/notifications/$id/read');
      } catch (_) {}
      ref.invalidate(unreadNotificationCountProvider);
    }
    if (!mounted) return;
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => AdminFuelRecordDetailScreen(recordId: fuelRecordId),
      ),
    );
    if (mounted) setState(() => _future = _fetch(ref.read(localeProvider)));
  }

  @override
  Widget build(BuildContext context) {
    final lang = ref.watch(localeProvider);
    final s = AppStrings(lang);
    if (_loadedLang != lang) {
      _loadedLang = lang;
      _future = _fetch(lang);
    }

    return Scaffold(
      appBar: AppBar(
        title: Text(s.t('notifications'), overflow: TextOverflow.ellipsis),
        actions: const [GlobalLanguageToggle()],
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 10, 16, 6),
            child: Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                OutlinedButton.icon(
                  onPressed: _markAllRead,
                  icon: const Icon(Icons.done_all, size: 18),
                  label: Text(s.t('mark_all_read')),
                ),
                OutlinedButton.icon(
                  onPressed: _clearHistory,
                  icon: const Icon(Icons.clear_all, size: 18),
                  label: Text(s.t('clear_history')),
                ),
              ],
            ),
          ),
          Expanded(
            child: FutureBuilder<List<Map<String, dynamic>>>(
              future: _future,
              builder: (context, snapshot) {
                if (snapshot.connectionState == ConnectionState.waiting) {
                  return const Center(child: CircularProgressIndicator());
                }
                if (snapshot.hasError) {
                  return Center(child: Text(ApiClient.extractErrorMessage(snapshot.error!)));
                }
                final items = snapshot.data ?? [];
                if (items.isEmpty) {
                  return Center(child: Text(s.t('no_notifications')));
                }
                return RefreshIndicator(
                  onRefresh: () async {
                    ref.invalidate(unreadNotificationCountProvider);
                    setState(() => _future = _fetch(lang));
                    await _future;
                  },
                  child: ListView.separated(
                    padding: const EdgeInsets.all(16),
                    itemCount: items.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 8),
                    itemBuilder: (context, index) {
                      final n = items[index];
                      final isRead = n['isRead'] == true;
                      final isAlert = n['notificationType'] == 'ANOMALY_ALERT';

                      return Card(
                        color: isRead ? AppColors.surfaceWhite : AppColors.primaryBlue.withValues(alpha: 0.06),
                        child: ListTile(
                          onTap: () => _openRecord(n),
                          leading: CircleAvatar(
                            backgroundColor: isAlert ? AppColors.warningBg : AppColors.primaryBlue.withValues(alpha: 0.12),
                            child: Icon(
                              isAlert ? Icons.warning_amber_rounded : Icons.local_gas_station,
                              color: isAlert ? AppColors.warningAmber : AppColors.primaryBlue,
                            ),
                          ),
                          title: Row(
                            children: [
                              Expanded(
                                child: Text(
                                  n['title'] as String? ?? '',
                                  style: TextStyle(
                                    fontWeight: isRead ? FontWeight.w600 : FontWeight.w800,
                                  ),
                                ),
                              ),
                              if (!isRead)
                                Container(
                                  width: 9,
                                  height: 9,
                                  decoration: const BoxDecoration(
                                    color: AppColors.primaryBlue,
                                    shape: BoxShape.circle,
                                  ),
                                ),
                            ],
                          ),
                          subtitle: Padding(
                            padding: const EdgeInsets.only(top: 4),
                            child: Text(n['body'] as String? ?? ''),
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
    );
  }
}
