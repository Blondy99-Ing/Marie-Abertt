/* Alertes reçues application fermée, relayées par Firebase Cloud Messaging. */
import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';

abstract class Push {
  /// Identifiant de ce téléphone, à confier au serveur EduPlan.
  void Function(String id)? onId;

  /// Alerte reçue application ouverte : Android ne l'affiche pas.
  void Function()? onArrival;

  /// Alerte touchée, y compris celle qui a lancé l'application.
  void Function(Map<String, dynamic> alert)? onOpened;

  /// Faux si l'application est construite sans configuration Firebase.
  Future<bool> start();
  Future<bool> allowed({required bool ask});
  Future<void> register();
  Future<void> unregister();
}

class FirebasePush extends Push {
  Future<bool>? _started;

  @override
  Future<bool> start() => _started ??= _start();

  Future<bool> _start() async {
    try {
      await Firebase.initializeApp();
    } catch (_) {
      return false;
    }
    final messaging = FirebaseMessaging.instance;
    messaging.onRegistered.listen((id) => onId?.call(id));
    FirebaseMessaging.onMessage.listen((_) => onArrival?.call());
    FirebaseMessaging.onMessageOpenedApp.listen((m) => onOpened?.call(m.data));
    final first = await messaging.getInitialMessage();
    if (first != null) onOpened?.call(first.data);
    return true;
  }

  static bool _yes(NotificationSettings s) =>
      s.authorizationStatus == AuthorizationStatus.authorized;

  @override
  Future<bool> allowed({required bool ask}) async => _yes(
    ask
        ? await FirebaseMessaging.instance.requestPermission()
        : await FirebaseMessaging.instance.getNotificationSettings(),
  );

  @override
  Future<void> register() => FirebaseMessaging.instance.register();
  @override
  Future<void> unregister() => FirebaseMessaging.instance.unregister();
}
