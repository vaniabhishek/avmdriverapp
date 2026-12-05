import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/config/app_config.dart';
import '../../core/constants/app_colors.dart';
import '../../core/localization/app_strings.dart';
import '../../core/network/api_client.dart';
import '../../core/storage/secure_storage.dart';
import '../../core/widgets/legal_documents_dialog.dart';
import '../../core/widgets/school_branding.dart';
import '../dashboard/vehicle_dashboard_screen.dart';

class AppPinGateScreen extends ConsumerStatefulWidget {
  const AppPinGateScreen({super.key});

  @override
  ConsumerState<AppPinGateScreen> createState() => _AppPinGateScreenState();
}

class _AppPinGateScreenState extends ConsumerState<AppPinGateScreen> {
  final _pinCtrl = TextEditingController();
  bool _obscure = true;
  bool _verifying = false;
  String? _error;

  @override
  void dispose() {
    _pinCtrl.dispose();
    super.dispose();
  }

  String _computePinDigest(String pin) {
    final input = 'AVM:${pin.trim()}:PIN';
    var h = BigInt.parse('cbf29ce484222325', radix: 16);
    final prime = BigInt.parse('100000001b3', radix: 16);
    final mask = BigInt.parse('ffffffffffffffff', radix: 16);
    for (final code in input.codeUnits) {
      h = ((h ^ BigInt.from(code)) * prime) & mask;
    }
    return h.toRadixString(16);
  }

  /// Offline fallback verification (checks cached verified PIN digest first,
  /// then built-in institutional digest; never bypasses an explicit 401 rejection).
  Future<bool> _matchesOfflinePin(String pin) async {
    final digest = _computePinDigest(pin);
    final cached = await SecureSessionStorage.getCachedPinDigest();
    if (cached != null && cached.isNotEmpty) {
      return digest == cached;
    }
    return digest == '91eda4dd050926fe';
  }

  Future<void> _verifyPin(AppStrings s) async {
    final pin = _pinCtrl.text.trim();
    if (pin.length < 4) {
      setState(() => _error = s.t('enter_app_pin'));
      return;
    }

    setState(() {
      _verifying = true;
      _error = null;
    });

    bool unlocked = false;
    try {
      await ApiClient.dio.post<Map<String, dynamic>>(
        '/auth/verify-app-pin',
        data: {'pin': pin},
      );
      unlocked = true;
      await SecureSessionStorage.saveCachedPinDigest(_computePinDigest(pin));
    } on DioException catch (e) {
      if (e.response != null) {
        unlocked = false;
        _error = s.t('invalid_app_pin');
      } else {
        // Server unreachable (offline or cold boot): verify cached/offline digest cleanly
        unlocked = await _matchesOfflinePin(pin);
        if (!unlocked) {
          _error = s.t('invalid_app_pin');
        }
      }
    } catch (_) {
      _error = s.t('invalid_app_pin');
    }

    if (!mounted) return;
    if (unlocked) {
      await SecureSessionStorage.setAppPinUnlocked(true);
      if (!mounted) return;
      Navigator.of(context).pushReplacement(
        MaterialPageRoute<void>(builder: (_) => const VehicleDashboardScreen()),
      );
      return;
    }

    setState(() => _verifying = false);
  }

  @override
  Widget build(BuildContext context) {
    final s = AppStrings(ref.watch(localeProvider));
    return Scaffold(
      appBar: AppBar(
        title: const Text(AppConfig.appTitle, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
        actions: const [GlobalLanguageToggle()],
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const SizedBox(height: 12),
              const Center(child: SchoolLogoWidget(size: 108)),
              const SizedBox(height: 16),
              Text(
                s.t('app_pin_title'),
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontSize: 22,
                  fontWeight: FontWeight.w800,
                  color: AppColors.primaryBlue,
                ),
              ),
              const SizedBox(height: 6),
              const Text(
                AppConfig.schoolName,
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: AppColors.darkText),
              ),
              const SizedBox(height: 6),
              Text(
                s.t('app_pin_subtitle'),
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 12, color: AppColors.mutedText),
              ),
              const SizedBox(height: 20),
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      TextField(
                        controller: _pinCtrl,
                        obscureText: _obscure,
                        keyboardType: TextInputType.number,
                        maxLength: 10,
                        inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                        decoration: InputDecoration(
                          labelText: s.t('enter_app_pin'),
                          counterText: '',
                          prefixIcon: const Icon(Icons.lock_outline, color: AppColors.primaryBlue),
                          suffixIcon: IconButton(
                            onPressed: () => setState(() => _obscure = !_obscure),
                            icon: Icon(_obscure ? Icons.visibility : Icons.visibility_off),
                          ),
                        ),
                        onSubmitted: (_) => _verifying ? null : _verifyPin(s),
                      ),
                      if (_error != null) ...[
                        const SizedBox(height: 12),
                        Container(
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: AppColors.errorBg,
                            borderRadius: BorderRadius.circular(8),
                            border: Border.all(color: AppColors.errorRed.withValues(alpha: 0.4)),
                          ),
                          child: Text(
                            _error!,
                            style: const TextStyle(
                              color: AppColors.errorRed,
                              fontWeight: FontWeight.w700,
                              fontSize: 12,
                            ),
                          ),
                        ),
                      ],
                      const SizedBox(height: 16),
                      ElevatedButton.icon(
                        onPressed: _verifying ? null : () => _verifyPin(s),
                        icon: _verifying
                            ? const SizedBox(
                                width: 18,
                                height: 18,
                                child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                              )
                            : const Icon(Icons.verified_user_outlined),
                        label: Text(s.t('verify_continue')),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 14),
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: AppColors.warningBg,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: AppColors.schoolYellow),
                ),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Icon(Icons.info_outline, color: AppColors.warningAmber, size: 20),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        s.t('need_pin_contact'),
                        style: const TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          color: AppColors.darkText,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 14),
              Wrap(
                alignment: WrapAlignment.center,
                spacing: 8,
                children: [
                  TextButton(
                    onPressed: () => showLegalDocumentDialog(
                      context,
                      type: LegalDocumentType.privacyPolicy,
                    ),
                    child: Text(s.t('privacy_policy'), style: const TextStyle(fontSize: 12)),
                  ),
                  TextButton(
                    onPressed: () => showLegalDocumentDialog(
                      context,
                      type: LegalDocumentType.termsAndConditions,
                    ),
                    child: Text(s.t('terms_conditions'), style: const TextStyle(fontSize: 12)),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              const Text(
                AppConfig.appVersionDisplay,
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 11, color: AppColors.mutedText, fontWeight: FontWeight.w600),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
