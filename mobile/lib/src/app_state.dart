import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'api_client.dart';
import 'teacher/changes_page.dart' show ChangeRequest;
import 'teacher/models.dart';

enum SessionStatus { loading, anonymous, ready }

class AppState extends ChangeNotifier {
  AppState(this.api, {DateTime Function()? clock})
    : now = clock ?? DateTime.now;
  final ApiClient api;
  final DateTime Function() now;
  final _rosters = <String, Map<String, dynamic>>{};
  SessionStatus status = SessionStatus.loading;
  Map<String, dynamic>? me;
  Map<String, dynamic>? profile;
  List<Map<String, dynamic>> courses = const [];
  Map<String, dynamic>? availability;

  /// Demandes de changement de l'enseignant, les plus récentes d'abord.
  List<ChangeRequest> changes = const [];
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
  }) => run(() async {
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
    final today = now();
    final values = await Future.wait([
      api.get('me'),
      api.get('me/profile'),
      api.get(
        // large fenêtre : la numérotation « séance n / N » porte sur le planning publié
        'timetable?from=${date(today.subtract(const Duration(days: 180)))}&to=${date(today.add(const Duration(days: 365)))}',
      ),
      api.get('me/availability'),
    ]);
    me = Map<String, dynamic>.from(values[0] as Map);
    profile = Map<String, dynamic>.from(values[1] as Map);
    courses = (values[2] as List)
        .map((x) => Map<String, dynamic>.from(x as Map))
        .toList();
    availability = Map<String, dynamic>.from(values[3] as Map);
    _rosters.clear();
    try {
      if (canAskChange) await loadChanges();
    } on ApiException {
      // le planning reste utilisable ; l'écran des demandes dira l'erreur
    }
    notifyListeners();
  }

  bool get canAskChange =>
      (me?['permissions'] as Map?)?.containsKey('changes.request') ?? false;

  Future<void> loadChanges() async {
    final all = await api.get('change-requests') as List;
    changes = [
      for (final x in all.cast<Map>())
        if (x['mine'] == true)
          ChangeRequest.fromJson(Map<String, dynamic>.from(x)),
    ];
    notifyListeners();
  }

  /// Demande encore ouverte pour une séance.
  ChangeRequest? openChange(String sessionId) =>
      changes.where((c) => c.sessionId == sessionId && !c.closed).firstOrNull;

  Future<Map<String, dynamic>> changeOptions(
    String sessionId,
    DateTime from,
  ) async => Map<String, dynamic>.from(
    await api.get('sessions/$sessionId/change-options?from=${date(from)}')
        as Map,
  );

  /// Ne rend la main qu'après confirmation du serveur.
  Future<void> askChange(Map<String, Object?> body) async =>
      _put(await api.post('change-requests', body));
  Future<void> withdrawChange(String id) async =>
      _put(await api.post('change-requests/$id/withdraw', const {}));

  void _put(Object? json) {
    final c = ChangeRequest.fromJson(Map<String, dynamic>.from(json as Map));
    final known = changes.any((x) => x.id == c.id);
    changes = known
        ? [for (final x in changes) x.id == c.id ? c : x]
        : [c, ...changes];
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

  List<Session> get sessions =>
      courses.map(Session.fromJson).toList()
        ..sort((a, b) => a.start.compareTo(b.start));

  Future<Map<String, dynamic>> attendance(
    String id, {
    bool fresh = false,
  }) async {
    final cached = _rosters[id];
    if (cached != null && !fresh) return cached;
    return _rosters[id] = Map<String, dynamic>.from(
      await api.get('occurrences/$id/attendance') as Map,
    );
  }

  /// Ne rend la main qu'après confirmation du serveur.
  Future<void> saveAttendance(
    String id,
    List<Map<String, dynamic>> rows,
  ) async {
    _rosters[id] = Map<String, dynamic>.from(
      await api.put('occurrences/$id/attendance', rows) as Map,
    );
    await saveDraft(id, null);
    notifyListeners();
  }

  String _draftKey(String id) => 'draft:${me?['id']}:$id';

  Future<Map<String, String>?> readDraft(String id) async {
    final raw = await api.readLocal(_draftKey(id));
    return raw == null
        ? null
        : Map<String, String>.from(jsonDecode(raw) as Map);
  }

  Future<void> saveDraft(String id, Map<String, String>? marks) =>
      api.writeLocal(_draftKey(id), marks == null ? null : jsonEncode(marks));
  Future<void> logout() async {
    await api.logout();
    status = SessionStatus.anonymous;
    me = profile = availability = null;
    courses = const [];
    changes = const [];
    _rosters.clear();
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
