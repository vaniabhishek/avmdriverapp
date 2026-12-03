export type Lang = 'en' | 'hi';

export interface Vehicle {
  id: string;
  vehicle_code: string;
  vehicle_name: string;
  vehicle_number: string | null;
  vehicle_category: string;
  fuel_type: string;
  tank_capacity_litres: number | null;
  has_photo: boolean;
  assigned_driver_id: string | null;
  assigned_driver_name: string | null;
  status: string;
  display_order: number;
  latest_odometer_km: number | null;
}

export interface Driver {
  id: string;
  driver_code: string;
  full_name: string;
  mobile_number?: string | null;
  status?: string;
  assigned_vehicle_id?: string | null;
  assigned_vehicle_name?: string | null;
}

export interface Holiday {
  id: string;
  holiday_date: string; // YYYY-MM-DD
  holidayDateDisplay?: string;
  day_type: 'HOLIDAY' | 'WORKING_DAY';
  holiday_category: string;
  vehicle_id: string | null;
  vehicle_name: string | null;
  block_driver_entry: boolean;
  title: string;
  title_hi: string | null;
  reason: string | null;
  isToday?: boolean;
}

export interface DriverRules {
  allowDriverOverrideOnFuelEntry: boolean;
  allowManualFuelDateEdit: boolean;
  allowDriverViewVehicleHistory: boolean;
  strictBlockLowerOdometer: boolean;
  weeklyHolidayWeekdays: number[];
}

export interface BootstrapPayload {
  vehicles: Vehicle[];
  drivers: Driver[];
  holidays: Holiday[];
  todayHoliday: Holiday | null;
  driverRules: DriverRules;
}

export interface OfflineFuelRecord {
  clientTransactionId: string;
  vehicleId: string;
  vehicleName: string;
  driverId: string;
  driverName: string;
  capturedAtIso: string;
  fuelDateDisplay: string;
  fuelTimeDisplay: string;
  odometerKm: number | null;
  fuelQuantityLitres: number;
  fuelAmountInr: number;
  receiptDataUrl: string;
  remarks: string | null;
  syncStatus: 'PENDING_SYNC' | 'SYNCED_SUCCESSFULLY' | 'SYNC_FAILED';
  serverTransactionCode?: string;
  lastError?: string;
  createdAtIso: string;
}
