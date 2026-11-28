class AppConfig {
  AppConfig._();

  /// Passed at build/run time via:
  /// flutter build apk --dart-define=API_BASE_URL=https://avmdriverapp.onrender.com/api/v1
  static const String apiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'https://avmdriverapp.onrender.com/api/v1',
  );

  static const String schoolName = 'Anshul Vidhya Mandir Higher Secondary School';
  static const String schoolShortName = 'Anshul Vidhya Mandir';
  static const String schoolLocation = 'C.S. Azad Nagar, Bhabra, Dist. Alirajpur (M.P.)';
  static const String schoolMedium = 'English Medium';
  static const String schoolTagline = 'Learn | Lead | Shine';
  static const String appTitle = 'Anshul – Drive App';
  static const String logoAssetPath = 'assets/images/school_logo.jpg';
}
