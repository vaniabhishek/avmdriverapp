import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import '../../../core/constants/app_colors.dart';
import '../../../core/utils/ist_formatter.dart';
import '../data/fleet_repository.dart';
import '../domain/fleet_models.dart';
import 'submission_confirmation_screen.dart';

/// Driver Mode Fuel Entry Screen
/// Strictly implements the 9 approved fields. Fuel Station Name is intentionally excluded.
class FuelEntryScreen extends ConsumerStatefulWidget {
  final VehicleModel vehicle;
  final List<DriverModel> drivers;
  final DriverRules rules;

  const FuelEntryScreen({
    super.key,
    required this.vehicle,
    required this.drivers,
    required this.rules,
  });

  @override
  ConsumerState<FuelEntryScreen> createState() => _FuelEntryScreenState();
}

class _FuelEntryScreenState extends ConsumerState<FuelEntryScreen> {
  final _formKey = GlobalKey<FormState>();
  final _odometerCtrl = TextEditingController();
  final _quantityCtrl = TextEditingController();
  final _amountCtrl = TextEditingController();
  final _remarksCtrl = TextEditingController();
  final _picker = ImagePicker();

  String? _selectedDriverId;
  late String _fuelDateDisplay;
  late String _fuelTimeDisplay;
  String? _compressedReceiptPath;
  bool _submitting = false;
  double _uploadProgress = 0;
  int? _calculatedDistanceKm;

  @override
  void initState() {
    super.initState();
    final nowIst = IstFormatter.nowIst();
    _fuelDateDisplay = IstFormatter.formatDate(nowIst);
    _fuelTimeDisplay = IstFormatter.formatTime(nowIst);

    // Preselect assigned driver if active in dropdown
    final assignedId = widget.vehicle.assignedDriverId;
    if (assignedId != null && widget.drivers.any((d) => d.id == assignedId)) {
      _selectedDriverId = assignedId;
    } else if (widget.drivers.isNotEmpty) {
      _selectedDriverId = widget.drivers.first.id;
    }
  }

  @override
  void dispose() {
    _odometerCtrl.dispose();
    _quantityCtrl.dispose();
    _amountCtrl.dispose();
    _remarksCtrl.dispose();
    super.dispose();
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

  void _showReceiptSourceSheet() {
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
              const Text(
                'Attach Fuel Receipt',
                style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 12),
              ListTile(
                leading: const CircleAvatar(
                  backgroundColor: AppColors.primaryBlue,
                  child: Icon(Icons.camera_alt, color: Colors.white),
                ),
                title: const Text('Capture with Camera', style: TextStyle(fontWeight: FontWeight.w700)),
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
                title: const Text('Upload from Gallery', style: TextStyle(fontWeight: FontWeight.w700)),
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

  Future<void> _submit() async {
    if (_submitting) return;
    if (!(_formKey.currentState?.validate() ?? false)) return;

    if (_selectedDriverId == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please select a driver.')),
      );
      return;
    }

    if (_compressedReceiptPath == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Fuel receipt photo is mandatory before submitting.'),
          backgroundColor: AppColors.errorRed,
        ),
      );
      return;
    }

    final driver = widget.drivers.firstWhere((d) => d.id == _selectedDriverId);
    final odometerKm = int.parse(_odometerCtrl.text.trim());
    final litres = double.parse(_quantityCtrl.text.trim());
    final amountInr = double.parse(_amountCtrl.text.trim());

    setState(() {
      _submitting = true;
      _uploadProgress = 0.05;
    });

    try {
      final result = await ref.read(fleetRepositoryProvider).submitFuelEntry(
            vehicle: widget.vehicle,
            driver: driver,
            odometerKm: odometerKm,
            fuelQuantityLitres: litres,
            fuelAmountInr: amountInr,
            localReceiptPath: _compressedReceiptPath!,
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
    final prevOdo = widget.vehicle.latestOdometerKm;

    return Scaffold(
      appBar: AppBar(title: Text('Fuel Entry • ${widget.vehicle.vehicleName}')),
      body: SafeArea(
        child: Form(
          key: _formKey,
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              // FIELD 1 – VEHICLE (Locked)
              Card(
                color: AppColors.primaryBlue,
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Row(
                    children: [
                      const Icon(Icons.lock_outline, color: AppColors.schoolYellow),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              widget.vehicle.vehicleName,
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: 17,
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
                ),
              ),
              const SizedBox(height: 14),

              // FIELD 2 – DRIVER NAME
              DropdownButtonFormField<String>(
                initialValue: _selectedDriverId,
                decoration: const InputDecoration(
                  labelText: 'Driver Name *',
                  prefixIcon: Icon(Icons.person_outline),
                ),
                items: widget.drivers
                    .map(
                      (d) => DropdownMenuItem<String>(
                        value: d.id,
                        child: Text(d.fullName),
                      ),
                    )
                    .toList(),
                onChanged: widget.rules.allowDriverOverrideOnFuelEntry
                    ? (val) => setState(() => _selectedDriverId = val)
                    : null,
                validator: (val) => val == null ? 'Select a driver' : null,
              ),
              const SizedBox(height: 12),

              // FIELD 3 & 4 – AUTO FUEL DATE & TIME (IST)
              Row(
                children: [
                  Expanded(
                    child: TextFormField(
                      initialValue: _fuelDateDisplay,
                      readOnly: true,
                      decoration: const InputDecoration(
                        labelText: 'Fuel Date (IST)',
                        prefixIcon: Icon(Icons.calendar_today_outlined, size: 18),
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: TextFormField(
                      initialValue: _fuelTimeDisplay,
                      readOnly: true,
                      decoration: const InputDecoration(
                        labelText: 'Fuel Time (IST)',
                        prefixIcon: Icon(Icons.access_time, size: 18),
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),

              // FIELD 5 – CURRENT ODOMETER (KM)
              TextFormField(
                controller: _odometerCtrl,
                keyboardType: TextInputType.number,
                inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                onChanged: (val) {
                  final parsed = int.tryParse(val.trim());
                  setState(() {
                    if (parsed != null && prevOdo != null && parsed >= prevOdo) {
                      _calculatedDistanceKm = parsed - prevOdo;
                    } else {
                      _calculatedDistanceKm = null;
                    }
                  });
                },
                decoration: InputDecoration(
                  labelText: 'Current Odometer (KM) *',
                  prefixIcon: const Icon(Icons.speed),
                  helperText: prevOdo != null
                      ? (_calculatedDistanceKm != null
                          ? 'Previous: $prevOdo km • Distance: $_calculatedDistanceKm km'
                          : 'Previous valid reading: $prevOdo km')
                      : null,
                ),
                validator: (val) {
                  if (val == null || val.trim().isEmpty) return 'Enter odometer reading';
                  final parsed = int.tryParse(val.trim());
                  if (parsed == null || parsed < 0) return 'Enter a valid reading';
                  if (prevOdo != null &&
                      parsed < prevOdo &&
                      widget.rules.strictBlockLowerOdometer) {
                    return 'Cannot be less than previous ($prevOdo km)';
                  }
                  return null;
                },
              ),
              const SizedBox(height: 12),

              // FIELD 6 & 7 – FUEL QUANTITY (L) & AMOUNT (₹)
              Row(
                children: [
                  Expanded(
                    child: TextFormField(
                      controller: _quantityCtrl,
                      keyboardType: const TextInputType.numberWithOptions(decimal: true),
                      inputFormatters: [
                        FilteringTextInputFormatter.allow(RegExp(r'^\d*\.?\d{0,2}')),
                      ],
                      decoration: const InputDecoration(
                        labelText: 'Fuel Qty (Litres) *',
                        prefixIcon: Icon(Icons.local_gas_station_outlined),
                      ),
                      validator: (val) {
                        final n = double.tryParse(val?.trim() ?? '');
                        if (n == null || n <= 0) return 'Must be > 0';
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
                      decoration: const InputDecoration(
                        labelText: 'Fuel Amount (₹) *',
                        prefixText: '₹ ',
                      ),
                      validator: (val) {
                        final n = double.tryParse(val?.trim() ?? '');
                        if (n == null || n <= 0) return 'Must be > 0';
                        return null;
                      },
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 14),

              // FIELD 8 – MANDATORY FUEL RECEIPT PHOTO
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      const Text(
                        'Fuel Receipt Photo *',
                        style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
                      ),
                      const SizedBox(height: 8),
                      if (_compressedReceiptPath == null)
                        OutlinedButton.icon(
                          style: OutlinedButton.styleFrom(
                            minimumSize: const Size.fromHeight(56),
                            side: const BorderSide(color: AppColors.primaryBlue),
                          ),
                          onPressed: _submitting ? null : _showReceiptSourceSheet,
                          icon: const Icon(Icons.camera_alt_outlined),
                          label: const Text('Capture or Upload Receipt'),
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
                              onPressed: _submitting ? null : _showReceiptSourceSheet,
                              icon: const Icon(Icons.refresh),
                              label: const Text('Replace Receipt Photo'),
                            ),
                          ],
                        ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 12),

              // FIELD 9 – OPTIONAL REMARKS
              TextFormField(
                controller: _remarksCtrl,
                maxLines: 2,
                maxLength: 300,
                decoration: const InputDecoration(
                  labelText: 'Remarks (Optional)',
                  prefixIcon: Icon(Icons.notes),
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
                onPressed: _submitting ? null : _submit,
                icon: _submitting
                    ? const SizedBox(
                        width: 18,
                        height: 18,
                        child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                      )
                    : const Icon(Icons.check_circle_outline),
                label: Text(_submitting ? 'Submitting...' : 'Submit Fuel Entry'),
              ),
              const SizedBox(height: 20),
            ],
          ),
        ),
      ),
    );
  }
}
