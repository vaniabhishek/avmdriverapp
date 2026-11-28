import 'package:flutter/material.dart';
import '../../../core/constants/app_colors.dart';
import '../../../core/network/api_client.dart';
import '../../../core/storage/secure_storage.dart';
import '../../../core/widgets/school_branding.dart';
import '../dashboard/admin_shell_screen.dart';

class AdminLoginScreen extends StatefulWidget {
  const AdminLoginScreen({super.key});

  @override
  State<AdminLoginScreen> createState() => _AdminLoginScreenState();
}

class _AdminLoginScreenState extends State<AdminLoginScreen> {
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
            hintText: 'http://192.168.1.16:4000/api/v1',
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
    return Scaffold(
      appBar: AppBar(
        title: const Text('Admin Login'),
        actions: [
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
                  'Anshul Vidhya Mandir',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.w800,
                    color: AppColors.primaryBlue,
                  ),
                ),
                const SizedBox(height: 4),
                const Text(
                  'Administrator Access',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 14, color: AppColors.mutedText),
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
                    labelText: 'Admin Access Key',
                    prefixIcon: const Icon(Icons.vpn_key_outlined),
                    suffixIcon: IconButton(
                      onPressed: () => setState(() => _obscure = !_obscure),
                      icon: Icon(_obscure ? Icons.visibility : Icons.visibility_off),
                    ),
                  ),
                  validator: (val) =>
                      (val == null || val.trim().isEmpty) ? 'Enter Admin Access Key' : null,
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
                      : const Text('Login to Admin Mode'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
