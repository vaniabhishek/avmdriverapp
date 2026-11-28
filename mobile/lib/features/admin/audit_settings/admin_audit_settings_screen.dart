import 'package:flutter/material.dart';
import '../../../core/constants/app_colors.dart';
import '../../../core/network/api_client.dart';

class AdminAuditSettingsScreen extends StatefulWidget {
  const AdminAuditSettingsScreen({super.key});

  @override
  State<AdminAuditSettingsScreen> createState() => _AdminAuditSettingsScreenState();
}

class _AdminAuditSettingsScreenState extends State<AdminAuditSettingsScreen> {
  late Future<List<Map<String, dynamic>>> _auditFuture;

  @override
  void initState() {
    super.initState();
    _auditFuture = _fetchAuditLogs();
  }

  Future<List<Map<String, dynamic>>> _fetchAuditLogs() async {
    final res = await ApiClient.dio.get<Map<String, dynamic>>('/audit-logs');
    return (res.data?['data'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>();
  }

  @override
  Widget build(BuildContext context) {
    return RefreshIndicator(
      onRefresh: () async {
        setState(() => _auditFuture = _fetchAuditLogs());
        await _auditFuture;
      },
      child: FutureBuilder<List<Map<String, dynamic>>>(
        future: _auditFuture,
        builder: (context, snapshot) {
          if (!snapshot.hasData) return const Center(child: CircularProgressIndicator());
          final logs = snapshot.data!;
          if (logs.isEmpty) {
            return const Center(child: Text('No audit logs recorded yet.'));
          }
          return ListView.separated(
            padding: const EdgeInsets.all(16),
            itemCount: logs.length,
            separatorBuilder: (_, __) => const SizedBox(height: 8),
            itemBuilder: (context, index) {
              final l = logs[index];
              return Card(
                child: ListTile(
                  leading: const Icon(Icons.history_edu, color: AppColors.primaryBlue),
                  title: Text('${l['action']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                  subtitle: Text('${l['actor_label']} (${l['actor_type']}) • ${l['entity_type']}'),
                ),
              );
            },
          );
        },
      ),
    );
  }
}
