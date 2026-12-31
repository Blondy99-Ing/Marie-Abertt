import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'api_client.dart';
import 'push.dart';
import 'teacher/changes_page.dart' show ChangeRequest;
import 'teacher/messages_page.dart' show Conversation;
import 'teacher/models.dart';

enum SessionStatus { loading, anonymous, ready }

class AppState extends ChangeNotifier {
  AppState(this.api, {DateTime Function()? clock, this.push})
    : now = clock ?? DateTime.now {
    api.onExpired = _expire;
    push
      ?..onId = _announce
      ..onArrival = pulse
      ..onOpened = _openAlert;
  }
  final ApiClient api;

  /// Alertes reçues application fermée ; absent des tests qui n'en parlent pas.
  final Push? push;
  final DateTime Function() now;
  final _rosters = <String, Map<String, dynamic>>{};
  SessionStatus status = SessionStatus.loading;
  Map<String, dynamic>? me;
  Map<String, dynamic>? profile;
  List<Map<String, dynamic>> courses = const [];
  Map<String, dynamic>? availability;

  /// Heures par période et par matière ; null tant que rien n'est lu.
  List<Map<String, dynamic>>? hours;

  /// Absences déclarées, telles que rendues par le serveur.
  List<Map<String, dynamic>> absences = const [];

  /// Fils de discussion, le plus récent d'abord.
  List<Conversation> conversations = const [];
  int unreadNotifications = 0, unreadMessages = 0;

  /// Le serveur ne répond pas : on montre ce qui a été lu à [syncedAt].
  bool offline = false;
  DateTime? syncedAt;

  /// Demandes de changement de l'enseignant, les plus récentes d'abord.
  List<ChangeRequest> changes = const [];
  String? error;
  bool busy = false;

  /// Au démarrage, attente du serveur avant de montrer la copie du téléphone.
  static const grace = Duration(seconds: 3);

  Future<void> initialize() async {
    await _initialize();
    await _alerts();
  }

  Future<void> _initialize() async {
    if (!await api.restore()) {
      status = SessionStatus.anonymous;
      notifyListeners();
      return;
    }
    try {
      final fresh = refresh();
      await fresh.timeout(
        grace,
        onTimeout: () async {
          // réseau lent ou absent : le planning gardé s'affiche sans attendre
          if (await _restoreCache()) {
            status = SessionStatus.ready;
            notifyListeners();
          }
          await fresh;
        },
      );
      status = SessionStatus.ready;
    } on ApiException catch (e) {
      if (!e.unreachable) {
        await logout(e.status == 401 ? e.message : null);
        return;
      }
      if (await _restoreCache()) {
        status = SessionStatus.ready;
      } else {
        error = e.message;
        status = SessionStatus.anonymous;
      }
    } catch (_) {
      await logout();
      return;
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
    unawaited(_alerts());
  });

  // ── alertes, application fermée ────────────────────────────────
  static const _idKey = 'push_id';

  /// Vrai : ce téléphone est prévenu. Faux : Android bloque les notifications.
  /// Null : alertes indisponibles ici, ou session non gardée.
  bool? alerts;

  /// Alerte touchée, à ouvrir dès que l'accueil est affiché.
  Map<String, dynamic>? opened;

  Future<void> _alerts({bool ask = true}) async {
    final push = this.push;
    if (push == null) return;
    try {
      // toujours démarré : une alerte a pu ouvrir l'application
      if (!await push.start() ||
          !api.remember ||
          status != SessionStatus.ready) {
        return;
      }
      alerts = await push.allowed(ask: ask);
      notifyListeners();
      if (alerts != true) return;
      if (await api.readLocal(_idKey) case final known?) await _announce(known);
      await push.register();
    } catch (_) {
      // sans les services Google : l'application marche, sans alertes
      alerts = null;
      notifyListeners();
    }
  }

  /// Au retour dans l'application : l'autorisation a pu être donnée entre-temps.
  Future<void> recheckAlerts() async {
    if (alerts == false) await _alerts(ask: false);
  }

  Future<void> _announce(String id) async {
    await api.writeLocal(_idKey, id);
    if (status == SessionStatus.ready) {
      await _quiet(() => api.put('me/devices/$id', const {}));
    }
  }

  void _openAlert(Map<String, dynamic> alert) {
    opened = alert;
    notifyListeners();
  }

  /// Déconnexion voulue : ce téléphone n'est plus prévenu. Une session qui
  /// expire, elle, laisse les alertes arriver.
  Future<void> signOut() async {
    final id = await api.readLocal(_idKey);
    if (id != null) {
      await Future.wait([
        _quiet(() => api.delete('me/devices/$id')),
        push!.unregister().catchError((_) {}),
      ]).timeout(const Duration(seconds: 5), onTimeout: () => const []);
      await api.writeLocal(_idKey, null);
    }
    alerts = null;
    await logout();
  }

  Future<void> refresh() async {
    try {
      await _refresh();
    } on ApiException catch (e) {
      if (e.unreachable && me != null) {
        offline = true;
        notifyListeners();
      }
      rethrow;
    }
  }

  Future<void> _refresh() async {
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
    offline = false;
    syncedAt = today;
    // le planning reste utilisable si l'un échoue ; son écran dira l'erreur
    await Future.wait([
      if (canAskChange) _quiet(loadChanges),
      _quiet(loadHours),
      _quiet(loadInbox),
    ]);
    await _saveCache();
    notifyListeners();
  }

  static Future<void> _quiet(Future<Object?> Function() load) async {
    try {
      await load();
    } on ApiException {
      // repris à la prochaine actualisation
    }
  }

  bool _can(String right) =>
      (me?['permissions'] as Map?)?.containsKey(right) ?? false;
  bool get canAskChange => _can('changes.request');
  bool get canWrite => _can('messages.use');

  // ── hors réseau ────────────────────────────────────────────────
  static const _cacheKey = 'cache';

  /// Un mois en arrière, quatre à venir : de quoi travailler sans réseau
  /// sans chiffrer une année entière à chaque actualisation.
  Future<void> _saveCache() async {
    if (!api.remember || me?['teacher'] == null) return;
    final from = now().subtract(const Duration(days: 31));
    final to = now().add(const Duration(days: 120));
    final kept = [
      for (final c in courses)
        if (DateTime.parse(c['starts_at'].toString()).isAfter(from) &&
            DateTime.parse(c['starts_at'].toString()).isBefore(to))
          c,
    ];
    await api.writeLocal(
      _cacheKey,
      jsonEncode({
        'at': syncedAt!.toIso8601String(),
        'me': me,
        'profile': profile,
        'availability': availability,
        'courses': kept,
        'hours': hours,
      }),
    );
  }

  Future<bool> _restoreCache() async {
    try {
      final raw = await api.readLocal(_cacheKey);
      if (raw == null) return false;
      final c = jsonDecode(raw) as Map<String, dynamic>;
      me = c['me'] as Map<String, dynamic>;
      profile = c['profile'] as Map<String, dynamic>?;
      availability = c['availability'] as Map<String, dynamic>?;
      courses = (c['courses'] as List).cast<Map<String, dynamic>>();
      hours = (c['hours'] as List?)?.cast<Map<String, dynamic>>();
      syncedAt = DateTime.parse(c['at'].toString());
      return offline = true;
    } catch (_) {
      return false; // copie illisible : comme s'il n'y en avait pas
    }
  }

  // ── heures, absences, cahier de texte ──────────────────────────
  Future<void> loadHours() async {
    hours = (await api.get('me/hours') as List).cast<Map<String, dynamic>>();
    notifyListeners();
  }

  Future<void> loadAbsences() async {
    absences = (await api.get('resource-blocks') as List)
        .cast<Map<String, dynamic>>();
    notifyListeners();
  }

  /// Rend le nombre de séances publiées à traiter, compté par le serveur.
  Future<int> declareAbsence(DateTime from, DateTime to, String reason) async {
    final b =
        await api.post('resource-blocks', {
              'teacher': me?['teacher'],
              'from': from.toUtc().toIso8601String(),
              'to': to.toUtc().toIso8601String(),
              'reason': reason,
            })
            as Map;
    await _quiet(loadAbsences);
    return ((b['impacted'] as List?) ?? const []).length;
  }

  Future<void> cancelAbsence(String id) async {
    await api.post('resource-blocks/$id/cancel', const {});
    absences = [
      for (final b in absences)
        if (b['id'] != id) b,
    ];
    notifyListeners();
  }

  Future<Map<String, dynamic>> lessonLog(String sessionId) async =>
      Map<String, dynamic>.from(
        await api.get('sessions/$sessionId/log') as Map,
      );
  Future<Map<String, dynamic>> saveLessonLog(
    String sessionId,
    String content,
    String homework,
  ) async => Map<String, dynamic>.from(
    await api.put('sessions/$sessionId/log', {
          'content': content,
          'homework': homework,
        })
        as Map,
  );

  // ── notifications et messages ──────────────────────────────────
  Future<void> loadInbox() async {
    final r = await api.get('me/inbox') as Map;
    final n = r['notifications'] as int, m = r['messages'] as int;
    if (n == unreadNotifications && m == unreadMessages) return;
    unreadNotifications = n;
    unreadMessages = m;
    notifyListeners();
  }

  /// Battement régulier : les pastilles, et la reprise dès que le réseau revient.
  Future<void> pulse() async {
    if (status != SessionStatus.ready) return;
    try {
      if (offline) return await refresh();
      final before = unreadNotifications;
      await loadInbox();
      // une nouveauté peut avoir changé le planning
      if (unreadNotifications > before) await refresh();
    } on ApiException catch (e) {
      // on réessaiera ; d'ici là, la bannière dit de quand date l'affichage
      if (e.unreachable && !offline) {
        offline = true;
        notifyListeners();
      }
    }
  }

  Future<List<Map<String, dynamic>>> notifications() async =>
      (await api.get('me/notifications') as List).cast<Map<String, dynamic>>();
  Future<void> readNotifications(List<String> ids) async {
    await api.post('me/notifications', {'ids': ids});
    await loadInbox();
  }

  Future<void> loadConversations() async {
    conversations = [
      for (final x in await api.get('conversations') as List)
        Conversation.fromJson(x as Map<String, dynamic>),
    ];
    unreadMessages = conversations.fold(0, (n, c) => n + c.unread);
    notifyListeners();
  }

  Future<List<Map<String, dynamic>>> contacts() async =>
      ((await api.get('contacts') as Map)['people'] as List)
          .cast<Map<String, dynamic>>();
  Future<Conversation> startConversation(String to, String body) async =>
      Conversation.fromJson(
        await api.post('conversations', {
              'members': [to],
              'body': body,
            })
            as Map<String, dynamic>,
      );
  Future<Map<String, dynamic>> thread(
    String id, {
    String? after,
    String? before,
  }) async =>
      await api.get(
            'conversations/$id${after != null
                ? '?after=$after'
                : before != null
                ? '?before=$before'
                : ''}',
          )
          as Map<String, dynamic>;
  Future<Map<String, dynamic>> sendMessage(String id, String body) async =>
      await api.post('conversations/$id', {'body': body})
          as Map<String, dynamic>;
  Future<void> readUntil(String id, String message) async {
    await api.post('conversations/$id/read', {'message': message});
    await loadInbox();
  }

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

  Future<void> saveAvailability(
    Map<String, int> choices, {
    required String note,
  }) => run(() async {
    final slots = ((availability?['slots'] as List?) ?? const []).cast<Map>();
    final selected = slots
        .where((s) => (choices[s['id'].toString()] ?? 0) > 0)
        .toList();
    availability = Map<String, dynamic>.from(
      await api.put('me/availability', {
            'valid_from': date(DateTime.now()),
            'note': note,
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
      courses
          .map(
            (c) => Session.fromJson(c, attendance: me?['attendance'] as Map?),
          )
          .toList()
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

  /// À dire une fois sur l'écran de connexion.
  String? notice;

  Future<void> _expire() async {
    if (status != SessionStatus.ready) return;
    status = SessionStatus.anonymous;
    await logout('Votre session a expiré. Reconnectez-vous.');
  }

  Future<void> logout([String? why]) async {
    notice = why;
    await api.logout();
    await api.writeLocal(_cacheKey, null);
    status = SessionStatus.anonymous;
    me = profile = availability = null;
    courses = absences = const [];
    changes = const [];
    conversations = const [];
    hours = null;
    unreadNotifications = unreadMessages = 0;
    offline = false;
    syncedAt = null;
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
