import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/config/app_config.dart';
import '../../../core/constants/app_colors.dart';
import '../../../core/localization/app_strings.dart';
import '../../../core/network/api_client.dart';
import '../../../core/services/notification_service.dart';
import '../../../core/storage/secure_storage.dart';
import '../../../core/widgets/school_branding.dart';
import '../dashboard/admin_shell_screen.dart';

class AdminLoginScreen extends ConsumerStatefulWidget {
  const AdminLoginScreen({super.key});

  @override
  ConsumerState<AdminLoginScreen> createState() => _AdminLoginScreenState();
}

class _AdminLoginScreenState extends ConsumerState<AdminLoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _accessKeyCtrl = TextEditingController();
  bool _obscure = true;
  bool _loading = false;
  String? _errorMessage;

  @override
  void dispose() {
    _accessKeyCtrl.dispose();
    super.dispose();
  }

  Future<void> _login() async {
    if (_loading) return;
    if (!(_formKey.currentState?.validate() ?? false)) return;

    setState(() {
      _loading = true;
      _errorMessage = null;
    });

    try {
      final res = await ApiClient.dio.post<Map<String, dynamic>>(
        '/auth/admin/login',
        data: {
          'username': 'admin',
          'accessKey': _accessKeyCtrl.text.trim(),
          'deviceInfo': 'Android App',
        },
      );

      final data = res.data?['data'] as Map<String, dynamic>?;
      final token = data?['token'] as String?;
      final admin = data?['admin'] as Map<String, dynamic>?;
      if (token == null || admin == null) {
        throw Exception('Invalid login response from server.');
      }

      await SecureSessionStorage.saveAdminSession(
        token: token,
        username: admin['username'] as String? ?? 'admin',
      );

      // Register device FCM token for real-time Admin notifications
      await NotificationService.registerCurrentAdminDevice();

      if (!mounted) return;
      Navigator.of(context).pushReplacement(
        MaterialPageRoute<void>(builder: (_) => const AdminShellScreen()),
      );
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _errorMessage = ApiClient.extractErrorMessage(e);
      });
    }
  }

  Future<void> _showServerConfigDialog() async {
    final urlCtrl = TextEditingController(text: ApiClient.currentBaseUrl);
    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Backend Server URL'),
        content: TextField(
          controller: urlCtrl,
          decoration: const InputDecoration(
            labelText: 'API Base URL',
            hintText: 'https://avmdriverapp.onrender.com/api/v1',
          ),
        ),
        actions: [
          TextButton(
            onPressed: () async {
              await ApiClient.setBaseUrl(null);
              if (ctx.mounted) Navigator.pop(ctx, true);
            },
            child: const Text('Reset Default'),
          ),
          ElevatedButton(
            onPressed: () async {
              await ApiClient.setBaseUrl(urlCtrl.text);
              if (ctx.mounted) Navigator.pop(ctx, true);
            },
            child: const Text('Save'),
          ),
        ],
      ),
    );
    if (saved == true && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Server URL set to ${ApiClient.currentBaseUrl}')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = AppStrings(ref.watch(localeProvider));
    return Scaffold(
      appBar: AppBar(
        title: Text(s.t('admin_login')),
        actions: [
          const GlobalLanguageToggle(),
          IconButton(
            tooltip: 'Configure Backend URL',
            onPressed: _showServerConfigDialog,
            icon: const Icon(Icons.dns_outlined),
          ),
        ],
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Form(
            key: _formKey,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const SizedBox(height: 12),
                const Center(child: SchoolLogoWidget(size: 96)),
                const SizedBox(height: 16),
                const Text(
                  AppConfig.schoolName,
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 17,
                    fontWeight: FontWeight.w800,
                    color: AppColors.primaryBlue,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  s.t('admin_access'),
                  textAlign: TextAlign.center,
                  style: const TextStyle(fontSize: 14, color: AppColors.mutedText),
                ),
                const SizedBox(height: 24),
                if (_errorMessage != null)
                  Container(
                    margin: const EdgeInsets.only(bottom: 14),
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: AppColors.errorBg,
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Text(
                      _errorMessage!,
                      style: const TextStyle(color: AppColors.errorRed, fontWeight: FontWeight.w600),
                    ),
                  ),
                TextFormField(
                  controller: _accessKeyCtrl,
                  obscureText: _obscure,
                  decoration: InputDecoration(
                    labelText: s.t('admin_access_key'),
                    prefixIcon: const Icon(Icons.vpn_key_outlined),
                    suffixIcon: IconButton(
                      onPressed: () => setState(() => _obscure = !_obscure),
                      icon: Icon(_obscure ? Icons.visibility : Icons.visibility_off),
                    ),
                  ),
                  validator: (val) =>
                      (val == null || val.trim().isEmpty) ? s.t('enter_access_key') : null,
                ),
                const SizedBox(height: 20),
                ElevatedButton(
                  onPressed: _loading ? null : _login,
                  child: _loading
                      ? const SizedBox(
                          width: 20,
                          height: 20,
                          child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                        )
                      : Text(s.t('login_admin_btn')),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
