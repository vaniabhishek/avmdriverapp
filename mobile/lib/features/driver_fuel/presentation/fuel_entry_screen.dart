import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import '../../../core/constants/app_colors.dart';
import '../../../core/localization/app_strings.dart';
import '../../../core/utils/ist_formatter.dart';
import '../../../core/widgets/school_branding.dart';
import '../data/fleet_repository.dart';
import '../domain/fleet_models.dart';
import 'submission_confirmation_screen.dart';

/// Driver Mode Fuel Entry Screen
/// Strictly implements full-tank-to-full-tank entry with fixed assigned driver (no driver exchange)
/// and excludes Fuel Station Name.
class FuelEntryScreen extends ConsumerStatefulWidget {
  final VehicleModel vehicle;
  final List<DriverModel> drivers;
  final DriverRules rules;
  final HolidayModel? todayHoliday;

  const FuelEntryScreen({
    super.key,
    required this.vehicle,
    required this.drivers,
    required this.rules,
    this.todayHoliday,
  });

  @override
  ConsumerState<FuelEntryScreen> createState() => _FuelEntryScreenState();
}

class _FuelEntryScreenState extends ConsumerState<FuelEntryScreen> {
  final _formKey = GlobalKey<FormState>();
  final _dateCtrl = TextEditingController();
  final _timeCtrl = TextEditingController();
  final _odometerCtrl = TextEditingController();
  final _quantityCtrl = TextEditingController();
  final _amountCtrl = TextEditingController();
  final _remarksCtrl = TextEditingController();
  final _picker = ImagePicker();

  DriverModel? _fixedDriver;
  late DateTime _selectedIstDateTime;
  String? _compressedReceiptPath;
  bool _submitting = false;
  double _uploadProgress = 0;
  double? _calculatedDistanceKm;
  double? _estimatedMileage;

  bool get _isOdometerOptional => widget.vehicle.isForceVehicle;

  bool get _isTodaySelected {
    final nowIst = IstFormatter.nowIst();
    return _selectedIstDateTime.year == nowIst.year &&
        _selectedIstDateTime.month == nowIst.month &&
        _selectedIstDateTime.day == nowIst.day;
  }

  String get _selectedDateIso =>
      '${_selectedIstDateTime.year.toString().padLeft(4, '0')}-${_selectedIstDateTime.month.toString().padLeft(2, '0')}-${_selectedIstDateTime.day.toString().padLeft(2, '0')}';

  HolidayModel? _resolveBlockingHoliday(BootstrapData? bootstrap) {
    if (bootstrap != null) {
      return bootstrap.blockingHolidayForVehicleOnDate(widget.vehicle.id, _selectedDateIso);
    }
    return _isTodaySelected ? widget.todayHoliday : null;
  }

  @override
  void initState() {
    super.initState();
    _selectedIstDateTime = IstFormatter.nowIst();
    _dateCtrl.text = IstFormatter.formatDate(_selectedIstDateTime);
    _timeCtrl.text = IstFormatter.formatTime(_selectedIstDateTime);

    final assignedId = widget.vehicle.assignedDriverId;
    if (assignedId != null) {
      for (final d in widget.drivers) {
        if (d.id == assignedId) {
          _fixedDriver = d;
          break;
        }
      }
    }
    if (_fixedDriver == null && assignedId != null) {
      _fixedDriver = DriverModel(
        id: assignedId,
        driverCode: '',
        fullName: widget.vehicle.assignedDriverName ?? 'Assigned Driver',
        status: 'ACTIVE',
      );
    }
  }

  @override
  void dispose() {
    _dateCtrl.dispose();
    _timeCtrl.dispose();
    _odometerCtrl.dispose();
    _quantityCtrl.dispose();
    _amountCtrl.dispose();
    _remarksCtrl.dispose();
    super.dispose();
  }

  Future<void> _pickDate() async {
    final nowIst = IstFormatter.nowIst();
    final todayDate = DateTime(nowIst.year, nowIst.month, nowIst.day);
    final initial = DateTime(
      _selectedIstDateTime.year,
      _selectedIstDateTime.month,
      _selectedIstDateTime.day,
    );
    final picked = await showDatePicker(
      context: context,
      initialDate: initial.isAfter(todayDate) ? todayDate : initial,
      firstDate: DateTime(2024, 1, 1),
      lastDate: todayDate,
    );
    if (picked == null || !mounted) return;
    setState(() {
      _selectedIstDateTime = DateTime.utc(
        picked.year,
        picked.month,
        picked.day,
        _selectedIstDateTime.hour,
        _selectedIstDateTime.minute,
        _selectedIstDateTime.second,
      );
      _dateCtrl.text = IstFormatter.formatDate(_selectedIstDateTime);
    });
  }

  Future<void> _pickTime() async {
    final picked = await showTimePicker(
      context: context,
      initialTime: TimeOfDay(
        hour: _selectedIstDateTime.hour,
        minute: _selectedIstDateTime.minute,
      ),
    );
    if (picked == null || !mounted) return;
    setState(() {
      _selectedIstDateTime = DateTime.utc(
        _selectedIstDateTime.year,
        _selectedIstDateTime.month,
        _selectedIstDateTime.day,
        picked.hour,
        picked.minute,
        0,
      );
      _timeCtrl.text = IstFormatter.formatTime(_selectedIstDateTime);
    });
  }

  void _recomputePreview() {
    final prevOdo = widget.vehicle.latestOdometerKm;
    final parsedOdo = double.tryParse(_odometerCtrl.text.trim());
    final parsedLitres = double.tryParse(_quantityCtrl.text.trim());

    setState(() {
      if (parsedOdo != null && prevOdo != null && parsedOdo >= prevOdo) {
        _calculatedDistanceKm = double.parse((parsedOdo - prevOdo).toStringAsFixed(2));
        if (_calculatedDistanceKm! > 0 && parsedLitres != null && parsedLitres > 0) {
          _estimatedMileage = _calculatedDistanceKm! / parsedLitres;
        } else {
          _estimatedMileage = null;
        }
      } else {
        _calculatedDistanceKm = null;
        _estimatedMileage = null;
      }
    });
  }

  Future<void> _pickReceipt(ImageSource source) async {
    try {
      final picked = await _picker.pickImage(source: source, imageQuality: 85);
      if (picked == null) return;

      final persistedPath = await ref
          .read(fleetRepositoryProvider)
          .compressAndPersistReceipt(picked.path);

      if (!mounted) return;
      setState(() {
        _compressedReceiptPath = persistedPath;
      });
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not attach receipt: $e')),
      );
    }
  }

  void _showReceiptSourceSheet(AppStrings s) {
    showModalBottomSheet<void>(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(18)),
      ),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                s.t('attach_receipt_title'),
                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 12),
              ListTile(
                leading: const CircleAvatar(
                  backgroundColor: AppColors.primaryBlue,
                  child: Icon(Icons.camera_alt, color: Colors.white),
                ),
                title: Text(s.t('capture_camera'), style: const TextStyle(fontWeight: FontWeight.w700)),
                onTap: () {
                  Navigator.pop(ctx);
                  _pickReceipt(ImageSource.camera);
                },
              ),
              ListTile(
                leading: const CircleAvatar(
                  backgroundColor: AppColors.schoolYellow,
                  child: Icon(Icons.photo_library, color: AppColors.primaryBlue),
                ),
                title: Text(s.t('upload_gallery'), style: const TextStyle(fontWeight: FontWeight.w700)),
                onTap: () {
                  Navigator.pop(ctx);
                  _pickReceipt(ImageSource.gallery);
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _submit(AppStrings s) async {
    final activeHoliday = _resolveBlockingHoliday(ref.read(bootstrapProvider).valueOrNull);
    if (activeHoliday != null) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('${s.t('holiday_blocked_today')}: ${activeHoliday.localizedTitle(ref.read(localeProvider))}'),
          backgroundColor: AppColors.errorRed,
        ),
      );
      return;
    }
    if (_submitting) return;
    if (!(_formKey.currentState?.validate() ?? false)) return;

    if (_fixedDriver == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(s.t('no_driver_assigned'))),
      );
      return;
    }

    if (_compressedReceiptPath == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(s.t('receipt_mandatory_err')),
          backgroundColor: AppColors.errorRed,
        ),
      );
      return;
    }

    final rawOdo = _odometerCtrl.text.trim();
    final double? odometerKm = rawOdo.isEmpty ? null : double.parse(rawOdo);
    final litres = double.parse(_quantityCtrl.text.trim());
    final amountInr = double.parse(_amountCtrl.text.trim());

    setState(() {
      _submitting = true;
      _uploadProgress = 0.05;
    });

    try {
      final result = await ref.read(fleetRepositoryProvider).submitFuelEntry(
            vehicle: widget.vehicle,
            driver: _fixedDriver!,
            odometerKm: odometerKm,
            fuelQuantityLitres: litres,
            fuelAmountInr: amountInr,
            localReceiptPath: _compressedReceiptPath!,
            capturedIstDateTime: _selectedIstDateTime,
            remarks: _remarksCtrl.text,
            onUploadProgress: (progress) {
              if (mounted) {
                setState(() => _uploadProgress = progress);
              }
            },
          );

      if (!mounted) return;
      Navigator.of(context).pushReplacement(
        MaterialPageRoute<void>(
          builder: (_) => SubmissionConfirmationScreen(
            record: result,
            vehicle: widget.vehicle,
            drivers: widget.drivers,
            rules: widget.rules,
          ),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _submitting = false;
        _uploadProgress = 0;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(e.toString().replaceFirst('Exception: ', '')),
          backgroundColor: AppColors.errorRed,
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final lang = ref.watch(localeProvider);
    final s = AppStrings(lang);
    final prevOdo = widget.vehicle.latestOdometerKm;
    final activeHoliday = _resolveBlockingHoliday(ref.watch(bootstrapProvider).valueOrNull);
    final isBlockedByHoliday = activeHoliday != null;

    return Scaffold(
      appBar: AppBar(
        titleSpacing: 8,
        title: Row(
          children: [
            const SchoolLogoWidget(size: 30),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                '${s.t('fuel_entry')} • ${widget.vehicle.vehicleName}',
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ],
        ),
        actions: const [GlobalLanguageToggle()],
      ),
      body: SafeArea(
        child: Form(
          key: _formKey,
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              if (isBlockedByHoliday)
                Container(
                  margin: const EdgeInsets.only(bottom: 12),
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: AppColors.errorBg,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: AppColors.errorRed, width: 1.5),
                  ),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Icon(Icons.event_busy, color: AppColors.errorRed, size: 26),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              s.t('holiday_blocked_today'),
                              style: const TextStyle(
                                color: AppColors.errorRed,
                                fontWeight: FontWeight.w800,
                                fontSize: 14,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              '${activeHoliday.localizedTitle(lang)} (${activeHoliday.holidayDateDisplay}) — ${s.t('holiday_entry_disabled_msg')}',
                              style: const TextStyle(color: AppColors.darkText, fontSize: 12),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              // Locked Vehicle & Fixed Assigned Driver Card (no driver exchange)
              Card(
                color: AppColors.primaryBlue,
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          const Icon(Icons.lock_outline, color: AppColors.schoolYellow),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  '${s.t('vehicle')}: ${widget.vehicle.vehicleName}',
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontSize: 16,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                                Text(
                                  '${widget.vehicle.vehicleCategory}${widget.vehicle.vehicleNumber != null ? ' • ${widget.vehicle.vehicleNumber}' : ''}',
                                  style: const TextStyle(color: Colors.white70, fontSize: 12),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                      const Divider(color: Colors.white24, height: 18),
                      Row(
                        children: [
                          const Icon(Icons.person_outline, color: AppColors.schoolYellow, size: 18),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              '${s.t('assigned_driver')}: ${_fixedDriver?.fullName ?? s.t('no_driver_assigned')}',
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: 13,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 12),

              // Date & Time (IST) - editable for backdated entries
              Row(
                children: [
                  Expanded(
                    child: TextFormField(
                      controller: _dateCtrl,
                      readOnly: true,
                      onTap: _submitting ? null : _pickDate,
                      decoration: InputDecoration(
                        labelText: '${s.t('date')} (IST)',
                        prefixIcon: const Icon(Icons.calendar_today_outlined, size: 18),
                        suffixIcon: const Icon(Icons.edit_calendar, size: 18),
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: TextFormField(
                      controller: _timeCtrl,
                      readOnly: true,
                      onTap: _submitting ? null : _pickTime,
                      decoration: InputDecoration(
                        labelText: '${s.t('time')} (IST)',
                        prefixIcon: const Icon(Icons.access_time, size: 18),
                        suffixIcon: const Icon(Icons.schedule, size: 18),
                      ),
                    ),
                  ),
                ],
              ),
              if (!_isTodaySelected) ...[
                const SizedBox(height: 8),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                  decoration: BoxDecoration(
                    color: AppColors.schoolYellow.withValues(alpha: 0.25),
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(color: AppColors.schoolYellow),
                  ),
                  child: Row(
                    children: [
                      const Icon(Icons.history, size: 16, color: AppColors.primaryBlue),
                      const SizedBox(width: 6),
                      Text(
                        '${s.t('backdate_entry')}: ${_dateCtrl.text}',
                        style: const TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          color: AppColors.primaryBlue,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
              const SizedBox(height: 12),

              // Previous Reading (read-only indicator) & Current Reading
              if (prevOdo != null) ...[
                TextFormField(
                  initialValue: '$prevOdo km',
                  readOnly: true,
                  decoration: InputDecoration(
                    labelText: s.t('previous_reading'),
                    prefixIcon: const Icon(Icons.history),
                  ),
                ),
                const SizedBox(height: 12),
              ],

              TextFormField(
                controller: _odometerCtrl,
                keyboardType: const TextInputType.numberWithOptions(decimal: true),
                inputFormatters: [
                  FilteringTextInputFormatter.allow(RegExp(r'^\d*\.?\d{0,2}')),
                ],
                onChanged: (_) => _recomputePreview(),
                decoration: InputDecoration(
                  labelText: _isOdometerOptional
                      ? '${s.t('current_reading')} (km) (${s.t('optional')})'
                      : '${s.t('current_reading')} (km) *',
                  prefixIcon: const Icon(Icons.speed),
                ),
                validator: (val) {
                  final trimmed = val?.trim() ?? '';
                  if (trimmed.isEmpty) {
                    return _isOdometerOptional ? null : s.t('enter_odometer');
                  }
                  final parsed = double.tryParse(trimmed);
                  if (parsed == null || parsed < 0) return s.t('invalid_odometer');
                  if (_isTodaySelected &&
                      prevOdo != null &&
                      parsed < prevOdo &&
                      widget.rules.strictBlockLowerOdometer) {
                    return '${s.t('odometer_lower_err')} ($prevOdo km)';
                  }
                  return null;
                },
              ),
              const SizedBox(height: 12),

              // Fuel Quantity (L) & Fuel Amount (₹)
              Row(
                children: [
                  Expanded(
                    child: TextFormField(
                      controller: _quantityCtrl,
                      keyboardType: const TextInputType.numberWithOptions(decimal: true),
                      inputFormatters: [
                        FilteringTextInputFormatter.allow(RegExp(r'^\d*\.?\d{0,2}')),
                      ],
                      onChanged: (_) => _recomputePreview(),
                      decoration: InputDecoration(
                        labelText: '${s.t('fuel_quantity')} *',
                        prefixIcon: const Icon(Icons.local_gas_station_outlined),
                      ),
                      validator: (val) {
                        final n = double.tryParse(val?.trim() ?? '');
                        if (n == null || n <= 0) return s.t('must_be_gt_zero');
                        return null;
                      },
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: TextFormField(
                      controller: _amountCtrl,
                      keyboardType: const TextInputType.numberWithOptions(decimal: true),
                      inputFormatters: [
                        FilteringTextInputFormatter.allow(RegExp(r'^\d*\.?\d{0,2}')),
                      ],
                      decoration: InputDecoration(
                        labelText: '${s.t('fuel_amount')} *',
                        prefixText: '₹ ',
                      ),
                      validator: (val) {
                        final n = double.tryParse(val?.trim() ?? '');
                        if (n == null || n <= 0) return s.t('must_be_gt_zero');
                        return null;
                      },
                    ),
                  ),
                ],
              ),

              if (prevOdo != null && _calculatedDistanceKm != null) ...[
                const SizedBox(height: 10),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                  decoration: BoxDecoration(
                    color: AppColors.primaryBlue.withValues(alpha: 0.08),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Wrap(
                    spacing: 16,
                    runSpacing: 6,
                    children: [
                      Text(
                        '${s.t('kilometres')}: $_calculatedDistanceKm km',
                        style: const TextStyle(fontWeight: FontWeight.w700, color: AppColors.primaryBlue),
                      ),
                      Text(
                        '${s.t('mileage')}: ${_estimatedMileage != null ? '${_estimatedMileage!.toStringAsFixed(2)} km/L' : 'N/A'}',
                        style: const TextStyle(fontWeight: FontWeight.w700, color: AppColors.successGreen),
                      ),
                    ],
                  ),
                ),
              ],
              const SizedBox(height: 14),

              // Mandatory Fuel Receipt Photo
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Text(
                        s.t('receipt_photo'),
                        style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
                      ),
                      const SizedBox(height: 8),
                      if (_compressedReceiptPath == null)
                        OutlinedButton.icon(
                          style: OutlinedButton.styleFrom(
                            minimumSize: const Size.fromHeight(56),
                            side: const BorderSide(color: AppColors.primaryBlue),
                          ),
                          onPressed: _submitting ? null : () => _showReceiptSourceSheet(s),
                          icon: const Icon(Icons.camera_alt_outlined),
                          label: Text(s.t('capture_upload_receipt')),
                        )
                      else
                        Column(
                          children: [
                            ClipRRect(
                              borderRadius: BorderRadius.circular(10),
                              child: Image.file(
                                File(_compressedReceiptPath!),
                                height: 180,
                                width: double.infinity,
                                fit: BoxFit.cover,
                              ),
                            ),
                            const SizedBox(height: 8),
                            TextButton.icon(
                              onPressed: _submitting ? null : () => _showReceiptSourceSheet(s),
                              icon: const Icon(Icons.refresh),
                              label: Text(s.t('replace_receipt')),
                            ),
                          ],
                        ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 12),

              // Optional Remarks
              TextFormField(
                controller: _remarksCtrl,
                maxLines: 2,
                maxLength: 300,
                decoration: InputDecoration(
                  labelText: s.t('remarks_optional'),
                  prefixIcon: const Icon(Icons.notes),
                ),
              ),
              const SizedBox(height: 12),

              if (_submitting) ...[
                LinearProgressIndicator(
                  value: _uploadProgress > 0 ? _uploadProgress : null,
                  color: AppColors.primaryBlue,
                  backgroundColor: AppColors.borderGrey,
                ),
                const SizedBox(height: 10),
              ],

              ElevatedButton.icon(
                onPressed: (_submitting || isBlockedByHoliday) ? null : () => _submit(s),
                icon: _submitting
                    ? const SizedBox(
                        width: 18,
                        height: 18,
                        child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                      )
                    : Icon(isBlockedByHoliday ? Icons.lock : Icons.check_circle_outline),
                label: Text(
                  isBlockedByHoliday
                      ? s.t('holiday_blocked_today')
                      : _submitting
                          ? s.t('submitting')
                          : s.t('submit_entry'),
                ),
              ),
              const SizedBox(height: 20),
            ],
          ),
        ),
      ),
    );
  }
}
