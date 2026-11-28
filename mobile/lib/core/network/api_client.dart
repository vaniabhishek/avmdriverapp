import 'package:dio/dio.dart';
import '../config/app_config.dart';
import '../storage/local_db.dart';
import '../storage/secure_storage.dart';

class ApiClient {
  ApiClient._();

  static final Dio dio = _createDio();

  static String get currentBaseUrl => dio.options.baseUrl;

  static Future<void> initBaseUrl() async {
    final override = await LocalAppDatabase.loadServerUrlOverride();
    if (override != null && override.isNotEmpty) {
      dio.options.baseUrl = override;
    }
  }

  static Future<void> setBaseUrl(String? url) async {
    final clean = url?.trim();
    if (clean == null || clean.isEmpty) {
      dio.options.baseUrl = AppConfig.apiBaseUrl;
      await LocalAppDatabase.saveServerUrlOverride(null);
    } else {
      dio.options.baseUrl = clean;
      await LocalAppDatabase.saveServerUrlOverride(clean);
    }
  }

  static Dio _createDio() {
    final client = Dio(
      BaseOptions(
        baseUrl: AppConfig.apiBaseUrl,
        connectTimeout: const Duration(seconds: 12),
        receiveTimeout: const Duration(seconds: 25),
        sendTimeout: const Duration(seconds: 25),
        headers: {'Accept': 'application/json'},
      ),
    );

    client.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          final token = await SecureSessionStorage.getAdminToken();
          if (token != null && token.isNotEmpty) {
            options.headers['Authorization'] = 'Bearer $token';
          }
          handler.next(options);
        },
      ),
    );

    return client;
  }

  static String extractErrorMessage(Object error) {
    if (error is DioException) {
      final data = error.response?.data;
      if (data is Map<String, dynamic>) {
        final err = data['error'];
        if (err is Map<String, dynamic> && err['message'] is String) {
          return err['message'] as String;
        }
      }
      if (error.type == DioExceptionType.connectionTimeout ||
          error.type == DioExceptionType.connectionError ||
          error.type == DioExceptionType.receiveTimeout) {
        return 'No internet connection or server unreachable (${dio.options.baseUrl}).';
      }
      return error.message ?? 'Network request failed.';
    }
    return error.toString();
  }
}
