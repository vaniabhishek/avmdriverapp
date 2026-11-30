import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:anshul_drive_app/core/localization/app_strings.dart';
import 'package:anshul_drive_app/core/widgets/gap_breakdown_dialog.dart';
import 'package:anshul_drive_app/features/auth/app_pin_gate_screen.dart';

void main() {
  test('AppStrings provides exact Hindi and English driver translations', () {
    const en = AppStrings('en');
    const hi = AppStrings('hi');

    expect(en.t('fuel_entry'), 'Fuel Entry');
    expect(hi.t('fuel_entry'), 'ईंधन एंट्री');
    expect(en.t('working_day_gap'), 'Working Day Gap');
    expect(hi.t('working_day_gap'), 'कार्य दिवसों का अंतराल');
    expect(hi.t('previous_reading'), 'पिछली मीटर रीडिंग');
    expect(hi.t('current_reading'), 'वर्तमान मीटर रीडिंग');
    expect(hi.t('submit_entry'), 'एंट्री जमा करें');
    expect(hi.t('entry_successful'), 'एंट्री सफलतापूर्वक दर्ज हुई');
  });

  testWidgets('GapBreakdownDialog displays Sunday & holiday deductions cleanly', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Builder(
            builder: (context) => ElevatedButton(
              onPressed: () => showGapBreakdownDialog(context, const AppStrings('en'), {
                'previousDateDisplay': '20-11-2026',
                'currentDateDisplay': '26-11-2026',
                'totalCalendarDays': 6,
                'sundaysCount': 1,
                'otherHolidaysCount': 1,
                'uniqueNonWorkingDays': 2,
                'workingDayGap': 4,
                'excludedDates': [
                  {'dateDisplay': '22-11-2026', 'reason': 'Sunday'},
                  {'dateDisplay': '23-11-2026', 'reason': 'trip'},
                ],
              }),
              child: const Text('Open Gap'),
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.text('Open Gap'));
    await tester.pumpAndSettle();
    expect(find.text('Working Day Gap Breakdown'), findsOneWidget);
    expect(find.text('4 Days'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('GlobalLanguageToggle switches between EN and हिंदी cleanly on small width', (tester) async {
    await tester.pumpWidget(
      const ProviderScope(
        child: MaterialApp(
          home: Scaffold(
            body: SizedBox(
              width: 320,
              child: Row(
                children: [
                  Expanded(child: Text('Anshul – Drive App', overflow: TextOverflow.ellipsis)),
                  GlobalLanguageToggle(),
                ],
              ),
            ),
          ),
        ),
      ),
    );

    expect(find.text('EN'), findsOneWidget);
    expect(find.text('हिंदी'), findsOneWidget);

    await tester.tap(find.text('हिंदी'));
    await tester.pump();
    expect(tester.takeException(), isNull);
  });

  testWidgets('AppPinGateScreen renders School PIN prompt and Admin Office contact info', (tester) async {
    await tester.pumpWidget(
      const ProviderScope(
        child: MaterialApp(home: AppPinGateScreen()),
      ),
    );
    expect(find.text('School App Access PIN'), findsOneWidget);
    expect(
      find.text('If you need a PIN, please contact the School Admin Office (anshulbhabra@gmail.com).'),
      findsOneWidget,
    );
    expect(tester.takeException(), isNull);
  });
}
