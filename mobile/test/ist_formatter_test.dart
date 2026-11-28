import 'package:flutter_test/flutter_test.dart';
import 'package:anshul_drive_app/core/utils/ist_formatter.dart';

void main() {
  test('formats DD-MM-YYYY and INR currency cleanly', () {
    final dt = DateTime(2026, 11, 28, 13, 45);
    expect(IstFormatter.formatDate(dt), '28-11-2026');
    expect(IstFormatter.formatTime(dt), '01:45 PM');
    expect(IstFormatter.formatInr(3847.5), contains('3,847.50'));
  });
}
