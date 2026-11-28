import 'dart:convert';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import '../network/api_client.dart';
import '../storage/local_db.dart';
import '../storage/secure_storage.dart';

@pragma('vm:entry-point')
Future<void> firebaseMessagingBackgroundHandler(RemoteMessage message) async {
  try {
    await Firebase.initializeApp();
  } catch (_) {}
}

class NotificationService {
  NotificationService._();

  static final FlutterLocalNotificationsPlugin _localNotifications =
      FlutterLocalNotificationsPlugin();

  static final GlobalKey<NavigatorState> navigatorKey = GlobalKey<NavigatorState>();
  static bool _initialized = false;
  static bool _firebaseReady = false;
  static String? _currentFcmToken;
  static void Function(String fuelRecordId)? onOpenFuelRecord;

  static Future<void> initialize() async {
    if (_initialized) return;
    _initialized = true;

    const androidInit = AndroidInitializationSettings('ic_stat_notify');
    const initSettings = InitializationSettings(android: androidInit);

    await _localNotifications.initialize(
      initSettings,
      onDidReceiveNotificationResponse: (details) {
        if (details.payload == null) return;
        try {
          final map = jsonDecode(details.payload!) as Map<String, dynamic>;
          final recordId = map['fuelRecordId'] as String?;
          if (recordId != null && recordId.isNotEmpty) {
            onOpenFuelRecord?.call(recordId);
          }
        } catch (_) {}
      },
    );

    final androidPlugin =
        _localNotifications.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
    if (androidPlugin != null) {
      await androidPlugin.createNotificationChannel(
        const AndroidNotificationChannel(
          'fuel_entries_channel',
          'Fuel Entries',
          description: 'Real-time notifications for driver fuel entries',
          importance: Importance.high,
        ),
      );
      await androidPlugin.createNotificationChannel(
        const AndroidNotificationChannel(
          'anomaly_alerts_channel',
          'Fuel Anomaly Alerts',
          description: 'Warnings for flagged fuel entries requiring review',
          importance: Importance.max,
        ),
      );
    }

    try {
      await Firebase.initializeApp();
      _firebaseReady = true;
      FirebaseMessaging.onBackgroundMessage(firebaseMessagingBackgroundHandler);

      FirebaseMessaging.onMessage.listen((message) async {
        final adminToken = await SecureSessionStorage.getAdminToken();
        if (adminToken == null || adminToken.isEmpty) return;

        final notif = message.notification;
        if (notif == null) return;
        final isAnomaly = message.data['notificationType'] == 'ANOMALY_ALERT';

        await _localNotifications.show(
          message.hashCode,
          notif.title,
          notif.body,
          NotificationDetails(
            android: AndroidNotificationDetails(
              isAnomaly ? 'anomaly_alerts_channel' : 'fuel_entries_channel',
              isAnomaly ? 'Fuel Anomaly Alerts' : 'Fuel Entries',
              importance: Importance.max,
              priority: Priority.high,
              icon: 'ic_stat_notify',
              largeIcon: const DrawableResourceAndroidBitmap('@drawable/ic_launcher_foreground'),
            ),
          ),
          payload: jsonEncode(message.data),
        );
      });

      FirebaseMessaging.onMessageOpenedApp.listen((message) {
        final recordId = message.data['fuelRecordId'] as String?;
        if (recordId != null && recordId.isNotEmpty) {
          onOpenFuelRecord?.call(recordId);
        }
      });

      final initialMsg = await FirebaseMessaging.instance.getInitialMessage();
      final initialRecordId = initialMsg?.data['fuelRecordId'] as String?;
      if (initialRecordId != null && initialRecordId.isNotEmpty) {
        Future<void>.delayed(const Duration(milliseconds: 500), () {
          onOpenFuelRecord?.call(initialRecordId);
        });
      }

      FirebaseMessaging.instance.onTokenRefresh.listen((newToken) async {
        _currentFcmToken = newToken;
        final adminToken = await SecureSessionStorage.getAdminToken();
        if (adminToken != null && adminToken.isNotEmpty) {
          await registerCurrentAdminDevice();
        }
      });
    } catch (_) {
      // Firebase google-services.json not configured yet; in-app Notification Centre still operates normally.
      _firebaseReady = false;
    }
  }

  static Future<void> registerCurrentAdminDevice() async {
    if (!_firebaseReady) return;
    try {
      await FirebaseMessaging.instance.requestPermission(
        alert: true,
        badge: true,
        sound: true,
      );
      final fcmToken = await FirebaseMessaging.instance.getToken();
      if (fcmToken == null || fcmToken.isEmpty) return;
      _currentFcmToken = fcmToken;
      final lang = await LocalAppDatabase.loadLanguageCode();

      await ApiClient.dio.post<void>(
        '/notifications/register-token',
        data: {
          'fcmToken': fcmToken,
          'platform': 'android',
          'preferredLanguage': lang,
        },
      );
    } catch (_) {}
  }

  static Future<void> unregisterOnLogout() async {
    if (_currentFcmToken == null) return;
    try {
      await ApiClient.dio.post<void>(
        '/notifications/unregister-token',
        data: {'fcmToken': _currentFcmToken},
      );
    } catch (_) {}
  }
}
