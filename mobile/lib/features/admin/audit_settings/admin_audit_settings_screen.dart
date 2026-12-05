import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/config/app_config.dart';
import '../../../core/constants/app_colors.dart';
import '../../../core/localization/app_strings.dart';
import '../../../core/network/api_client.dart';
import '../../../core/storage/secure_storage.dart';
import '../../../core/widgets/legal_documents_dialog.dart';
import '../../../core/widgets/school_branding.dart';
import '../../auth/app_pin_gate_screen.dart';

class AdminAuditSettingsScreen extends ConsumerStatefulWidget {
  const AdminAuditSettingsScreen({super.key});

  @override
  ConsumerState<AdminAuditSettingsScreen> createState() => _AdminAuditSettingsScreenState();
}

class _AdminAuditSettingsScreenState extends ConsumerState<AdminAuditSettingsScreen>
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

  Future<void> _showChangeKeyDialog(AppStrings s) async {
    final currentCtrl = TextEditingController();
    final newCtrl = TextEditingController();
    final changed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(s.t('change_admin_key')),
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

  Future<void> _showChangeAppPinDialog(AppStrings s) async {
    final pinCtrl = TextEditingController();
    final changed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(s.t('change_app_pin')),
        content: TextField(
          controller: pinCtrl,
          keyboardType: TextInputType.number,
          maxLength: 10,
          decoration: const InputDecoration(
            labelText: 'New School App PIN (4–10 digits)',
            hintText: 'e.g. 383060',
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          ElevatedButton(
            onPressed: () async {
              final pin = pinCtrl.text.trim();
              if (pin.length < 4) return;
              await ApiClient.dio.post<void>('/auth/admin/change-app-pin', data: {'newPin': pin});
              if (ctx.mounted) Navigator.pop(ctx, true);
            },
            child: const Text('Update PIN'),
          ),
        ],
      ),
    );
    if (changed == true && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('School App Access PIN updated.')),
      );
    }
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
            Tab(text: s.t('audit_logs')),
            Tab(text: s.t('settings')),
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
                      // Official School Branding & About Application Card
                      Card(
                        child: Padding(
                          padding: const EdgeInsets.all(16),
                          child: Column(
                            children: [
                              const SchoolLogoWidget(size: 76),
                              const SizedBox(height: 10),
                              Text(
                                s.t('about_app'),
                                style: const TextStyle(fontSize: 12, color: AppColors.mutedText, fontWeight: FontWeight.w600),
                              ),
                              const SizedBox(height: 4),
                              const Text(
                                AppConfig.appTitle,
                                textAlign: TextAlign.center,
                                style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: AppColors.primaryBlue),
                              ),
                              const SizedBox(height: 2),
                              const Text(
                                AppConfig.schoolName,
                                textAlign: TextAlign.center,
                                style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
                              ),
                              const SizedBox(height: 2),
                              const Text(
                                AppConfig.schoolLocation,
                                textAlign: TextAlign.center,
                                style: TextStyle(fontSize: 12, color: AppColors.mutedText),
                              ),
                              const SizedBox(height: 10),
                              Wrap(
                                spacing: 8,
                                runSpacing: 4,
                                alignment: WrapAlignment.center,
                                children: [
                                  TextButton.icon(
                                    onPressed: () => showLegalDocumentDialog(
                                      context,
                                      type: LegalDocumentType.privacyPolicy,
                                    ),
                                    icon: const Icon(Icons.privacy_tip_outlined, size: 16),
                                    label: Text(s.t('privacy_policy')),
                                  ),
                                  TextButton.icon(
                                    onPressed: () => showLegalDocumentDialog(
                                      context,
                                      type: LegalDocumentType.termsAndConditions,
                                    ),
                                    icon: const Icon(Icons.description_outlined, size: 16),
                                    label: Text(s.t('terms_conditions')),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 6),
                              const Text(
                                AppConfig.appVersionDisplay,
                                style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: AppColors.primaryBlue),
                              ),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(height: 12),
                      ...settings.map((sItem) {
                        final key = sItem['setting_key'] as String;
                        final val = sItem['setting_value'];
                        if (val is bool) {
                          return Card(
                            margin: const EdgeInsets.only(bottom: 10),
                            child: SwitchListTile(
                              title: Text(key.replaceAll('_', ' '), style: const TextStyle(fontWeight: FontWeight.w700)),
                              subtitle: Text(sItem['description'] as String? ?? ''),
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
                        onPressed: () => _showChangeKeyDialog(s),
                        icon: const Icon(Icons.vpn_key),
                        label: Text(s.t('change_admin_key')),
                      ),
                      const SizedBox(height: 8),
                      OutlinedButton.icon(
                        onPressed: () => _showChangeAppPinDialog(s),
                        icon: const Icon(Icons.pin_outlined),
                        label: Text(s.t('change_app_pin')),
                      ),
                      const SizedBox(height: 8),
                      OutlinedButton.icon(
                        style: OutlinedButton.styleFrom(foregroundColor: AppColors.errorRed),
                        onPressed: () async {
                          await SecureSessionStorage.setAppPinUnlocked(false);
                          if (!context.mounted) return;
                          Navigator.of(context).pushAndRemoveUntil(
                            MaterialPageRoute<void>(builder: (_) => const AppPinGateScreen()),
                            (_) => false,
                          );
                        },
                        icon: const Icon(Icons.lock_reset),
                        label: Text(s.t('lock_app_pin')),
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
