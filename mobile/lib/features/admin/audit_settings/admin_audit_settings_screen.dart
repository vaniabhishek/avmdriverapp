import 'package:flutter/material.dart';
import '../../../core/constants/app_colors.dart';
import '../../../core/network/api_client.dart';

class AdminAuditSettingsScreen extends StatefulWidget {
  const AdminAuditSettingsScreen({super.key});

  @override
  State<AdminAuditSettingsScreen> createState() => _AdminAuditSettingsScreenState();
}

class _AdminAuditSettingsScreenState extends State<AdminAuditSettingsScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabs;
  late Future<List<Map<String, dynamic>>> _auditFuture;
  late Future<List<Map<String, dynamic>>> _settingsFuture;

  @override
  void initState() {
    super.initState();
    _tabs = TabController(length: 2, vsync: this);
    _auditFuture = _fetchAuditLogs();
    _settingsFuture = _fetchSettings();
  }

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  Future<List<Map<String, dynamic>>> _fetchAuditLogs() async {
    final res = await ApiClient.dio.get<Map<String, dynamic>>('/audit-logs');
    return (res.data?['data'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>();
  }

  Future<List<Map<String, dynamic>>> _fetchSettings() async {
    final res = await ApiClient.dio.get<Map<String, dynamic>>('/settings');
    return (res.data?['data'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>();
  }

  Future<void> _updateBooleanSetting(String key, bool value) async {
    await ApiClient.dio.patch<void>('/settings', data: {key: value});
    if (mounted) setState(() => _settingsFuture = _fetchSettings());
  }

  Future<void> _showChangeKeyDialog() async {
    final currentCtrl = TextEditingController();
    final newCtrl = TextEditingController();
    final changed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Rotate Admin Access Key'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: currentCtrl,
              obscureText: true,
              decoration: const InputDecoration(labelText: 'Current Access Key'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: newCtrl,
              obscureText: true,
              decoration: const InputDecoration(labelText: 'New Access Key (min 8 chars)'),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          ElevatedButton(
            onPressed: () async {
              await ApiClient.dio.post<void>('/auth/admin/change-key', data: {
                'currentAccessKey': currentCtrl.text.trim(),
                'newAccessKey': newCtrl.text.trim(),
              });
              if (ctx.mounted) Navigator.pop(ctx, true);
            },
            child: const Text('Update Key'),
          ),
        ],
      ),
    );
    if (changed == true && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Admin Access Key updated.')),
      );
    }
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
            Tab(text: 'Audit Logs'),
            Tab(text: 'Settings'),
          ],
        ),
        Expanded(
          child: TabBarView(
            controller: _tabs,
            children: [
              RefreshIndicator(
                onRefresh: () async {
                  setState(() => _auditFuture = _fetchAuditLogs());
                  await _auditFuture;
                },
                child: FutureBuilder<List<Map<String, dynamic>>>(
                  future: _auditFuture,
                  builder: (context, snapshot) {
                    if (!snapshot.hasData) return const Center(child: CircularProgressIndicator());
                    final logs = snapshot.data!;
                    if (logs.isEmpty) return const Center(child: Text('No audit logs recorded yet.'));
                    return ListView.separated(
                      padding: const EdgeInsets.all(16),
                      itemCount: logs.length,
                      separatorBuilder: (_, __) => const SizedBox(height: 8),
                      itemBuilder: (context, index) {
                        final l = logs[index];
                        return Card(
                          child: ExpansionTile(
                            leading: const Icon(Icons.history_edu, color: AppColors.primaryBlue),
                            title: Text('${l['action']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                            subtitle: Text('${l['actor_label']} (${l['actor_type']}) • ${l['entity_type']}'),
                            children: [
                              Padding(
                                padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text('Entity ID: ${l['entity_id'] ?? '-'}', style: const TextStyle(fontSize: 12)),
                                    Text('Time: ${l['created_at']}', style: const TextStyle(fontSize: 12)),
                                    if (l['previous_values'] != null)
                                      Text('Previous: ${l['previous_values']}', style: const TextStyle(fontSize: 11, color: AppColors.mutedText)),
                                    if (l['new_values'] != null)
                                      Text('New: ${l['new_values']}', style: const TextStyle(fontSize: 11, color: AppColors.darkText)),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        );
                      },
                    );
                  },
                ),
              ),
              FutureBuilder<List<Map<String, dynamic>>>(
                future: _settingsFuture,
                builder: (context, snapshot) {
                  if (!snapshot.hasData) return const Center(child: CircularProgressIndicator());
                  final settings = snapshot.data!;
                  return ListView(
                    padding: const EdgeInsets.all(16),
                    children: [
                      ...settings.map((s) {
                        final key = s['setting_key'] as String;
                        final val = s['setting_value'];
                        if (val is bool) {
                          return Card(
                            margin: const EdgeInsets.only(bottom: 10),
                            child: SwitchListTile(
                              title: Text(key.replaceAll('_', ' '), style: const TextStyle(fontWeight: FontWeight.w700)),
                              subtitle: Text(s['description'] as String? ?? ''),
                              value: val,
                              onChanged: (next) => _updateBooleanSetting(key, next),
                            ),
                          );
                        }
                        return Card(
                          margin: const EdgeInsets.only(bottom: 10),
                          child: ListTile(
                            title: Text(key.replaceAll('_', ' '), style: const TextStyle(fontWeight: FontWeight.w700)),
                            subtitle: Text('$val'),
                          ),
                        );
                      }),
                      const SizedBox(height: 12),
                      ElevatedButton.icon(
                        onPressed: _showChangeKeyDialog,
                        icon: const Icon(Icons.vpn_key),
                        label: const Text('Change Admin Access Key'),
                      ),
                    ],
                  );
                },
              ),
            ],
          ),
        ),
      ],
    );
  }
}
