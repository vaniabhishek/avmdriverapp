import 'package:flutter_secure_storage/flutter_secure_storage.dart';

class SecureSessionStorage {
  SecureSessionStorage._();

  static const _storage = FlutterSecureStorage(
    aOptions: AndroidOptions(encryptedSharedPreferences: true),
  );

  static const _adminTokenKey = 'anshul_drive_admin_jwt';
  static const _adminUsernameKey = 'anshul_drive_admin_username';

  static Future<void> saveAdminSession({
    required String token,
    required String username,
  }) async {
    await _storage.write(key: _adminTokenKey, value: token);
    await _storage.write(key: _adminUsernameKey, value: username);
  }

  static Future<String?> getAdminToken() => _storage.read(key: _adminTokenKey);

  static Future<String?> getAdminUsername() => _storage.read(key: _adminUsernameKey);

  static Future<void> clearAdminSession() async {
    await _storage.delete(key: _adminTokenKey);
    await _storage.delete(key: _adminUsernameKey);
  }
}
