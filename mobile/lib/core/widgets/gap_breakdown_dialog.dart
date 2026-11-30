import 'package:flutter/material.dart';
import '../constants/app_colors.dart';
import '../localization/app_strings.dart';

Future<void> showGapBreakdownDialog(
  BuildContext context,
  AppStrings s,
  Map<String, dynamic> breakdown,
) {
  final excluded = (breakdown['excludedDates'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>();
  final gap = breakdown['workingDayGap'] ?? 0;

  return showDialog<void>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(
        s.t('gap_breakdown_title'),
        style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
      ),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _BreakdownRow(
              label: s.t('previous_fuel_entry'),
              value: '${breakdown['previousDateDisplay'] ?? '-'}',
            ),
            _BreakdownRow(
              label: s.t('current_fuel_entry'),
              value: '${breakdown['currentDateDisplay'] ?? '-'}',
            ),
            const Divider(height: 16),
            _BreakdownRow(
              label: s.t('total_calendar_days'),
              value: '${breakdown['totalCalendarDays'] ?? 0}',
            ),
            _BreakdownRow(
              label: s.t('sundays_label'),
              value: '${breakdown['sundaysCount'] ?? 0}',
            ),
            _BreakdownRow(
              label: s.t('other_holidays_label'),
              value: '${breakdown['otherHolidaysCount'] ?? 0}',
            ),
            _BreakdownRow(
              label: s.t('total_unique_non_working'),
              value: '${breakdown['uniqueNonWorkingDays'] ?? 0}',
              bold: true,
            ),
            const Divider(height: 16),
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: AppColors.primaryBlue.withValues(alpha: 0.08),
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: AppColors.primaryBlue.withValues(alpha: 0.3)),
              ),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                    child: Text(
                      s.t('actual_working_day_gap'),
                      style: const TextStyle(
                        fontWeight: FontWeight.w800,
                        color: AppColors.primaryBlue,
                      ),
                    ),
                  ),
                  Text(
                    '$gap ${s.t('days_unit')}',
                    style: const TextStyle(
                      fontWeight: FontWeight.w800,
                      fontSize: 15,
                      color: AppColors.primaryBlue,
                    ),
                  ),
                ],
              ),
            ),
            if (excluded.isNotEmpty) ...[
              const SizedBox(height: 12),
              Text(
                s.t('excluded_dates_list'),
                style: const TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                  color: AppColors.mutedText,
                ),
              ),
              const SizedBox(height: 4),
              ...excluded.map(
                (item) => Padding(
                  padding: const EdgeInsets.symmetric(vertical: 2),
                  child: Text(
                    '• ${item['dateDisplay']} — ${item['reason']}',
                    style: const TextStyle(fontSize: 12, color: AppColors.darkText),
                  ),
                ),
              ),
            ],
          ],
        ),
      ),
      actions: [
        ElevatedButton(
          onPressed: () => Navigator.pop(ctx),
          child: const Text('OK'),
        ),
      ],
    ),
  );
}

class _BreakdownRow extends StatelessWidget {
  final String label;
  final String value;
  final bool bold;

  const _BreakdownRow({
    required this.label,
    required this.value,
    this.bold = false,
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Expanded(
            child: Text(
              label,
              style: TextStyle(
                fontSize: 13,
                fontWeight: bold ? FontWeight.w700 : FontWeight.w500,
                color: AppColors.darkText,
              ),
            ),
          ),
          Text(
            value,
            style: TextStyle(
              fontSize: 13,
              fontWeight: bold ? FontWeight.w800 : FontWeight.w600,
              color: AppColors.darkText,
            ),
          ),
        ],
      ),
    );
  }
}
