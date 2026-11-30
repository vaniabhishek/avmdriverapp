import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import '../../../core/config/app_config.dart';
import '../../../core/constants/app_colors.dart';
import '../../../core/localization/app_strings.dart';
import '../../../core/network/api_client.dart';
import '../../../core/utils/ist_formatter.dart';
import '../../../core/widgets/gap_breakdown_dialog.dart';
import '../../../core/widgets/school_branding.dart';

class AdminReportsScreen extends ConsumerStatefulWidget {
  const AdminReportsScreen({super.key});

  @override
  ConsumerState<AdminReportsScreen> createState() => _AdminReportsScreenState();
}

class _AdminReportsScreenState extends ConsumerState<AdminReportsScreen> {
  // Strictly two report modes: 'bus_wise' | 'monthly'
  String _mode = 'bus_wise';

  // Bus-wise filters
  List<Map<String, dynamic>> _vehicles = [];
  String? _selectedVehicleId;
  DateTime _fromDate = DateTime(IstFormatter.nowIst().year, IstFormatter.nowIst().month, 1);
  DateTime _toDate = IstFormatter.nowIst();

  // Monthly filters (default current IST month & year)
  int _selectedMonth = IstFormatter.nowIst().month;
  int _selectedYear = IstFormatter.nowIst().year;

  bool _loading = false;
  String? _error;
  Map<String, dynamic>? _reportData;

  @override
  void initState() {
    super.initState();
    _initVehicles();
  }

  Future<void> _initVehicles() async {
    try {
      final res = await ApiClient.dio.get<Map<String, dynamic>>('/vehicles');
      final list = (res.data?['data'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>();
      if (!mounted) return;
      setState(() {
        _vehicles = list;
        if (_selectedVehicleId == null && list.isNotEmpty) {
          _selectedVehicleId = list.first['id'] as String;
        }
      });
      await _generateReport();
    } catch (e) {
      if (mounted) setState(() => _error = ApiClient.extractErrorMessage(e));
    }
  }

  Future<void> _generateReport() async {
    if (_mode == 'bus_wise' && _selectedVehicleId == null) return;
    if (_mode == 'bus_wise' && _fromDate.isAfter(_toDate)) {
      setState(() => _error = 'From Date cannot be later than To Date.');
      return;
    }

    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final res = _mode == 'bus_wise'
          ? await ApiClient.dio.get<Map<String, dynamic>>(
              '/reports/bus-wise',
              queryParameters: {
                'vehicleId': _selectedVehicleId,
                'fromDate': DateFormat('yyyy-MM-dd').format(_fromDate),
                'toDate': DateFormat('yyyy-MM-dd').format(_toDate),
              },
            )
          : await ApiClient.dio.get<Map<String, dynamic>>(
              '/reports/monthly',
              queryParameters: {
                'month': _selectedMonth,
                'year': _selectedYear,
              },
            );

      if (!mounted) return;
      setState(() {
        _reportData = (res.data?['data'] as Map<String, dynamic>?) ?? {};
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = ApiClient.extractErrorMessage(e);
      });
    }
  }

  void _resetBusFilters() {
    final now = IstFormatter.nowIst();
    setState(() {
      if (_vehicles.isNotEmpty) _selectedVehicleId = _vehicles.first['id'] as String;
      _fromDate = DateTime(now.year, now.month, 1);
      _toDate = now;
    });
    _generateReport();
  }

  Future<void> _export(String format, String lang) async {
    try {
      final dir = await getTemporaryDirectory();
      final ext = format == 'xlsx' ? 'xlsx' : (format == 'pdf' ? 'pdf' : 'csv');
      final filePath = p.join(dir.path, 'anshul-$_mode-report.$ext');

      await ApiClient.dio.download(
        '/reports/export',
        filePath,
        queryParameters: {
          'reportType': _mode,
          'format': format,
          'lang': lang,
          if (_mode == 'bus_wise') ...{
            'vehicleId': _selectedVehicleId,
            'fromDate': DateFormat('yyyy-MM-dd').format(_fromDate),
            'toDate': DateFormat('yyyy-MM-dd').format(_toDate),
          } else ...{
            'month': _selectedMonth,
            'year': _selectedYear,
          },
        },
        options: Options(responseType: ResponseType.bytes),
      );

      await Share.shareXFiles([XFile(filePath)], text: 'Anshul – Drive App Report');
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(ApiClient.extractErrorMessage(e))),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final lang = ref.watch(localeProvider);
    final s = AppStrings(lang);

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        // Official School Header Card on Reports Screen
        const Card(
          child: Padding(
            padding: EdgeInsets.all(12),
            child: Row(
              children: [
                SchoolLogoWidget(size: 40),
                SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        AppConfig.schoolName,
                        style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13, color: AppColors.primaryBlue),
                      ),
                      Text(
                        AppConfig.appTitle,
                        style: TextStyle(fontSize: 11, color: AppColors.mutedText),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),

        // Two Prominent Report Mode Buttons (replaces 7-option dropdown)
        Row(
          children: [
            Expanded(
              child: _ModeButton(
                label: s.t('bus_wise_report'),
                icon: Icons.directions_bus_filled,
                selected: _mode == 'bus_wise',
                onTap: () {
                  if (_mode != 'bus_wise') {
                    setState(() {
                      _mode = 'bus_wise';
                      _reportData = null;
                    });
                    _generateReport();
                  }
                },
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: _ModeButton(
                label: s.t('monthly_report'),
                icon: Icons.calendar_month,
                selected: _mode == 'monthly',
                onTap: () {
                  if (_mode != 'monthly') {
                    setState(() {
                      _mode = 'monthly';
                      _reportData = null;
                    });
                    _generateReport();
                  }
                },
              ),
            ),
          ],
        ),
        const SizedBox(height: 12),

        // Responsive Filters Card (zero RenderFlex overflow)
        Card(
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: _mode == 'bus_wise' ? _buildBusFilters(s) : _buildMonthlyFilters(s),
          ),
        ),
        const SizedBox(height: 12),

        // 3 Export Buttons (Download PDF, Download Excel .xlsx, Download CSV)
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            ElevatedButton.icon(
              style: ElevatedButton.styleFrom(minimumSize: const Size(120, 44)),
              onPressed: _reportData == null ? null : () => _export('pdf', lang),
              icon: const Icon(Icons.picture_as_pdf, size: 18),
              label: Text(s.t('download_pdf')),
            ),
            OutlinedButton.icon(
              style: OutlinedButton.styleFrom(minimumSize: const Size(130, 44)),
              onPressed: _reportData == null ? null : () => _export('xlsx', lang),
              icon: const Icon(Icons.table_chart_outlined, size: 18),
              label: Text(s.t('download_excel')),
            ),
            OutlinedButton.icon(
              style: OutlinedButton.styleFrom(minimumSize: const Size(110, 44)),
              onPressed: _reportData == null ? null : () => _export('csv', lang),
              icon: const Icon(Icons.description_outlined, size: 18),
              label: Text(s.t('download_csv')),
            ),
          ],
        ),
        const SizedBox(height: 14),

        if (_loading)
          const Padding(
            padding: EdgeInsets.all(24),
            child: Center(child: CircularProgressIndicator()),
          )
        else if (_error != null)
          Card(
            color: AppColors.errorBg,
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Text(_error!, style: const TextStyle(color: AppColors.errorRed)),
            ),
          )
        else if (_reportData != null)
          _mode == 'bus_wise' ? _buildBusWiseContent(s) : _buildMonthlyContent(s),
      ],
    );
  }

  Widget _buildBusFilters(AppStrings s) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        DropdownButtonFormField<String>(
          initialValue: _vehicles.any((v) => v['id'] == _selectedVehicleId) ? _selectedVehicleId : null,
          isExpanded: true,
          decoration: InputDecoration(labelText: s.t('select_vehicle_label')),
          items: _vehicles
              .map(
                (v) => DropdownMenuItem<String>(
                  value: v['id'] as String,
                  child: Text('${v['vehicle_name']} (${v['vehicle_category']})', overflow: TextOverflow.ellipsis),
                ),
              )
              .toList(),
          onChanged: (val) => setState(() => _selectedVehicleId = val),
        ),
        const SizedBox(height: 10),
        Row(
          children: [
            Expanded(
              child: OutlinedButton.icon(
                onPressed: () async {
                  final picked = await showDatePicker(
                    context: context,
                    initialDate: _fromDate,
                    firstDate: DateTime(2024),
                    lastDate: DateTime.now(),
                  );
                  if (picked != null) setState(() => _fromDate = picked);
                },
                icon: const Icon(Icons.date_range, size: 16),
                label: Text('${s.t('from_date')}: ${IstFormatter.formatDate(_fromDate)}', overflow: TextOverflow.ellipsis),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: OutlinedButton.icon(
                onPressed: () async {
                  final picked = await showDatePicker(
                    context: context,
                    initialDate: _toDate,
                    firstDate: DateTime(2024),
                    lastDate: DateTime.now(),
                  );
                  if (picked != null) setState(() => _toDate = picked);
                },
                icon: const Icon(Icons.date_range, size: 16),
                label: Text('${s.t('to_date')}: ${IstFormatter.formatDate(_toDate)}', overflow: TextOverflow.ellipsis),
              ),
            ),
          ],
        ),
        const SizedBox(height: 10),
        Row(
          children: [
            Expanded(
              child: OutlinedButton(
                style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(44)),
                onPressed: _resetBusFilters,
                child: Text(s.t('reset_filters')),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: ElevatedButton(
                style: ElevatedButton.styleFrom(minimumSize: const Size.fromHeight(44)),
                onPressed: _generateReport,
                child: Text(s.t('generate_report')),
              ),
            ),
          ],
        ),
      ],
    );
  }

  Widget _buildMonthlyFilters(AppStrings s) {
    final currentYear = IstFormatter.nowIst().year;
    final years = List.generate(5, (i) => currentYear - i);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(
              child: DropdownButtonFormField<int>(
                initialValue: _selectedMonth,
                decoration: InputDecoration(labelText: s.t('select_month')),
                items: List.generate(
                  12,
                  (i) => DropdownMenuItem(value: i + 1, child: Text('${i + 1}'.padLeft(2, '0'))),
                ),
                onChanged: (v) {
                  if (v != null) setState(() => _selectedMonth = v);
                },
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: DropdownButtonFormField<int>(
                initialValue: years.contains(_selectedYear) ? _selectedYear : currentYear,
                decoration: InputDecoration(labelText: s.t('select_year')),
                items: years.map((y) => DropdownMenuItem(value: y, child: Text('$y'))).toList(),
                onChanged: (v) {
                  if (v != null) setState(() => _selectedYear = v);
                },
              ),
            ),
          ],
        ),
        const SizedBox(height: 10),
        ElevatedButton(
          style: ElevatedButton.styleFrom(minimumSize: const Size.fromHeight(44)),
          onPressed: _generateReport,
          child: Text(s.t('generate_report')),
        ),
      ],
    );
  }

  Widget _buildBusWiseContent(AppStrings s) {
    final summary = (_reportData?['summary'] as Map<String, dynamic>?) ?? {};
    final rows = (_reportData?['rows'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        // 5 Responsive Summary Cards (LayoutBuilder prevents RenderFlex overflow)
        LayoutBuilder(
          builder: (context, constraints) {
            final cardWidth = (constraints.maxWidth - 10) / 2;
            return Wrap(
              spacing: 10,
              runSpacing: 10,
              children: [
                _SummaryBox(
                  width: cardWidth,
                  label: s.t('avg_gap_days'),
                  value: summary['averageGapDays'] != null ? '${summary['averageGapDays']}' : 'N/A',
                ),
                _SummaryBox(
                  width: cardWidth,
                  label: s.t('total_km'),
                  value: '${summary['totalKilometres'] ?? 0} km',
                ),
                _SummaryBox(
                  width: cardWidth,
                  label: s.t('overall_mileage'),
                  value: summary['overallMileageKmPerLitre'] != null
                      ? '${(summary['overallMileageKmPerLitre'] as num).toStringAsFixed(2)} km/L'
                      : 'N/A',
                ),
                _SummaryBox(
                  width: cardWidth,
                  label: s.t('total_fuel_litres'),
                  value: '${((summary['totalFuelLitres'] as num?) ?? 0).toStringAsFixed(2)} L',
                ),
                _SummaryBox(
                  width: constraints.maxWidth,
                  label: s.t('total_fuel_amount'),
                  value: IstFormatter.formatInr((summary['totalFuelAmountInr'] as num?) ?? 0),
                  highlight: true,
                ),
              ],
            );
          },
        ),
        const SizedBox(height: 14),
        Card(
          child: rows.isEmpty
              ? const Padding(
                  padding: EdgeInsets.all(20),
                  child: Text('No transactions in the selected period.', textAlign: TextAlign.center),
                )
              : SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: DataTable(
                    headingRowColor: WidgetStateProperty.all(AppColors.primaryBlue.withValues(alpha: 0.08)),
                    columnSpacing: 18,
                    columns: [
                      const DataColumn(label: Text('S.No.')),
                      DataColumn(label: Text(s.t('date'))),
                      DataColumn(label: Text(s.t('working_day_gap'))),
                      DataColumn(label: Text(s.t('previous_reading'))),
                      DataColumn(label: Text(s.t('current_reading'))),
                      DataColumn(label: Text(s.t('kilometres'))),
                      DataColumn(label: Text(s.t('fuel_quantity'))),
                      DataColumn(label: Text(s.t('mileage'))),
                      DataColumn(label: Text(s.t('fuel_amount'))),
                    ],
                    rows: rows.map((r) {
                      final flagged = r['isFlagged'] == true;
                      final breakdown = r['gapBreakdown'] as Map<String, dynamic>?;
                      return DataRow(
                        color: flagged
                            ? WidgetStateProperty.all(AppColors.warningBg.withValues(alpha: 0.45))
                            : null,
                        cells: [
                          DataCell(Text('${r['sNo']}')),
                          DataCell(Text('${r['dateDisplay']}')),
                          DataCell(
                            r['gapDays'] != null && breakdown != null
                                ? InkWell(
                                    onTap: () => showGapBreakdownDialog(context, s, breakdown),
                                    child: Row(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Text(
                                          '${r['gapDays']}',
                                          style: const TextStyle(
                                            color: AppColors.primaryBlue,
                                            fontWeight: FontWeight.w800,
                                            decoration: TextDecoration.underline,
                                          ),
                                        ),
                                        const SizedBox(width: 4),
                                        const Icon(Icons.info_outline, size: 15, color: AppColors.primaryBlue),
                                      ],
                                    ),
                                  )
                                : Text(r['gapDays'] != null ? '${r['gapDays']}' : 'N/A'),
                          ),
                          DataCell(Text(r['previousReadingKm'] != null ? '${r['previousReadingKm']}' : 'N/A')),
                          DataCell(Text('${r['currentReadingKm']}')),
                          DataCell(Text(r['kilometres'] != null ? '${r['kilometres']}' : 'N/A')),
                          DataCell(Text('${(r['fuelLitres'] as num).toStringAsFixed(2)}')),
                          DataCell(Text(
                            r['averageKmPerLitre'] != null
                                ? (r['averageKmPerLitre'] as num).toStringAsFixed(2)
                                : 'N/A',
                          )),
                          DataCell(Text(IstFormatter.formatInr((r['amountInr'] as num?) ?? 0))),
                        ],
                      );
                    }).toList(),
                  ),
                ),
        ),
      ],
    );
  }

  Widget _buildMonthlyContent(AppStrings s) {
    final rows = (_reportData?['rows'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>();
    final grandLitres = (_reportData?['grandTotalLitres'] as num?) ?? 0;
    final grandAmount = (_reportData?['grandTotalAmountInr'] as num?) ?? 0;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Card(
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: DataTable(
              headingRowColor: WidgetStateProperty.all(AppColors.primaryBlue.withValues(alpha: 0.08)),
              columnSpacing: 22,
              columns: [
                const DataColumn(label: Text('S.No.')),
                DataColumn(label: Text(s.t('vehicle'))),
                DataColumn(label: Text(s.t('total_fuel_litres'))),
                DataColumn(label: Text(s.t('total_fuel_amount'))),
              ],
              rows: rows
                  .map(
                    (r) => DataRow(
                      cells: [
                        DataCell(Text('${r['sNo']}')),
                        DataCell(Text('${r['vehicleName']}')),
                        DataCell(Text('${(r['totalLitres'] as num).toStringAsFixed(2)}')),
                        DataCell(Text(IstFormatter.formatInr((r['totalAmountInr'] as num?) ?? 0))),
                      ],
                    ),
                  )
                  .toList(),
            ),
          ),
        ),
        const SizedBox(height: 12),
        Card(
          color: AppColors.primaryBlue,
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '${s.t('grand_total_fuel')}: ${grandLitres.toStringAsFixed(2)} L',
                  style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 14),
                ),
                const SizedBox(height: 6),
                Text(
                  '${s.t('grand_total_expense')}: ${IstFormatter.formatInr(grandAmount)}',
                  style: const TextStyle(color: AppColors.schoolYellow, fontWeight: FontWeight.w800, fontSize: 16),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

class _ModeButton extends StatelessWidget {
  final String label;
  final IconData icon;
  final bool selected;
  final VoidCallback onTap;

  const _ModeButton({
    required this.label,
    required this.icon,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      borderRadius: BorderRadius.circular(14),
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 14),
        decoration: BoxDecoration(
          color: selected ? AppColors.primaryBlue : AppColors.surfaceWhite,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(
            color: selected ? AppColors.schoolYellow : AppColors.borderGrey,
            width: selected ? 2 : 1,
          ),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, size: 20, color: selected ? AppColors.schoolYellow : AppColors.primaryBlue),
            const SizedBox(width: 8),
            Flexible(
              child: Text(
                label,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w800,
                  color: selected ? Colors.white : AppColors.primaryBlue,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _SummaryBox extends StatelessWidget {
  final double width;
  final String label;
  final String value;
  final bool highlight;

  const _SummaryBox({
    required this.width,
    required this.label,
    required this.value,
    this.highlight = false,
  });

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: width,
      child: Card(
        color: highlight ? AppColors.primaryBlue : AppColors.surfaceWhite,
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                label,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w600,
                  color: highlight ? Colors.white70 : AppColors.mutedText,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                value,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w800,
                  color: highlight ? AppColors.schoolYellow : AppColors.primaryBlue,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
