import 'package:intl/intl.dart';

class IstFormatter {
  IstFormatter._();

  static const Duration _istOffset = Duration(hours: 5, minutes: 30);

  static DateTime nowIst() {
    return DateTime.now().toUtc().add(_istOffset);
  }

  static String formatDate(DateTime dateTime) {
    return DateFormat('dd-MM-yyyy').format(dateTime);
  }

  static String formatTime(DateTime dateTime) {
    return DateFormat('hh:mm a').format(dateTime);
  }

  static String formatInr(num amount) {
    final formatter = NumberFormat.currency(
      locale: 'en_IN',
      symbol: '₹',
      decimalDigits: 2,
    );
    return formatter.format(amount);
  }
}
