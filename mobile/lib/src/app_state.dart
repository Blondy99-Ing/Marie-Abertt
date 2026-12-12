import 'package:flutter/foundation.dart';
import 'api_client.dart';

enum SessionStatus { loading, anonymous, ready }

class AppState extends ChangeNotifier {
  AppState(this.api);
  final ApiClient api;
  SessionStatus status = SessionStatus.loading;
  Map<String, dynamic>? me;
  Map<String, dynamic>? profile;
  List<Map<String, dynamic>> courses = const [];
  Map<String, dynamic>? availability;
  String? error;
  bool busy = false;

  Future<void> initialize() async {
    if (!await api.restore()) {
      status = SessionStatus.anonymous;
      notifyListeners();
      return;
    }
    try {
      await refresh();
      status = SessionStatus.ready;
    } catch (_) {
      await api.logout();
      status = SessionStatus.anonymous;
    }
    notifyListeners();
  }

  Future<void> login(
    String url,
    String identifier,
    String password, {
    bool remember = true,
  }) =>
      run(() async {
        await api.login(url, identifier, password, remember: remember);
        await refresh();
        if (me?['teacher'] == null)
          throw const ApiException(
            'Ce compte n’est lié à aucun profil enseignant.',
            code: 'no_teacher',
          );
        status = SessionStatus.ready;
      });

  Future<void> refresh() async {
    final now = DateTime.now();
    final values = await Future.wait([
      api.get('me'),
      api.get('me/profile'),
      api.get(
        'timetable?from=${date(now.subtract(const Duration(days: 1)))}&to=${date(now.add(const Duration(days: 14)))}',
      ),
      api.get('me/availability'),
    ]);
    me = Map<String, dynamic>.from(values[0] as Map);
    profile = Map<String, dynamic>.from(values[1] as Map);
    courses = (values[2] as List)
        .map((x) => Map<String, dynamic>.from(x as Map))
        .toList();
    availability = Map<String, dynamic>.from(values[3] as Map);
    notifyListeners();
  }

  Future<void> saveAvailability(Map<String, int> choices) => run(() async {
    final slots = ((availability?['slots'] as List?) ?? const []).cast<Map>();
    final selected = slots
        .where((s) => (choices[s['id'].toString()] ?? 0) > 0)
        .toList();
    availability = Map<String, dynamic>.from(
      await api.put('me/availability', {
            'valid_from': date(DateTime.now()),
            'available': selected
                .map(
                  (s) => {
                    'weekday': s['weekday'],
                    'start': hm(s['start']),
                    'end': hm(s['end']),
                  },
                )
                .toList(),
            'preferences': selected
                .where((s) => choices[s['id'].toString()] == 2)
                .map(
                  (s) => {
                    'weekday': s['weekday'],
                    'start': hm(s['start']),
                    'end': hm(s['end']),
                    'weight': 5,
                  },
                )
                .toList(),
          })
          as Map,
    );
  });

  Future<Map<String, dynamic>> attendance(String id) async =>
      Map<String, dynamic>.from(
        await api.get('occurrences/$id/attendance') as Map,
      );
  Future<void> saveAttendance(String id, List<Map<String, dynamic>> rows) =>
      run(() async {
        await api.put('occurrences/$id/attendance', rows);
      });
  Future<void> logout() async {
    await api.logout();
    status = SessionStatus.anonymous;
    me = profile = availability = null;
    courses = const [];
    notifyListeners();
  }

  Future<void> run(Future<void> Function() operation) async {
    busy = true;
    error = null;
    notifyListeners();
    try {
      await operation();
    } on ApiException catch (e) {
      error = e.message;
      rethrow;
    } finally {
      busy = false;
      notifyListeners();
    }
  }

  static String date(DateTime d) =>
      '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
  static String hm(Object? v) => v.toString().substring(0, 5);
}
