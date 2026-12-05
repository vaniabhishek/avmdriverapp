import 'dart:async';
import 'dart:io';
import 'package:dio/dio.dart';
import 'package:flutter_image_compress/flutter_image_compress.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import 'package:uuid/uuid.dart';
import '../../../core/network/api_client.dart';
import '../../../core/storage/local_db.dart';
import '../../../core/utils/ist_formatter.dart';
import '../domain/fleet_models.dart';

class BootstrapData {
  final List<VehicleModel> vehicles;
  final List<DriverModel> drivers;
  final List<HolidayModel> holidays;
  final HolidayModel? todayHoliday;
  final DriverRules rules;
  final AppUpdateInfo appUpdate;
  final bool isFromOfflineCache;

  const BootstrapData({
    required this.vehicles,
    required this.drivers,
    this.holidays = const [],
    this.todayHoliday,
    required this.rules,
    this.appUpdate = const AppUpdateInfo(),
    required this.isFromOfflineCache,
  });

  HolidayModel? blockingHolidayForVehicle(String vehicleId) {
    final nowIst = IstFormatter.nowIst();
    final todayIso =
        '${nowIst.year.toString().padLeft(4, '0')}-${nowIst.month.toString().padLeft(2, '0')}-${nowIst.day.toString().padLeft(2, '0')}';
    return blockingHolidayForVehicleOnDate(vehicleId, todayIso);
  }

  HolidayModel? blockingHolidayForVehicleOnDate(String vehicleId, String dateIso) {
    final nowIst = IstFormatter.nowIst();
    final todayIso =
        '${nowIst.year.toString().padLeft(4, '0')}-${nowIst.month.toString().padLeft(2, '0')}-${nowIst.day.toString().padLeft(2, '0')}';

    for (final h in holidays) {
      if (h.holidayDate == dateIso && h.vehicleId == vehicleId) {
        if (h.isWorkingDayOverride) return null;
        return h.blockDriverEntry ? h : null;
      }
    }
    if (dateIso == todayIso &&
        todayHoliday != null &&
        todayHoliday!.dayType == 'HOLIDAY' &&
        todayHoliday!.blockDriverEntry) {
      return todayHoliday;
    }
    for (final h in holidays) {
      if (h.holidayDate == dateIso &&
          h.vehicleId == null &&
          h.dayType == 'HOLIDAY' &&
          h.blockDriverEntry) {
        return h;
      }
    }
    return null;
  }
}

class FleetRepository {
  static const _uuid = Uuid();

  Future<BootstrapData> loadBootstrap() async {
    try {
      final response = await ApiClient.dio.get<Map<String, dynamic>>('/app/bootstrap');
      final payload = response.data?['data'] as Map<String, dynamic>?;
      if (payload != null) {
        await LocalAppDatabase.saveBootstrapCache(payload);
        return _parseBootstrap(payload, isOffline: false);
      }
    } catch (_) {
      // Fall back cleanly to cached directory when offline
    }

    final cached = await LocalAppDatabase.loadBootstrapCache();
    if (cached != null) {
      return _parseBootstrap(cached, isOffline: true);
    }

    return const BootstrapData(
      vehicles: [],
      drivers: [],
      rules: DriverRules(),
      isFromOfflineCache: true,
    );
  }

  BootstrapData _parseBootstrap(Map<String, dynamic> payload, {required bool isOffline}) {
    final vehicles = (payload['vehicles'] as List<dynamic>? ?? [])
        .map((e) => VehicleModel.fromJson(e as Map<String, dynamic>))
        .toList();
    final drivers = (payload['drivers'] as List<dynamic>? ?? [])
        .map((e) => DriverModel.fromJson(e as Map<String, dynamic>))
        .toList();
    final holidays = (payload['holidays'] as List<dynamic>? ?? [])
        .map((e) => HolidayModel.fromJson(e as Map<String, dynamic>))
        .toList();
    final nowIst = IstFormatter.nowIst();
    final todayIso =
        '${nowIst.year.toString().padLeft(4, '0')}-${nowIst.month.toString().padLeft(2, '0')}-${nowIst.day.toString().padLeft(2, '0')}';

    HolidayModel? todayHoliday = payload['todayHoliday'] is Map<String, dynamic>
        ? HolidayModel.fromJson(payload['todayHoliday'] as Map<String, dynamic>)
        : null;
    todayHoliday ??= holidays.cast<HolidayModel?>().firstWhere(
          (h) =>
              h?.holidayDate == todayIso &&
              h?.dayType == 'HOLIDAY' &&
              (h?.blockDriverEntry ?? false) &&
              h?.vehicleId == null,
          orElse: () => null,
        );

    final rules = DriverRules.fromJson(
      (payload['driverRules'] as Map<String, dynamic>?) ?? const {},
    );
    final appUpdate = AppUpdateInfo.fromJson(
      (payload['appUpdate'] as Map<String, dynamic>?) ?? const {},
    );
    return BootstrapData(
      vehicles: vehicles,
      drivers: drivers,
      holidays: holidays,
      todayHoliday: todayHoliday,
      rules: rules,
      appUpdate: appUpdate,
      isFromOfflineCache: isOffline,
    );
  }

  Future<String> compressAndPersistReceipt(String sourcePath) async {
    final appDir = await getApplicationDocumentsDirectory();
    final receiptsDir = Directory(p.join(appDir.path, 'receipts'));
    if (!await receiptsDir.exists()) {
      await receiptsDir.create(recursive: true);
    }
    final targetPath = p.join(receiptsDir.path, '${_uuid.v4()}.jpg');
    final compressed = await FlutterImageCompress.compressAndGetFile(
      sourcePath,
      targetPath,
      minWidth: 1280,
      minHeight: 1280,
      quality: 78,
      format: CompressFormat.jpeg,
    );
    if (compressed != null) {
      return compressed.path;
    }
    await File(sourcePath).copy(targetPath);
    return targetPath;
  }

  Future<LocalFuelQueueRecord> submitFuelEntry({
    required VehicleModel vehicle,
    required DriverModel driver,
    double? odometerKm,
    required double fuelQuantityLitres,
    required double fuelAmountInr,
    required String localReceiptPath,
    DateTime? capturedIstDateTime,
    String? remarks,
    void Function(double progress)? onUploadProgress,
  }) async {
    final clientTxId = _uuid.v4();
    final nowUtc = DateTime.now().toUtc();
    final effectiveIst = capturedIstDateTime ?? IstFormatter.nowIst();
    final capturedUtc = DateTime.utc(
      effectiveIst.year,
      effectiveIst.month,
      effectiveIst.day,
      effectiveIst.hour,
      effectiveIst.minute,
      effectiveIst.second,
    ).subtract(const Duration(hours: 5, minutes: 30));

    final initialRecord = LocalFuelQueueRecord(
      clientTransactionId: clientTxId,
      vehicleId: vehicle.id,
      vehicleName: vehicle.vehicleName,
      driverId: driver.id,
      driverName: driver.fullName,
      capturedAtIso: capturedUtc.toIso8601String(),
      fuelDateDisplay: IstFormatter.formatDate(effectiveIst),
      fuelTimeDisplay: IstFormatter.formatTime(effectiveIst),
      odometerKm: odometerKm,
      fuelQuantityLitres: fuelQuantityLitres,
      fuelAmountInr: fuelAmountInr,
      localReceiptPath: localReceiptPath,
      remarks: remarks?.trim().isEmpty == true ? null : remarks?.trim(),
      syncStatus: 'SAVED_LOCALLY',
      createdAtIso: nowUtc.toIso8601String(),
    );

    await LocalAppDatabase.upsertQueueRecord(initialRecord);

    try {
      await LocalAppDatabase.updateSyncStatus(
        clientTransactionId: clientTxId,
        syncStatus: 'PENDING_SYNC',
      );

      final serverTxCode = await _uploadAndSubmit(
        record: initialRecord,
        submissionSource: 'ONLINE',
        onUploadProgress: onUploadProgress,
      );

      await LocalAppDatabase.updateSyncStatus(
        clientTransactionId: clientTxId,
        syncStatus: 'SYNCED_SUCCESSFULLY',
        serverTransactionCode: serverTxCode,
      );

      return LocalFuelQueueRecord(
        clientTransactionId: initialRecord.clientTransactionId,
        vehicleId: initialRecord.vehicleId,
        vehicleName: initialRecord.vehicleName,
        driverId: initialRecord.driverId,
        driverName: initialRecord.driverName,
        capturedAtIso: initialRecord.capturedAtIso,
        fuelDateDisplay: initialRecord.fuelDateDisplay,
        fuelTimeDisplay: initialRecord.fuelTimeDisplay,
        odometerKm: initialRecord.odometerKm,
        fuelQuantityLitres: initialRecord.fuelQuantityLitres,
        fuelAmountInr: initialRecord.fuelAmountInr,
        localReceiptPath: initialRecord.localReceiptPath,
        remarks: initialRecord.remarks,
        syncStatus: 'SYNCED_SUCCESSFULLY',
        serverTransactionCode: serverTxCode,
        createdAtIso: initialRecord.createdAtIso,
      );
    } on DioException catch (e) {
      // Validation errors from server (4xx) should be surfaced to the user immediately
      if (e.response != null && (e.response!.statusCode ?? 500) >= 400 && (e.response!.statusCode ?? 500) < 500) {
        final msg = ApiClient.extractErrorMessage(e);
        await LocalAppDatabase.updateSyncStatus(
          clientTransactionId: clientTxId,
          syncStatus: 'SYNC_FAILED',
          lastError: msg,
        );
        throw Exception(msg);
      }

      // Network/offline error: safely keep in PENDING_SYNC for auto/manual retry
      await LocalAppDatabase.updateSyncStatus(
        clientTransactionId: clientTxId,
        syncStatus: 'PENDING_SYNC',
        lastError: ApiClient.extractErrorMessage(e),
      );
      return LocalFuelQueueRecord(
        clientTransactionId: initialRecord.clientTransactionId,
        vehicleId: initialRecord.vehicleId,
        vehicleName: initialRecord.vehicleName,
        driverId: initialRecord.driverId,
        driverName: initialRecord.driverName,
        capturedAtIso: initialRecord.capturedAtIso,
        fuelDateDisplay: initialRecord.fuelDateDisplay,
        fuelTimeDisplay: initialRecord.fuelTimeDisplay,
        odometerKm: initialRecord.odometerKm,
        fuelQuantityLitres: initialRecord.fuelQuantityLitres,
        fuelAmountInr: initialRecord.fuelAmountInr,
        localReceiptPath: initialRecord.localReceiptPath,
        remarks: initialRecord.remarks,
        syncStatus: 'PENDING_SYNC',
        lastError: ApiClient.extractErrorMessage(e),
        createdAtIso: initialRecord.createdAtIso,
      );
    }
  }

  Future<String> _uploadAndSubmit({
    required LocalFuelQueueRecord record,
    required String submissionSource,
    void Function(double progress)? onUploadProgress,
  }) async {
    final formData = FormData.fromMap({
      'receipt': await MultipartFile.fromFile(
        record.localReceiptPath,
        filename: 'receipt.jpg',
      ),
    });

    final receiptRes = await ApiClient.dio.post<Map<String, dynamic>>(
      '/fuel-records/receipts',
      data: formData,
      onSendProgress: (sent, total) {
        if (total > 0 && onUploadProgress != null) {
          onUploadProgress((sent / total) * 0.85);
        }
      },
    );

    final receiptUploadId = receiptRes.data?['data']?['receiptUploadId'] as String?;
    if (receiptUploadId == null) {
      throw Exception('Receipt upload did not return an attachment ID.');
    }

    final submitRes = await ApiClient.dio.post<Map<String, dynamic>>(
      '/fuel-records',
      data: {
        'clientTransactionId': record.clientTransactionId,
        'vehicleId': record.vehicleId,
        'driverId': record.driverId,
        'capturedAt': record.capturedAtIso,
        'odometerKm': record.odometerKm,
        'fuelQuantityLitres': record.fuelQuantityLitres,
        'fuelAmountInr': record.fuelAmountInr,
        'receiptUploadId': receiptUploadId,
        if (record.remarks != null) 'remarks': record.remarks,
        'submissionSource': submissionSource,
      },
    );
    onUploadProgress?.call(1.0);
    return submitRes.data?['data']?['transactionCode'] as String? ?? 'SUBMITTED';
  }

  Future<int> syncPendingQueue() async {
    final pending = await LocalAppDatabase.listQueue(pendingOnly: true);
    int syncedCount = 0;
    for (final item in pending) {
      try {
        await LocalAppDatabase.updateSyncStatus(
          clientTransactionId: item.clientTransactionId,
          syncStatus: 'PENDING_SYNC',
        );
        final txCode = await _uploadAndSubmit(
          record: item,
          submissionSource: 'OFFLINE_SYNC',
        );
        await LocalAppDatabase.updateSyncStatus(
          clientTransactionId: item.clientTransactionId,
          syncStatus: 'SYNCED_SUCCESSFULLY',
          serverTransactionCode: txCode,
        );
        syncedCount++;
      } catch (e) {
        await LocalAppDatabase.updateSyncStatus(
          clientTransactionId: item.clientTransactionId,
          syncStatus: 'SYNC_FAILED',
          lastError: ApiClient.extractErrorMessage(e),
        );
      }
    }
    return syncedCount;
  }
}

final fleetRepositoryProvider = Provider((ref) => FleetRepository());

final bootstrapProvider = FutureProvider<BootstrapData>((ref) async {
  return ref.read(fleetRepositoryProvider).loadBootstrap();
});

final pendingQueueCountProvider = FutureProvider<int>((ref) async {
  final list = await LocalAppDatabase.listQueue(pendingOnly: true);
  return list.length;
});
