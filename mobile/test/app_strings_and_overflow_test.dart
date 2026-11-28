import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:anshul_drive_app/core/localization/app_strings.dart';

void main() {
  test('AppStrings provides exact Hindi and English driver translations', () {
    const en = AppStrings('en');
    const hi = AppStrings('hi');

    expect(en.t('fuel_entry'), 'Fuel Entry');
    expect(hi.t('fuel_entry'), 'ईंधन एंट्री');
    expect(hi.t('previous_reading'), 'पिछली मीटर रीडिंग');
    expect(hi.t('current_reading'), 'वर्तमान मीटर रीडिंग');
    expect(hi.t('submit_entry'), 'एंट्री जमा करें');
    expect(hi.t('entry_successful'), 'एंट्री सफलतापूर्वक दर्ज हुई');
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
}
