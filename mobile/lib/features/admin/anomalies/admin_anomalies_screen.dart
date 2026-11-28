import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/constants/app_colors.dart';
import '../../../core/network/api_client.dart';
import '../notifications/admin_notifications_screen.dart';

class AdminAnomaliesScreen extends ConsumerStatefulWidget {
  const AdminAnomaliesScreen({super.key});

  @override
  ConsumerState<AdminAnomaliesScreen> createState() => _AdminAnomaliesScreenState();
}

class _AdminAnomaliesScreenState extends ConsumerState<AdminAnomaliesScreen> {
  late Future<List<Map<String, dynamic>>> _flagsFuture;

  @override
  void initState() {
    super.initState();
    _flagsFuture = _fetchFlags();
  }

  Future<List<Map<String, dynamic>>> _fetchFlags() async {
    final res = await ApiClient.dio.get<Map<String, dynamic>>('/anomalies');
    return (res.data?['data'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>();
  }

  Future<void> _reviewFlag(String flagId) async {
    final remarksCtrl = TextEditingController();
    String selectedStatus = 'RESOLVED';

    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('Review Flagged Entry'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              DropdownButtonFormField<String>(
                initialValue: selectedStatus,
                items: const [
                  DropdownMenuItem(value: 'REVIEWED', child: Text('Mark Reviewed')),
                  DropdownMenuItem(value: 'RESOLVED', child: Text('Resolve')),
                  DropdownMenuItem(value: 'DISMISSED', child: Text('Dismiss')),
                ],
                onChanged: (v) {
                  if (v != null) setDialogState(() => selectedStatus = v);
                },
              ),
              const SizedBox(height: 10),
              TextField(
                controller: remarksCtrl,
                maxLines: 2,
                decoration: const InputDecoration(labelText: 'Admin Decision Remarks'),
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
            ElevatedButton(
              onPressed: () async {
                await ApiClient.dio.patch<void>('/anomalies/$flagId/review', data: {
                  'resolutionStatus': selectedStatus,
                  if (remarksCtrl.text.trim().isNotEmpty) 'reviewRemarks': remarksCtrl.text.trim(),
                });
                if (ctx.mounted) Navigator.pop(ctx, true);
              },
              child: const Text('Save Decision'),
            ),
          ],
        ),
      ),
    );
    if (saved == true && mounted) {
      ref.invalidate(unreadNotificationCountProvider);
      setState(() => _flagsFuture = _fetchFlags());
    }
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<List<Map<String, dynamic>>>(
      future: _flagsFuture,
      builder: (context, snapshot) {
        if (!snapshot.hasData) return const Center(child: CircularProgressIndicator());
        final flags = snapshot.data!;
        if (flags.isEmpty) {
          return const Center(child: Text('No flagged records found.'));
        }
        return RefreshIndicator(
          onRefresh: () async {
            setState(() => _flagsFuture = _fetchFlags());
            await _flagsFuture;
          },
          child: ListView.separated(
            padding: const EdgeInsets.all(16),
            itemCount: flags.length,
            separatorBuilder: (_, __) => const SizedBox(height: 10),
            itemBuilder: (context, index) {
              final f = flags[index];
              final isOpen = f['resolution_status'] == 'OPEN';
              return Card(
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Icon(Icons.flag, color: isOpen ? AppColors.warningAmber : AppColors.successGreen, size: 18),
                          const SizedBox(width: 6),
                          Expanded(
                            child: Text(
                              '${f['vehicle_name']} • ${f['display_label']}',
                              style: const TextStyle(fontWeight: FontWeight.w800),
                            ),
                          ),
                          Chip(label: Text(f['resolution_status'] as String)),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Text(f['description'] as String? ?? ''),
                      const SizedBox(height: 6),
                      Text(
                        '${f['transaction_code']} • ${f['driver_name']} • ${f['fuelDateDisplay']}',
                        style: const TextStyle(fontSize: 12, color: AppColors.mutedText),
                      ),
                      if (isOpen) ...[
                        const SizedBox(height: 8),
                        Align(
                          alignment: Alignment.centerRight,
                          child: OutlinedButton(
                            onPressed: () => _reviewFlag(f['id'] as String),
                            child: const Text('Review / Resolve'),
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              );
            },
          ),
        );
      },
    );
  }
}
