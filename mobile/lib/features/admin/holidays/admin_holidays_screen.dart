import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../../core/constants/app_colors.dart';
import '../../../core/localization/app_strings.dart';
import '../../../core/network/api_client.dart';
import '../../../core/utils/ist_formatter.dart';
import '../../driver_fuel/data/fleet_repository.dart';
import '../../driver_fuel/domain/fleet_models.dart';

class AdminHolidaysScreen extends ConsumerStatefulWidget {
  const AdminHolidaysScreen({super.key});

  @override
  ConsumerState<AdminHolidaysScreen> createState() => _AdminHolidaysScreenState();
}

class _AdminHolidaysScreenState extends ConsumerState<AdminHolidaysScreen> {
  late DateTime _focusedMonth;
  late Future<List<HolidayModel>> _holidaysFuture;
  List<int> _weeklyOffWeekdays = const [0];

  @override
  void initState() {
    super.initState();
    final now = IstFormatter.nowIst();
    _focusedMonth = DateTime(now.year, now.month, 1);
    _holidaysFuture = _fetchHolidays();
  }

  Future<List<HolidayModel>> _fetchHolidays() async {
    final res = await ApiClient.dio.get<Map<String, dynamic>>('/holidays');
    final meta = res.data?['meta'] as Map<String, dynamic>?;
    final rawWeekly = meta?['weeklyHolidayWeekdays'] as List<dynamic>?;
    if (rawWeekly != null) {
      _weeklyOffWeekdays = rawWeekly.map((e) => (e as num).toInt()).toList();
    }
    final raw = (res.data?['data'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>();
    return raw.map(HolidayModel.fromJson).toList();
  }

  void _reload() {
    ref.invalidate(bootstrapProvider);
    setState(() => _holidaysFuture = _fetchHolidays());
  }

  Future<void> _showWeeklyOffConfigDialog(AppStrings s) async {
    final selected = Set<int>.from(_weeklyOffWeekdays);
    const weekdayNames = [
      'Sunday',
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
    ];

    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlgState) => AlertDialog(
          title: const Text('Recurring Weekly Off Days'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(s.t('weekly_off_note'), style: const TextStyle(fontSize: 12, color: AppColors.mutedText)),
                const SizedBox(height: 8),
                ...List.generate(7, (idx) {
                  return CheckboxListTile(
                    dense: true,
                    value: selected.contains(idx),
                    title: Text(weekdayNames[idx]),
                    onChanged: (checked) {
                      setDlgState(() {
                        if (checked == true) {
                          selected.add(idx);
                        } else {
                          selected.remove(idx);
                        }
                      });
                    },
                  );
                }),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
            ElevatedButton(
              onPressed: () async {
                final list = selected.toList()..sort();
                await ApiClient.dio.patch<void>('/settings', data: {
                  'weekly_holiday_weekdays': list,
                });
                if (ctx.mounted) Navigator.pop(ctx, true);
              },
              child: const Text('Save & Sync Gaps'),
            ),
          ],
        ),
      ),
    );
    if (saved == true && mounted) _reload();
  }

  Future<void> _showBlockHolidayDialog(
    AppStrings s, {
    DateTime? initialDate,
    String initialDayType = 'HOLIDAY',
  }) async {
    final vehicles = ref.read(bootstrapProvider).valueOrNull?.vehicles ?? const <VehicleModel>[];
    DateTime fromDate = initialDate ?? IstFormatter.nowIst();
    DateTime toDate = fromDate;
    String dayType = initialDayType;
    String category = initialDayType == 'WORKING_DAY' ? 'WEEKLY_OVERRIDE' : 'SPECIAL';
    String? selectedVehicleId;
    bool blockDriverEntry = initialDayType == 'HOLIDAY';
    final titleCtrl = TextEditingController(
      text: initialDayType == 'WORKING_DAY' ? 'Sunday / Holiday Working Day' : '',
    );
    final titleHiCtrl = TextEditingController();
    final reasonCtrl = TextEditingController();
    bool saving = false;

    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlgState) => AlertDialog(
          title: Text(dayType == 'WORKING_DAY' ? s.t('mark_working_day') : s.t('block_holiday')),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                SegmentedButton<String>(
                  segments: [
                    ButtonSegment(value: 'HOLIDAY', label: Text(s.t('mark_holiday'), style: const TextStyle(fontSize: 11))),
                    ButtonSegment(value: 'WORKING_DAY', label: Text(s.t('mark_working_day'), style: const TextStyle(fontSize: 11))),
                  ],
                  selected: {dayType},
                  onSelectionChanged: saving
                      ? null
                      : (sel) {
                          setDlgState(() {
                            dayType = sel.first;
                            if (dayType == 'WORKING_DAY') {
                              blockDriverEntry = false;
                              category = 'WEEKLY_OVERRIDE';
                            } else {
                              blockDriverEntry = true;
                              if (category == 'WEEKLY_OVERRIDE') category = 'SPECIAL';
                            }
                          });
                        },
                ),
                const SizedBox(height: 10),
                OutlinedButton.icon(
                  icon: const Icon(Icons.calendar_today, size: 18),
                  onPressed: saving
                      ? null
                      : () async {
                          final picked = await showDatePicker(
                            context: ctx,
                            initialDate: fromDate,
                            firstDate: DateTime(2024),
                            lastDate: DateTime(2030),
                          );
                          if (picked != null) {
                            setDlgState(() {
                              fromDate = picked;
                              if (toDate.isBefore(fromDate)) toDate = fromDate;
                            });
                          }
                        },
                  label: Text('${s.t('from_date')}: ${IstFormatter.formatDate(fromDate)}'),
                ),
                const SizedBox(height: 8),
                OutlinedButton.icon(
                  icon: const Icon(Icons.date_range, size: 18),
                  onPressed: saving
                      ? null
                      : () async {
                          final picked = await showDatePicker(
                            context: ctx,
                            initialDate: toDate.isBefore(fromDate) ? fromDate : toDate,
                            firstDate: fromDate,
                            lastDate: fromDate.add(const Duration(days: 60)),
                          );
                          if (picked != null) setDlgState(() => toDate = picked);
                        },
                  label: Text('${s.t('to_date')}: ${IstFormatter.formatDate(toDate)}'),
                ),
                const SizedBox(height: 10),
                DropdownButtonFormField<String>(
                  initialValue: category,
                  decoration: InputDecoration(labelText: s.t('holiday_category_label')),
                  items: const [
                    DropdownMenuItem(value: 'FESTIVAL', child: Text('Festival Holiday')),
                    DropdownMenuItem(value: 'GOVERNMENT', child: Text('Government Holiday')),
                    DropdownMenuItem(value: 'VACATION', child: Text('School / Summer / Winter Vacation')),
                    DropdownMenuItem(value: 'SPECIAL', child: Text('Special School Holiday')),
                    DropdownMenuItem(value: 'WEEKLY_OVERRIDE', child: Text('Sunday / Weekly Working Override')),
                    DropdownMenuItem(value: 'OTHER', child: Text('Other')),
                  ],
                  onChanged: (v) {
                    if (v != null) setDlgState(() => category = v);
                  },
                ),
                const SizedBox(height: 10),
                DropdownButtonFormField<String?>(
                  initialValue: selectedVehicleId,
                  decoration: InputDecoration(labelText: s.t('applies_to_label')),
                  items: [
                    DropdownMenuItem(value: null, child: Text(s.t('all_vehicles_label'))),
                    ...vehicles.map(
                      (v) => DropdownMenuItem(value: v.id, child: Text(v.vehicleName)),
                    ),
                  ],
                  onChanged: (v) => setDlgState(() => selectedVehicleId = v),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: titleCtrl,
                  decoration: InputDecoration(
                    labelText: s.t('holiday_title_label'),
                    hintText: 'e.g. Diwali / Winter Vacation / Working Sunday',
                  ),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: titleHiCtrl,
                  decoration: InputDecoration(
                    labelText: s.t('holiday_title_hi_label'),
                    hintText: 'उदा. दीपावली / शीतकालीन अवकाश',
                  ),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: reasonCtrl,
                  maxLines: 2,
                  decoration: InputDecoration(labelText: s.t('holiday_reason_label')),
                ),
                if (dayType == 'HOLIDAY') ...[
                  const SizedBox(height: 6),
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    value: blockDriverEntry,
                    title: Text(s.t('block_driver_entry_label'), style: const TextStyle(fontSize: 12)),
                    onChanged: (val) => setDlgState(() => blockDriverEntry = val),
                  ),
                ],
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: saving ? null : () => Navigator.pop(ctx, false),
              child: const Text('Cancel'),
            ),
            ElevatedButton(
              onPressed: saving
                  ? null
                  : () async {
                      final title = titleCtrl.text.trim();
                      if (title.length < 2) return;
                      setDlgState(() => saving = true);
                      try {
                        await ApiClient.dio.post<void>('/holidays', data: {
                          'holidayDate': DateFormat('yyyy-MM-dd').format(fromDate),
                          'endDate': DateFormat('yyyy-MM-dd').format(toDate),
                          'dayType': dayType,
                          'holidayCategory': category,
                          'vehicleId': selectedVehicleId,
                          'blockDriverEntry': blockDriverEntry,
                          'title': title,
                          if (titleHiCtrl.text.trim().isNotEmpty) 'titleHi': titleHiCtrl.text.trim(),
                          if (reasonCtrl.text.trim().isNotEmpty) 'reason': reasonCtrl.text.trim(),
                        });
                        if (ctx.mounted) Navigator.pop(ctx, true);
                      } catch (e) {
                        setDlgState(() => saving = false);
                        if (ctx.mounted) {
                          ScaffoldMessenger.of(ctx).showSnackBar(
                            SnackBar(
                              content: Text(ApiClient.extractErrorMessage(e)),
                              backgroundColor: AppColors.errorRed,
                            ),
                          );
                        }
                      }
                    },
              child: saving
                  ? const SizedBox(
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                    )
                  : const Text('Save & Sync Gaps'),
            ),
          ],
        ),
      ),
    );

    if (saved == true && mounted) {
      _reload();
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Calendar updated & vehicle gaps synchronized.'), backgroundColor: AppColors.successGreen),
      );
    }
  }

  Future<void> _toggleDayType(HolidayModel entry) async {
    final nextType = entry.isWorkingDayOverride ? 'HOLIDAY' : 'WORKING_DAY';
    await ApiClient.dio.patch<void>('/holidays/${entry.id}', data: {
      'dayType': nextType,
      'blockDriverEntry': nextType == 'HOLIDAY',
    });
    if (mounted) _reload();
  }

  Future<void> _unblockHoliday(HolidayModel holiday, String lang) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Remove Calendar Entry?'),
        content: Text('${holiday.localizedTitle(lang)} (${holiday.holidayDateDisplay})'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: AppColors.errorRed),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Remove'),
          ),
        ],
      ),
    );
    if (confirm != true) return;
    await ApiClient.dio.delete<void>('/holidays/${holiday.id}');
    if (mounted) _reload();
  }

  @override
  Widget build(BuildContext context) {
    final lang = ref.watch(localeProvider);
    final s = AppStrings(lang);
    final todayIso = DateFormat('yyyy-MM-dd').format(IstFormatter.nowIst());

    return Scaffold(
      appBar: AppBar(
        title: Text(s.t('holiday_management')),
        actions: [
          IconButton(
            tooltip: 'Weekly Off Settings',
            onPressed: () => _showWeeklyOffConfigDialog(s),
            icon: const Icon(Icons.settings_outlined),
          ),
          const GlobalLanguageToggle(),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        backgroundColor: AppColors.primaryBlue,
        onPressed: () => _showBlockHolidayDialog(s),
        icon: const Icon(Icons.event_note, color: Colors.white),
        label: Text(s.t('block_holiday'), style: const TextStyle(color: Colors.white)),
      ),
      body: FutureBuilder<List<HolidayModel>>(
        future: _holidaysFuture,
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator());
          }
          if (snapshot.hasError) {
            return Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(ApiClient.extractErrorMessage(snapshot.error!)),
                    const SizedBox(height: 12),
                    ElevatedButton(onPressed: _reload, child: Text(s.t('retry'))),
                  ],
                ),
              ),
            );
          }

          final holidays = snapshot.data ?? [];
          final holidayByIso = <String, List<HolidayModel>>{};
          for (final h in holidays) {
            holidayByIso.putIfAbsent(h.holidayDate, () => []).add(h);
          }

          final daysInMonth = DateUtils.getDaysInMonth(_focusedMonth.year, _focusedMonth.month);
          final firstWeekday = DateTime(_focusedMonth.year, _focusedMonth.month, 1).weekday;
          final leadingBlanks = firstWeekday % 7;
          final totalCells = leadingBlanks + daysInMonth;

          return RefreshIndicator(
            onRefresh: () async => _reload(),
            child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 90),
              children: [
                Container(
                  margin: const EdgeInsets.only(bottom: 10),
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: AppColors.primaryBlue.withValues(alpha: 0.06),
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: AppColors.primaryBlue.withValues(alpha: 0.25)),
                  ),
                  child: Text(
                    s.t('weekly_off_note'),
                    style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: AppColors.darkText),
                  ),
                ),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Column(
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            IconButton(
                              onPressed: () => setState(() {
                                _focusedMonth = DateTime(_focusedMonth.year, _focusedMonth.month - 1, 1);
                              }),
                              icon: const Icon(Icons.chevron_left),
                            ),
                            Text(
                              DateFormat('MMMM yyyy').format(_focusedMonth),
                              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
                            ),
                            IconButton(
                              onPressed: () => setState(() {
                                _focusedMonth = DateTime(_focusedMonth.year, _focusedMonth.month + 1, 1);
                              }),
                              icon: const Icon(Icons.chevron_right),
                            ),
                          ],
                        ),
                        const SizedBox(height: 6),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceAround,
                          children: const ['S', 'M', 'T', 'W', 'T', 'F', 'S']
                              .map(
                                (d) => Expanded(
                                  child: Center(
                                    child: Text(
                                      d,
                                      style: const TextStyle(
                                        fontWeight: FontWeight.w700,
                                        color: AppColors.mutedText,
                                      ),
                                    ),
                                  ),
                                ),
                              )
                              .toList(),
                        ),
                        const SizedBox(height: 6),
                        GridView.builder(
                          shrinkWrap: true,
                          physics: const NeverScrollableScrollPhysics(),
                          gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                            crossAxisCount: 7,
                            mainAxisSpacing: 4,
                            crossAxisSpacing: 4,
                            childAspectRatio: 1.05,
                          ),
                          itemCount: totalCells,
                          itemBuilder: (context, idx) {
                            if (idx < leadingBlanks) return const SizedBox.shrink();
                            final dayNum = idx - leadingBlanks + 1;
                            final cellDate = DateTime(_focusedMonth.year, _focusedMonth.month, dayNum);
                            final iso = DateFormat('yyyy-MM-dd').format(cellDate);
                            final dayEntries = holidayByIso[iso] ?? const [];
                            final globalWorking = dayEntries.any((e) => e.vehicleId == null && e.isWorkingDayOverride);
                            final hasHoliday = dayEntries.any((e) => !e.isWorkingDayOverride);
                            final hasWorking = globalWorking || dayEntries.any((e) => e.isWorkingDayOverride);
                            final isWeeklyOff = _weeklyOffWeekdays.contains(cellDate.weekday % 7);
                            final isToday = iso == todayIso;

                            Color bg = Colors.transparent;
                            Color textColor = AppColors.darkText;
                            if (globalWorking) {
                              bg = AppColors.successGreen;
                              textColor = Colors.white;
                            } else if (hasHoliday) {
                              bg = AppColors.errorRed;
                              textColor = Colors.white;
                            } else if (hasWorking) {
                              bg = AppColors.successBg;
                            } else if (isWeeklyOff) {
                              bg = AppColors.backgroundGrey;
                            } else if (isToday) {
                              bg = AppColors.schoolYellow.withValues(alpha: 0.25);
                            }

                            return InkWell(
                              borderRadius: BorderRadius.circular(8),
                              onTap: () {
                                _showBlockHolidayDialog(
                                  s,
                                  initialDate: cellDate,
                                  initialDayType: isWeeklyOff && !hasWorking ? 'WORKING_DAY' : 'HOLIDAY',
                                );
                              },
                              child: Container(
                                decoration: BoxDecoration(
                                  color: bg,
                                  borderRadius: BorderRadius.circular(8),
                                  border: Border.all(
                                    color: isToday
                                        ? AppColors.primaryBlue
                                        : hasHoliday
                                            ? AppColors.errorRed
                                            : globalWorking
                                                ? AppColors.successGreen
                                                : AppColors.borderGrey,
                                    width: isToday ? 1.8 : 1,
                                  ),
                                ),
                                child: Center(
                                  child: Text(
                                    '$dayNum',
                                    style: TextStyle(
                                      fontSize: 13,
                                      fontWeight: hasHoliday || hasWorking || isToday ? FontWeight.w800 : FontWeight.w500,
                                      color: textColor,
                                    ),
                                  ),
                                ),
                              ),
                            );
                          },
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                Text(
                  s.t('upcoming_holidays'),
                  style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
                ),
                const SizedBox(height: 8),
                if (holidays.isEmpty)
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Text(s.t('no_holidays_blocked'), textAlign: TextAlign.center),
                    ),
                  )
                else
                  ...holidays.map(
                    (h) {
                      final isWorking = h.isWorkingDayOverride;
                      final badgeColor = isWorking ? AppColors.successGreen : AppColors.errorRed;
                      return Card(
                        color: h.holidayDate == todayIso && !isWorking
                            ? AppColors.errorBg
                            : isWorking
                                ? AppColors.successBg.withValues(alpha: 0.45)
                                : AppColors.surfaceWhite,
                        margin: const EdgeInsets.only(bottom: 8),
                        child: ListTile(
                          leading: CircleAvatar(
                            backgroundColor: isWorking ? AppColors.successBg : AppColors.errorBg,
                            child: Icon(
                              isWorking ? Icons.check_circle_outline : Icons.event_busy,
                              color: badgeColor,
                            ),
                          ),
                          title: Row(
                            children: [
                              Expanded(
                                child: Text(
                                  h.localizedTitle(lang),
                                  style: const TextStyle(fontWeight: FontWeight.w800),
                                ),
                              ),
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                decoration: BoxDecoration(
                                  color: badgeColor,
                                  borderRadius: BorderRadius.circular(6),
                                ),
                                child: Text(
                                  isWorking ? s.t('working_day_tag') : s.t('holiday_tag'),
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontSize: 9,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                              ),
                            ],
                          ),
                          subtitle: Text(
                            '${h.holidayDateDisplay} • ${h.holidayCategory}'
                            '${h.vehicleName != null ? ' • ${h.vehicleName}' : ''}'
                            '${h.reason != null && h.reason!.isNotEmpty ? '\n${h.reason}' : ''}',
                          ),
                          isThreeLine: h.reason != null && h.reason!.isNotEmpty,
                          trailing: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              IconButton(
                                tooltip: isWorking ? 'Switch to Holiday' : 'Switch to Working Day',
                                icon: Icon(Icons.swap_horiz, color: AppColors.primaryBlue),
                                onPressed: () => _toggleDayType(h),
                              ),
                              IconButton(
                                tooltip: s.t('unblock_holiday'),
                                icon: const Icon(Icons.delete_outline, color: AppColors.errorRed),
                                onPressed: () => _unblockHoliday(h, lang),
                              ),
                            ],
                          ),
                        ),
                      );
                    },
                  ),
              ],
            ),
          );
        },
      ),
    );
  }
}
