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

  @override
  void initState() {
    super.initState();
    final now = IstFormatter.nowIst();
    _focusedMonth = DateTime(now.year, now.month, 1);
    _holidaysFuture = _fetchHolidays();
  }

  Future<List<HolidayModel>> _fetchHolidays() async {
    final res = await ApiClient.dio.get<Map<String, dynamic>>('/holidays');
    final raw = (res.data?['data'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>();
    return raw.map(HolidayModel.fromJson).toList();
  }

  void _reload() {
    ref.invalidate(bootstrapProvider);
    setState(() => _holidaysFuture = _fetchHolidays());
  }

  Future<void> _showBlockHolidayDialog(AppStrings s, {DateTime? initialDate}) async {
    DateTime fromDate = initialDate ?? IstFormatter.nowIst();
    DateTime toDate = fromDate;
    final titleCtrl = TextEditingController();
    final titleHiCtrl = TextEditingController();
    final reasonCtrl = TextEditingController();
    bool saving = false;

    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlgState) => AlertDialog(
          title: Text(s.t('block_holiday')),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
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
                            lastDate: fromDate.add(const Duration(days: 30)),
                          );
                          if (picked != null) setDlgState(() => toDate = picked);
                        },
                  label: Text('${s.t('to_date')}: ${IstFormatter.formatDate(toDate)}'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: titleCtrl,
                  decoration: InputDecoration(
                    labelText: s.t('holiday_title_label'),
                    hintText: 'e.g. Republic Day / Diwali',
                  ),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: titleHiCtrl,
                  decoration: InputDecoration(
                    labelText: s.t('holiday_title_hi_label'),
                    hintText: 'उदा. गणतंत्र दिवस / दीपावली',
                  ),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: reasonCtrl,
                  maxLines: 2,
                  decoration: InputDecoration(labelText: s.t('holiday_reason_label')),
                ),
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
                        DateTime cursor = DateTime(fromDate.year, fromDate.month, fromDate.day);
                        final end = DateTime(toDate.year, toDate.month, toDate.day);
                        while (!cursor.isAfter(end)) {
                          await ApiClient.dio.post<void>('/holidays', data: {
                            'holidayDate': DateFormat('yyyy-MM-dd').format(cursor),
                            'title': title,
                            if (titleHiCtrl.text.trim().isNotEmpty) 'titleHi': titleHiCtrl.text.trim(),
                            if (reasonCtrl.text.trim().isNotEmpty) 'reason': reasonCtrl.text.trim(),
                          });
                          cursor = cursor.add(const Duration(days: 1));
                        }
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
                  : Text(s.t('block_holiday')),
            ),
          ],
        ),
      ),
    );

    if (saved == true && mounted) {
      _reload();
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('${s.t('block_holiday')}: OK'), backgroundColor: AppColors.successGreen),
      );
    }
  }

  Future<void> _unblockHoliday(HolidayModel holiday, String lang) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Unblock Holiday?'),
        content: Text('${holiday.localizedTitle(lang)} (${holiday.holidayDateDisplay})'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: AppColors.errorRed),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Unblock'),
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
        actions: const [GlobalLanguageToggle()],
      ),
      floatingActionButton: FloatingActionButton.extended(
        backgroundColor: AppColors.primaryBlue,
        onPressed: () => _showBlockHolidayDialog(s),
        icon: const Icon(Icons.event_busy, color: Colors.white),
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
          final holidayByIso = <String, HolidayModel>{
            for (final h in holidays) h.holidayDate: h,
          };

          final daysInMonth = DateUtils.getDaysInMonth(_focusedMonth.year, _focusedMonth.month);
          final firstWeekday = DateTime(_focusedMonth.year, _focusedMonth.month, 1).weekday; // 1=Mon..7=Sun
          final leadingBlanks = firstWeekday % 7; // Sun=0, Mon=1..Sat=6
          final totalCells = leadingBlanks + daysInMonth;

          return RefreshIndicator(
            onRefresh: () async => _reload(),
            child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 90),
              children: [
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
                            final holiday = holidayByIso[iso];
                            final isToday = iso == todayIso;

                            return InkWell(
                              borderRadius: BorderRadius.circular(8),
                              onTap: () {
                                if (holiday != null) {
                                  _unblockHoliday(holiday, lang);
                                } else {
                                  _showBlockHolidayDialog(s, initialDate: cellDate);
                                }
                              },
                              child: Container(
                                decoration: BoxDecoration(
                                  color: holiday != null
                                      ? AppColors.errorRed
                                      : isToday
                                          ? AppColors.schoolYellow.withValues(alpha: 0.25)
                                          : Colors.transparent,
                                  borderRadius: BorderRadius.circular(8),
                                  border: Border.all(
                                    color: isToday
                                        ? AppColors.primaryBlue
                                        : holiday != null
                                            ? AppColors.errorRed
                                            : AppColors.borderGrey,
                                    width: isToday ? 1.8 : 1,
                                  ),
                                ),
                                child: Center(
                                  child: Text(
                                    '$dayNum',
                                    style: TextStyle(
                                      fontSize: 13,
                                      fontWeight: holiday != null || isToday ? FontWeight.w800 : FontWeight.w500,
                                      color: holiday != null ? Colors.white : AppColors.darkText,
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
                    (h) => Card(
                      color: h.holidayDate == todayIso ? AppColors.errorBg : AppColors.surfaceWhite,
                      margin: const EdgeInsets.only(bottom: 8),
                      child: ListTile(
                        leading: const CircleAvatar(
                          backgroundColor: AppColors.errorBg,
                          child: Icon(Icons.event_busy, color: AppColors.errorRed),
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
                                color: AppColors.errorRed,
                                borderRadius: BorderRadius.circular(6),
                              ),
                              child: Text(
                                s.t('holiday_tag'),
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 10,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                            ),
                          ],
                        ),
                        subtitle: Text(
                          '${h.holidayDateDisplay}${h.reason != null && h.reason!.isNotEmpty ? ' • ${h.reason}' : ''}',
                        ),
                        trailing: IconButton(
                          tooltip: s.t('unblock_holiday'),
                          icon: const Icon(Icons.delete_outline, color: AppColors.errorRed),
                          onPressed: () => _unblockHoliday(h, lang),
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          );
        },
      ),
    );
  }
}
