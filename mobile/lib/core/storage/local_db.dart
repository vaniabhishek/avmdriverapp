import 'dart:convert';
import 'package:path/path.dart' as p;
import 'package:sqflite/sqflite.dart';

class LocalFuelQueueRecord {
  final String clientTransactionId;
  final String vehicleId;
  final String vehicleName;
  final String driverId;
  final String driverName;
  final String capturedAtIso;
  final String fuelDateDisplay;
  final String fuelTimeDisplay;
  final double? odometerKm;
  final double fuelQuantityLitres;
  final double fuelAmountInr;
  final String localReceiptPath;
  final String? remarks;
  final String syncStatus; // SAVED_LOCALLY | PENDING_SYNC | SYNCED_SUCCESSFULLY | SYNC_FAILED
  final String? serverTransactionCode;
  final String? lastError;
  final String createdAtIso;

  const LocalFuelQueueRecord({
    required this.clientTransactionId,
    required this.vehicleId,
    required this.vehicleName,
    required this.driverId,
    required this.driverName,
    required this.capturedAtIso,
    required this.fuelDateDisplay,
    required this.fuelTimeDisplay,
    required this.odometerKm,
    required this.fuelQuantityLitres,
    required this.fuelAmountInr,
    required this.localReceiptPath,
    this.remarks,
    required this.syncStatus,
    this.serverTransactionCode,
    this.lastError,
    required this.createdAtIso,
  });

  Map<String, dynamic> toMap() => {
        'client_transaction_id': clientTransactionId,
        'vehicle_id': vehicleId,
        'vehicle_name': vehicleName,
        'driver_id': driverId,
        'driver_name': driverName,
        'captured_at_iso': capturedAtIso,
        'fuel_date_display': fuelDateDisplay,
        'fuel_time_display': fuelTimeDisplay,
        'odometer_km': odometerKm ?? -1.0,
        'fuel_quantity_litres': fuelQuantityLitres,
        'fuel_amount_inr': fuelAmountInr,
        'local_receipt_path': localReceiptPath,
        'remarks': remarks,
        'sync_status': syncStatus,
        'server_transaction_code': serverTransactionCode,
        'last_error': lastError,
        'created_at_iso': createdAtIso,
      };

  factory LocalFuelQueueRecord.fromMap(Map<String, dynamic> map) {
    final rawOdo = (map['odometer_km'] as num).toDouble();
    return LocalFuelQueueRecord(
      clientTransactionId: map['client_transaction_id'] as String,
      vehicleId: map['vehicle_id'] as String,
      vehicleName: map['vehicle_name'] as String,
      driverId: map['driver_id'] as String,
      driverName: map['driver_name'] as String,
      capturedAtIso: map['captured_at_iso'] as String,
      fuelDateDisplay: map['fuel_date_display'] as String,
      fuelTimeDisplay: map['fuel_time_display'] as String,
      odometerKm: rawOdo < 0 ? null : rawOdo,
      fuelQuantityLitres: (map['fuel_quantity_litres'] as num).toDouble(),
      fuelAmountInr: (map['fuel_amount_inr'] as num).toDouble(),
      localReceiptPath: map['local_receipt_path'] as String,
      remarks: map['remarks'] as String?,
      syncStatus: map['sync_status'] as String,
      serverTransactionCode: map['server_transaction_code'] as String?,
      lastError: map['last_error'] as String?,
      createdAtIso: map['created_at_iso'] as String,
    );
  }
}

class LocalAppDatabase {
  LocalAppDatabase._();
  static Database? _db;

  static Future<Database> instance() async {
    if (_db != null) return _db!;
    final dbDir = await getDatabasesPath();
    final dbPath = p.join(dbDir, 'anshul_drive_local.db');
    _db = await openDatabase(
      dbPath,
      version: 1,
      onCreate: (db, version) async {
        await db.execute('''
          CREATE TABLE local_fuel_queue (
            client_transaction_id TEXT PRIMARY KEY,
            vehicle_id TEXT NOT NULL,
            vehicle_name TEXT NOT NULL,
            driver_id TEXT NOT NULL,
            driver_name TEXT NOT NULL,
            captured_at_iso TEXT NOT NULL,
            fuel_date_display TEXT NOT NULL,
            fuel_time_display TEXT NOT NULL,
            odometer_km REAL NOT NULL,
            fuel_quantity_litres REAL NOT NULL,
            fuel_amount_inr REAL NOT NULL,
            local_receipt_path TEXT NOT NULL,
            remarks TEXT,
            sync_status TEXT NOT NULL,
            server_transaction_code TEXT,
            last_error TEXT,
            created_at_iso TEXT NOT NULL
          )
        ''');
        await db.execute('''
          CREATE TABLE bootstrap_cache (
            cache_key TEXT PRIMARY KEY,
            payload_json TEXT NOT NULL,
            updated_at_iso TEXT NOT NULL
          )
        ''');
      },
    );
    return _db!;
  }

  static Future<void> saveBootstrapCache(Map<String, dynamic> payload) async {
    final db = await instance();
    await db.insert(
      'bootstrap_cache',
      {
        'cache_key': 'bootstrap',
        'payload_json': jsonEncode(payload),
        'updated_at_iso': DateTime.now().toIso8601String(),
      },
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  static Future<Map<String, dynamic>?> loadBootstrapCache() async {
    final db = await instance();
    final rows = await db.query(
      'bootstrap_cache',
      where: 'cache_key = ?',
      whereArgs: ['bootstrap'],
      limit: 1,
    );
    if (rows.isEmpty) return null;
    return jsonDecode(rows.first['payload_json'] as String) as Map<String, dynamic>;
  }

  static Future<void> saveServerUrlOverride(String? url) async {
    final db = await instance();
    if (url == null || url.trim().isEmpty) {
      await db.delete('bootstrap_cache', where: 'cache_key = ?', whereArgs: ['server_url']);
      return;
    }
    await db.insert(
      'bootstrap_cache',
      {
        'cache_key': 'server_url',
        'payload_json': jsonEncode({'url': url.trim()}),
        'updated_at_iso': DateTime.now().toIso8601String(),
      },
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  static Future<String?> loadServerUrlOverride() async {
    final db = await instance();
    final rows = await db.query(
      'bootstrap_cache',
      where: 'cache_key = ?',
      whereArgs: ['server_url'],
      limit: 1,
    );
    if (rows.isEmpty) return null;
    final map = jsonDecode(rows.first['payload_json'] as String) as Map<String, dynamic>;
    return map['url'] as String?;
  }

  static Future<void> saveLanguageCode(String code) async {
    final db = await instance();
    await db.insert(
      'bootstrap_cache',
      {
        'cache_key': 'app_locale',
        'payload_json': jsonEncode({'lang': code}),
        'updated_at_iso': DateTime.now().toIso8601String(),
      },
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  static Future<String> loadLanguageCode() async {
    final db = await instance();
    final rows = await db.query(
      'bootstrap_cache',
      where: 'cache_key = ?',
      whereArgs: ['app_locale'],
      limit: 1,
    );
    if (rows.isEmpty) return 'en';
    final map = jsonDecode(rows.first['payload_json'] as String) as Map<String, dynamic>;
    return (map['lang'] as String?) == 'hi' ? 'hi' : 'en';
  }

  static Future<void> upsertQueueRecord(LocalFuelQueueRecord record) async {
    final db = await instance();
    await db.insert(
      'local_fuel_queue',
      record.toMap(),
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  static Future<void> updateSyncStatus({
    required String clientTransactionId,
    required String syncStatus,
    String? serverTransactionCode,
    String? lastError,
  }) async {
    final db = await instance();
    await db.update(
      'local_fuel_queue',
      {
        'sync_status': syncStatus,
        'server_transaction_code': serverTransactionCode,
        'last_error': lastError,
      },
      where: 'client_transaction_id = ?',
      whereArgs: [clientTransactionId],
    );
  }

  static Future<List<LocalFuelQueueRecord>> listQueue({bool pendingOnly = false}) async {
    final db = await instance();
    final rows = await db.query(
      'local_fuel_queue',
      where: pendingOnly
          ? "sync_status IN ('SAVED_LOCALLY', 'PENDING_SYNC', 'SYNC_FAILED')"
          : null,
      orderBy: 'created_at_iso DESC',
    );
    return rows.map(LocalFuelQueueRecord.fromMap).toList();
  }
}
