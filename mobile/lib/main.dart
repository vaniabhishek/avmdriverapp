import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'core/config/app_config.dart';
import 'core/constants/app_theme.dart';
import 'core/network/api_client.dart';
import 'features/driver_fuel/data/fleet_repository.dart';
import 'features/splash/splash_screen.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await ApiClient.initBaseUrl();
  runApp(const ProviderScope(child: AnshulDriveApp()));
}

class AnshulDriveApp extends ConsumerStatefulWidget {
  const AnshulDriveApp({super.key});

  @override
  ConsumerState<AnshulDriveApp> createState() => _AnshulDriveAppState();
}

class _AnshulDriveAppState extends ConsumerState<AnshulDriveApp> {
  @override
  void initState() {
    super.initState();
    Connectivity().onConnectivityChanged.listen((results) {
      final hasNetwork = results.any((r) => r != ConnectivityResult.none);
      if (hasNetwork) {
        ref.read(fleetRepositoryProvider).syncPendingQueue().then((_) {
          ref.invalidate(pendingQueueCountProvider);
        }).catchError((_) {});
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: AppConfig.appTitle,
      debugShowCheckedModeBanner: false,
      theme: AppTheme.lightTheme(),
      home: const SplashScreen(),
    );
  }
}
