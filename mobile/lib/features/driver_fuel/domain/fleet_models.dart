class VehicleModel {
  final String id;
  final String vehicleCode;
  final String vehicleName;
  final String? vehicleNumber;
  final String vehicleCategory;
  final String fuelType;
  final double? tankCapacityLitres;
  final bool hasPhoto;
  final String? assignedDriverId;
  final String? assignedDriverName;
  final String status;
  final int displayOrder;
  final double? latestOdometerKm;

  bool get isForceVehicle {
    final cat = vehicleCategory.toLowerCase();
    final name = vehicleName.toLowerCase();
    return cat.contains('force') || name.contains('force');
  }

  const VehicleModel({
    required this.id,
    required this.vehicleCode,
    required this.vehicleName,
    this.vehicleNumber,
    required this.vehicleCategory,
    required this.fuelType,
    this.tankCapacityLitres,
    required this.hasPhoto,
    this.assignedDriverId,
    this.assignedDriverName,
    required this.status,
    required this.displayOrder,
    this.latestOdometerKm,
  });

  factory VehicleModel.fromJson(Map<String, dynamic> json) {
    return VehicleModel(
      id: json['id'] as String,
      vehicleCode: json['vehicle_code'] as String? ?? '',
      vehicleName: json['vehicle_name'] as String,
      vehicleNumber: json['vehicle_number'] as String?,
      vehicleCategory: json['vehicle_category'] as String,
      fuelType: json['fuel_type'] as String? ?? 'DIESEL',
      tankCapacityLitres: (json['tank_capacity_litres'] as num?)?.toDouble(),
      hasPhoto: json['has_photo'] as bool? ?? false,
      assignedDriverId: json['assigned_driver_id'] as String?,
      assignedDriverName: json['assigned_driver_name'] as String?,
      status: json['status'] as String? ?? 'ACTIVE',
      displayOrder: (json['display_order'] as num?)?.toInt() ?? 100,
      latestOdometerKm: (json['latest_odometer_km'] as num?)?.toDouble(),
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'vehicle_code': vehicleCode,
        'vehicle_name': vehicleName,
        'vehicle_number': vehicleNumber,
        'vehicle_category': vehicleCategory,
        'fuel_type': fuelType,
        'tank_capacity_litres': tankCapacityLitres,
        'has_photo': hasPhoto,
        'assigned_driver_id': assignedDriverId,
        'assigned_driver_name': assignedDriverName,
        'status': status,
        'display_order': displayOrder,
        'latest_odometer_km': latestOdometerKm,
      };
}

class DriverModel {
  final String id;
  final String driverCode;
  final String fullName;
  final String? mobileNumber;
  final String status;
  final String? assignedVehicleId;
  final String? assignedVehicleName;

  const DriverModel({
    required this.id,
    required this.driverCode,
    required this.fullName,
    this.mobileNumber,
    required this.status,
    this.assignedVehicleId,
    this.assignedVehicleName,
  });

  factory DriverModel.fromJson(Map<String, dynamic> json) {
    return DriverModel(
      id: json['id'] as String,
      driverCode: json['driver_code'] as String? ?? '',
      fullName: json['full_name'] as String,
      mobileNumber: json['mobile_number'] as String?,
      status: json['status'] as String? ?? 'ACTIVE',
      assignedVehicleId: json['assigned_vehicle_id'] as String?,
      assignedVehicleName: json['assigned_vehicle_name'] as String?,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'driver_code': driverCode,
        'full_name': fullName,
        'mobile_number': mobileNumber,
        'status': status,
        'assigned_vehicle_id': assignedVehicleId,
        'assigned_vehicle_name': assignedVehicleName,
      };
}

class DriverRules {
  final bool allowDriverOverrideOnFuelEntry;
  final bool allowManualFuelDateEdit;
  final bool allowDriverViewVehicleHistory;
  final bool strictBlockLowerOdometer;
  final List<int> weeklyHolidayWeekdays;

  const DriverRules({
    this.allowDriverOverrideOnFuelEntry = true,
    this.allowManualFuelDateEdit = false,
    this.allowDriverViewVehicleHistory = true,
    this.strictBlockLowerOdometer = true,
    this.weeklyHolidayWeekdays = const [0],
  });

  factory DriverRules.fromJson(Map<String, dynamic> json) {
    final rawWeekly = json['weeklyHolidayWeekdays'] as List<dynamic>?;
    final weekly = rawWeekly?.map((e) => (e as num).toInt()).toList() ?? const [0];
    return DriverRules(
      allowDriverOverrideOnFuelEntry:
          json['allowDriverOverrideOnFuelEntry'] as bool? ?? true,
      allowManualFuelDateEdit: json['allowManualFuelDateEdit'] as bool? ?? false,
      allowDriverViewVehicleHistory:
          json['allowDriverViewVehicleHistory'] as bool? ?? true,
      strictBlockLowerOdometer: json['strictBlockLowerOdometer'] as bool? ?? true,
      weeklyHolidayWeekdays: weekly,
    );
  }
}

class AppUpdateInfo {
  final int minVersionCode;
  final int latestVersionCode;
  final String latestVersionName;
  final String? apkDownloadUrl;
  final String? forceUpdateMessage;

  const AppUpdateInfo({
    this.minVersionCode = 1,
    this.latestVersionCode = 1,
    this.latestVersionName = '1.0.0',
    this.apkDownloadUrl,
    this.forceUpdateMessage,
  });

  factory AppUpdateInfo.fromJson(Map<String, dynamic> json) {
    return AppUpdateInfo(
      minVersionCode: (json['minVersionCode'] as num?)?.toInt() ?? 1,
      latestVersionCode: (json['latestVersionCode'] as num?)?.toInt() ?? 1,
      latestVersionName: json['latestVersionName'] as String? ?? '1.0.0',
      apkDownloadUrl: json['apkDownloadUrl'] as String?,
      forceUpdateMessage: json['forceUpdateMessage'] as String?,
    );
  }
}

class HolidayModel {
  final String id;
  final String holidayDate; // YYYY-MM-DD
  final String holidayDateDisplay; // DD-MM-YYYY
  final String dayType; // 'HOLIDAY' | 'WORKING_DAY'
  final String holidayCategory;
  final String? vehicleId;
  final String? vehicleName;
  final bool blockDriverEntry;
  final String title;
  final String? titleHi;
  final String? reason;
  final bool isToday;

  const HolidayModel({
    required this.id,
    required this.holidayDate,
    required this.holidayDateDisplay,
    this.dayType = 'HOLIDAY',
    this.holidayCategory = 'SPECIAL',
    this.vehicleId,
    this.vehicleName,
    this.blockDriverEntry = true,
    required this.title,
    this.titleHi,
    this.reason,
    this.isToday = false,
  });

  bool get isWorkingDayOverride => dayType == 'WORKING_DAY';

  String localizedTitle(String langCode) {
    if (langCode == 'hi' && titleHi != null && titleHi!.trim().isNotEmpty) {
      return titleHi!;
    }
    return title;
  }

  factory HolidayModel.fromJson(Map<String, dynamic> json) {
    final rawDate = (json['holiday_date'] as String? ?? '').split('T').first;
    final display = json['holidayDateDisplay'] as String? ??
        (rawDate.length == 10
            ? '${rawDate.substring(8, 10)}-${rawDate.substring(5, 7)}-${rawDate.substring(0, 4)}'
            : rawDate);
    return HolidayModel(
      id: json['id'] as String? ?? rawDate,
      holidayDate: rawDate,
      holidayDateDisplay: display,
      dayType: json['day_type'] as String? ?? 'HOLIDAY',
      holidayCategory: json['holiday_category'] as String? ?? 'SPECIAL',
      vehicleId: json['vehicle_id'] as String?,
      vehicleName: json['vehicle_name'] as String?,
      blockDriverEntry: json['block_driver_entry'] as bool? ?? true,
      title: json['title'] as String? ?? 'Holiday',
      titleHi: json['title_hi'] as String?,
      reason: json['reason'] as String?,
      isToday: json['isToday'] as bool? ?? false,
    );
  }
}
