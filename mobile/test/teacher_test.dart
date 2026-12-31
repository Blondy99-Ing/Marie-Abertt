/* Les trois écrans enseignant, face à un serveur simulé (aucun réseau). */
import 'dart:convert';

import 'package:eduplan_mobile/src/api_client.dart';
import 'package:eduplan_mobile/src/app.dart';
import 'package:eduplan_mobile/src/app_state.dart';
import 'package:eduplan_mobile/src/push.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

/// Téléphone dont la clé de chiffrement a été perdue.
class _LostKey extends FlutterSecureStorage {
  const _LostKey();
  @override
  Future<String?> read({
    required String key,
    IOSOptions? iOptions,
    AndroidOptions? aOptions,
    LinuxOptions? lOptions,
    WebOptions? webOptions,
    MacOsOptions? mOptions,
    WindowsOptions? wOptions,
  }) => throw PlatformException(code: 'BadPaddingException');
}

/// Téléphone qui reçoit des alertes, sans Firebase.
class FakePush extends Push {
  bool available = true, permitted = true, registered = false;
  int asked = 0;

  /// Alerte dont l'appui a lancé l'application.
  Map<String, dynamic>? launch;
  @override
  Future<bool> start() async {
    if (launch case final alert?) onOpened!(alert);
    launch = null;
    return available;
  }

  @override
  Future<bool> allowed({required bool ask}) async {
    if (ask) asked++;
    return permitted;
  }

  @override
  Future<void> register() async {
    registered = true;
    onId?.call('telephone-1');
  }

  @override
  Future<void> unregister() async => registered = false;
}

/// Serveur minimal : 42 inscrits, dont les 28 premiers présents une fois notés.
class FakeServer {
  bool offline = false, attendanceDown = false, expired = false;
  final saved = <String, String>{};
  int puts = 0;
  List<Map<String, Object>> extra = const [];
  bool canAsk = true;
  final changes = <Map<String, dynamic>>[];
  final absences = <Map<String, dynamic>>[];
  final notes = <Map<String, dynamic>>[];
  final messages = <Map<String, dynamic>>[];
  Map<String, dynamic>? log;
  int unread = 0;
  Map<String, int>? delay;
  final phones = <String>{};

  Map<String, dynamic> message(String body, {bool mine = true}) => {
    'id': 'm${messages.length + 1}',
    'mine': mine,
    'by': mine ? '' : 'Mbarga',
    'body': body,
    'at': DateTime(2026, 12, 14, 8, messages.length + 1).toIso8601String(),
  };

  Map<String, dynamic> conversation() => {
    'id': 'k1',
    'kind': 'direct',
    'title': 'planif@demo.test',
    'role': 'Planificateur',
    'members': [
      {'id': 'u2'},
    ],
    'at': messages.last['at'],
    'last': messages.last['body'],
    'last_mine': messages.last['mine'],
    'last_by': '',
    'unread': unread,
    'seen_at': DateTime(2026, 12, 14, 9).toIso8601String(),
  };

  /// Routes des services ajoutés en 1.5 ; null si l'adresse n'en est pas une.
  Object? services(String path, http.Request request) {
    final body = request.body.isEmpty ? const {} : jsonDecode(request.body);
    final writing = request.method != 'GET';
    if (path.startsWith('me/devices/')) {
      final id = path.split('/').last;
      request.method == 'PUT' ? phones.add(id) : phones.remove(id);
      return const {};
    }
    if (path == 'auth/login') return {'access': 'a', 'refresh': 'r'};
    if (path == 'me/inbox') {
      return {
        'notifications': notes.where((n) => n['read'] != true).length,
        'messages': unread,
      };
    }
    if (path == 'me/notifications') {
      if (!writing) return [for (final n in notes) Map.of(n)];
      for (final n in notes) {
        if ((body['ids'] as List).contains(n['id'])) n['read'] = true;
      }
      return {'read': 1};
    }
    if (path == 'me/hours') {
      Map<String, Object> course(String name, int done, int coming, int rest) =>
          {
            'course': name,
            'modality': 'CM',
            'groups': 'L1-INF',
            'total': done + coming + rest,
            'done': done,
            'confirmed': 0,
            'coming': coming,
            'unplanned': rest,
            'lost': rest == 0 ? 0 : 90,
          };
      return [
        {
          'id': 'p1',
          'name': 'Semestre 1',
          'from': '2026-10-01',
          'to': '2027-01-31',
          'courses': [
            course('Analyse Mathématique I', 600, 1110, 90),
            course('Algèbre Linéaire', 300, 0, 0),
          ],
        },
      ];
    }
    if (path == 'resource-blocks') {
      if (!writing) return absences;
      absences.insert(0, {
        ...body as Map<String, dynamic>,
        'id': 'b${absences.length + 1}',
        'state': 'declared',
      });
      return {
        ...absences.first,
        'impacted': [1, 2],
      };
    }
    if (path.startsWith('resource-blocks/')) {
      absences.removeWhere((b) => b['id'] == path.split('/')[1]);
      return const {};
    }
    if (path.endsWith('/log')) {
      if (writing) log = {...body as Map<String, dynamic>, 'at': ''};
      return {
        'open': path.contains('o1'),
        'log': log,
        'previous': {
          'content': 'Limites et continuité',
          'homework': 'Exercice 7',
          'starts_at': '2026-12-07T07:00:00Z',
        },
      };
    }
    if (path == 'contacts') {
      return {
        'broadcast': false,
        'people': [
          {'id': 'u2', 'name': 'planif@demo.test', 'role': 'Planificateur'},
          {'id': 'u3', 'name': 'Dr. Mbarga Jean', 'role': 'Enseignant'},
        ],
      };
    }
    if (path == 'conversations') {
      if (writing) messages.add(message(body['body'] as String));
      if (writing) return conversation();
      return [if (messages.isNotEmpty) conversation()];
    }
    if (path.endsWith('/read')) {
      unread = 0;
      return const {};
    }
    if (path.startsWith('conversations/')) {
      if (!writing) {
        return {...conversation(), 'more': false, 'messages': messages};
      }
      messages.add(message(body['body'] as String));
      return messages.last;
    }
    return null;
  }

  Map<String, dynamic> change(Map body, {String stage = 'submitted'}) => {
    'id': 'c${changes.length + 1}',
    'kind': body['kind'],
    'session': body['session'],
    'reason': body['reason'],
    'proposed': body['proposed'],
    'stage': stage,
    'mine': true,
    'can_withdraw': stage == 'submitted',
    'created_at': '2026-12-14T07:15:00Z',
    'snapshot': {
      'course': 'Algèbre Linéaire',
      'modality': 'CM',
      'groups': ['L1-INF'],
      'starts_at': DateTime(2026, 12, 14, 10).toUtc().toIso8601String(),
      'rooms': ['A201'],
      'proposed': {
        if ((body['proposed'] as Map)['room'] != null) 'room': 'B104',
      },
    },
    'steps': [
      if (stage == 'rejected')
        {'decision': 'rejected', 'comment': 'Examen proche'},
    ],
  };

  /// Deux créneaux la première quinzaine, aucun ensuite ; la salle A201 n'est libre qu'au second.
  Map<String, dynamic> options(String session, String from) {
    final lost = extra.isNotEmpty && session == 'x0';
    Map<String, Object> slot(int day, List<String> rooms, bool outside) => {
      'starts_at': DateTime(2026, 12, day, 14).toUtc().toIso8601String(),
      'ends_at': DateTime(2026, 12, day, 15, 30).toUtc().toIso8601String(),
      'outside': outside,
      'rooms': rooms,
    };
    return {
      'session': {
        ...occurrence(session, 10, 'Algèbre Linéaire'),
        'rooms': [
          {'id': 'r1', 'code': 'A201'},
        ],
        'teachers': [
          {'id': 't2', 'role': 'assistant'},
          {'id': 't1', 'role': 'lead'},
        ],
      },
      'kinds': lost ? ['makeup'] : ['move', 'room', 'cancel'],
      'pending': false,
      'until': '2027-01-31',
      'slots': from.startsWith('2026-12-14')
          ? [
              slot(16, ['r2'], false),
              slot(17, ['r1', 'r2'], true),
            ]
          : [],
      'rooms': [
        {'id': 'r1', 'code': 'A201', 'capacity': 60, 'free': false},
        {'id': 'r2', 'code': 'B104', 'capacity': 45, 'free': true},
      ],
      'teachers': [],
    };
  }

  Map<String, dynamic> occurrence(String id, int hour, String course) => {
    'id': id,
    'session_id': id,
    'demand_id': 'd-$course',
    'course': course,
    'course_code': 'MAT101',
    'modality': 'CM',
    'rooms': [
      {'code': 'A201'},
    ],
    'groups': [
      {'code': 'L1-INF'},
    ],
    'starts_at': DateTime(2026, 12, 14, hour).toUtc().toIso8601String(),
    'ends_at': DateTime(2026, 12, 14, hour + 1, 30).toUtc().toIso8601String(),
    'status': 'planned',
  };

  Map<String, dynamic> roster() => {
    'students': [
      for (var i = 1; i <= 42; i++)
        {
          'id': 's$i',
          'registration_number': 'L1-INF-${i.toString().padLeft(3, '0')}',
          'first_name': 'Prénom$i',
          'last_name': 'Nom${i.toString().padLeft(2, '0')}',
          'group': 'L1-INF',
          'status': saved['s$i'],
          'note': '',
        },
    ],
    'closed': saved.length == 42,
  };

  Future<http.Response> handle(http.Request request) async {
    if (offline) throw http.ClientException('hors ligne');
    if (expired) return http.Response('{}', 401);
    final path = request.url.path.replaceFirst('/api/v1/', '');
    Object body;
    if (path == 'me') {
      body = {
        'id': 'u1',
        'email': 'e@demo.test',
        'teacher': 't1',
        'attendance': ?delay,
        'tenant_name': 'Démo',
        'permissions': {
          if (canAsk) 'changes.request': null,
          'messages.use': null,
        },
      };
    } else if (path == 'me/profile') {
      body = {'title': 'Dr.', 'first_name': 'Paul', 'last_name': 'Kamga'};
    } else if (services(path, request) case final served?) {
      body = served;
    } else if (path == 'timetable') {
      body = [
        occurrence('o1', 8, 'Analyse Mathématique I'),
        occurrence('o2', 10, 'Algèbre Linéaire'),
        for (final (i, x) in extra.indexed)
          {
            ...occurrence('x$i', 8, 'Analyse Mathématique I'),
            'starts_at': (x['day'] as DateTime).toUtc().toIso8601String(),
            'ends_at': (x['day'] as DateTime)
                .add(const Duration(hours: 2))
                .toUtc()
                .toIso8601String(),
            'status': x['status'] ?? 'planned',
            'execution_status': x['execution_status'] ?? 'planned',
          },
      ];
    } else if (path == 'me/availability') {
      body = {'slots': [], 'available': [], 'preferences': []};
    } else if (path == 'change-requests') {
      if (request.method == 'POST') {
        changes.insert(0, change(jsonDecode(request.body) as Map));
        body = changes.first;
      } else {
        body = changes;
      }
    } else if (path.endsWith('/withdraw')) {
      final c = changes.firstWhere((x) => x['id'] == path.split('/')[1]);
      c
        ..['stage'] = 'withdrawn'
        ..['can_withdraw'] = false;
      body = c;
    } else if (path.endsWith('/change-options')) {
      body = options(
        path.split('/')[1],
        request.url.queryParameters['from'] ?? '',
      );
    } else if (path.endsWith('/attendance')) {
      if (attendanceDown) return http.Response('{}', 500);
      if (request.method == 'PUT') {
        puts++;
        for (final row in jsonDecode(request.body) as List) {
          saved[row['student'] as String] = row['status'] as String;
        }
      }
      body = roster();
    } else {
      return http.Response('{}', 404);
    }
    return http.Response.bytes(utf8.encode(jsonEncode(body)), 200);
  }
}

Future<FakeServer> start(
  WidgetTester tester, {
  Size size = const Size(390, 844),
  DateTime? now,
  bool attendanceDown = false,
  List<Map<String, Object>> extra = const [],
  void Function(FakeServer server)? setup,
}) async {
  FlutterSecureStorage.setMockInitialValues({});
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final server = FakeServer()
    ..attendanceDown = attendanceDown
    ..extra = extra;
  setup?.call(server);
  final state = AppState(
    ApiClient(client: MockClient(server.handle)),
    clock: () => now ?? DateTime(2026, 12, 14, 8, 10),
  );
  await state.refresh();
  state.status = SessionStatus.ready;
  await tester.pumpWidget(EduPlanApp(state: state));
  await tester.pumpAndSettle();
  return server;
}

Future<void> openSheet(WidgetTester tester) async {
  await tester.tap(find.text('Analyse Mathématique I'));
  await tester.pumpAndSettle();
  await tester.tap(find.text('Faire l’appel de présence'));
  await tester.pumpAndSettle();
}

Future<void> press(WidgetTester tester, Finder finder) async {
  // sur un petit écran, l'élément n'est construit qu'après défilement
  if (finder.evaluate().isEmpty) {
    await tester.scrollUntilVisible(
      finder,
      120,
      scrollable: find.byType(Scrollable).first,
    );
  }
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

/// Ouvre le formulaire depuis le détail du cours de 10 h.
Future<void> openForm(
  WidgetTester tester, [
  String label = 'Demander un changement',
]) async {
  await press(tester, find.text('Algèbre Linéaire'));
  await press(tester, find.text(label));
}

/// Le bouton d'envoi reste inactif tant que la demande est incomplète.
bool canSend(WidgetTester tester) =>
    tester
        .widget<ButtonStyleButton>(
          find.ancestor(
            of: find.text('Envoyer la demande'),
            matching: find.bySubtype<ButtonStyleButton>(),
          ),
        )
        .onPressed !=
    null;

Future<void> writeReason(WidgetTester tester, String text) async {
  final field = find.byType(TextField);
  if (field.evaluate().isEmpty) {
    await tester.scrollUntilVisible(
      field,
      120,
      scrollable: find.byType(Scrollable).first,
    );
  }
  await tester.enterText(field, text);
  await tester.pumpAndSettle();
}

/// Les 28 premiers présents, les 14 derniers absents.
Future<void> mark28and14(WidgetTester tester) async {
  await tester.tap(find.byTooltip('Actions'));
  await tester.pumpAndSettle();
  await tester.tap(find.text('Tout marquer présent'));
  await tester.pumpAndSettle();
  await tester.enterText(find.byType(TextFormField), 'L1-INF-0');
  await tester.pumpAndSettle();
  for (var i = 29; i <= 42; i++) {
    await tester.enterText(find.byType(TextFormField), 'L1-INF-0$i');
    await tester.pumpAndSettle();
    await press(tester, find.text('Présent'));
    await tester.tap(find.text('Absent').last);
    await tester.pumpAndSettle();
  }
  await tester.enterText(find.byType(TextFormField), '');
  await tester.pumpAndSettle();
}

/// Les quatre indicateurs, tels que lus par un lecteur d'écran.
void kpis({required (int, int) today, required (int, int) month}) {
  for (final (label, (total, done)) in [
    ('Aujourd’hui', today),
    ('Ce mois', month),
  ]) {
    expect(
      find.bySemanticsLabel(
        '$label : $total cours, dont $done fait${done > 1 ? 's' : ''}',
      ),
      findsOneWidget,
    );
  }
}

void main() {
  for (final size in const [
    Size(320, 568),
    Size(360, 780),
    Size(390, 844),
    Size(412, 915),
    Size(768, 1024),
  ]) {
    testWidgets('les trois écrans tiennent en $size', (tester) async {
      await start(tester, size: size);
      expect(find.text('Mes cours du jour'), findsOneWidget);
      expect(tester.takeException(), isNull);

      await press(tester, find.text('Analyse Mathématique I'));
      expect(find.text('Détail du cours'), findsOneWidget);
      expect(tester.takeException(), isNull);

      await press(tester, find.text('Faire l’appel de présence'));
      expect(find.text('Appel de présence'), findsOneWidget);
      expect(find.text('Liste des étudiants (42)'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('les onglets du bas tiennent à 320 px et mènent à l’appel', (
    tester,
  ) async {
    await start(tester, size: const Size(320, 568));
    for (final tab in ['Planning', 'Cours', 'Profil', 'Présences']) {
      await tester.tap(find.text(tab).last);
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull, reason: tab);
    }
    await press(tester, find.text('Analyse Mathématique I'));
    expect(find.text('Appel de présence'), findsOneWidget);
  });

  testWidgets('accueil : la journée en cours et ses indicateurs', (
    tester,
  ) async {
    await start(tester);
    expect(find.text('Lundi 14 décembre'), findsOneWidget);
    expect(find.text('Fin du cours dans 1 h 20'), findsOneWidget);
    expect(find.text('10 min sur 3 h'), findsOneWidget);
    kpis(today: (2, 0), month: (2, 0));
    expect(find.text('En cours'), findsOneWidget);
    expect(find.text('Faire l’appel'), findsOneWidget); // le cours ouvert
    expect(find.text('Appel dès 09:45'), findsOneWidget);
    // les autres jours restent dans le planning
    expect(find.byTooltip('Jour suivant'), findsNothing);
    expect(find.byTooltip('Jour précédent'), findsNothing);
  });

  testWidgets('accueil : un appel validé met les indicateurs à jour', (
    tester,
  ) async {
    await start(tester);
    await tester.tap(find.text('Faire l’appel'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Marquer tous présents'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Valider l’appel'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Valider'));
    await tester.pumpAndSettle();
    await tester.tap(find.byType(BackButton));
    await tester.pumpAndSettle();
    expect(find.text('Appel fait · 42/42 présents'), findsWidgets);
    expect(find.text('Faire l’appel'), findsNothing);
  });

  testWidgets('accueil : journée libre, prochain cours et planning', (
    tester,
  ) async {
    await start(tester, now: DateTime(2026, 12, 13, 9));
    expect(find.text('Aucun cours aujourd’hui'), findsOneWidget);
    kpis(today: (0, 0), month: (2, 0));
    expect(find.text('Analyse Mathématique I'), findsNothing);
    expect(
      find.textContaining('Prochain cours : lundi 14 décembre à 08:00'),
      findsOneWidget,
    );
    await tester.tap(find.text('Voir dans le planning'));
    await tester.pumpAndSettle();
    expect(find.text('Analyse Mathématique I'), findsOneWidget);
  });

  testWidgets('accueil : sans feuilles d’appel, aucun chiffre inventé', (
    tester,
  ) async {
    await start(tester, attendanceDown: true);
    kpis(today: (2, 0), month: (2, 0));
    expect(find.textContaining('étudiant'), findsNothing);
    expect(find.text('Analyse Mathématique I'), findsOneWidget);
  });

  testWidgets('accueil : le mois compte sans annulés ni non assurés', (
    tester,
  ) async {
    await start(
      tester,
      now: DateTime(2026, 12, 14, 19),
      extra: [
        {'day': DateTime(2026, 11, 30, 8)}, // autre mois
        {'day': DateTime(2026, 12, 1, 8)}, // fait
        {'day': DateTime(2026, 12, 2, 8), 'status': 'cancelled'},
        {'day': DateTime(2026, 12, 3, 8), 'execution_status': 'not_delivered'},
        {'day': DateTime(2026, 12, 21, 8)}, // à venir
      ],
    );
    kpis(today: (2, 2), month: (5, 3));
  });

  testWidgets('accueil : soirée, appel oublié signalé', (tester) async {
    await start(tester, now: DateTime(2026, 12, 14, 19));
    expect(find.text('Journée terminée'), findsOneWidget);
    kpis(today: (2, 2), month: (2, 2));
    expect(find.text('Appel non fait'), findsNWidgets(2));
    expect(find.text('Faire l’appel'), findsNothing);
  });

  testWidgets('appel : 28 présents, 14 absents, validé par le serveur', (
    tester,
  ) async {
    final server = await start(tester);
    await openSheet(tester);
    await mark28and14(tester);
    expect(find.text('Présents : 28', findRichText: true), findsOneWidget);
    expect(find.text('Absents : 14', findRichText: true), findsOneWidget);
    expect(find.text('Taux : 66,7 %', findRichText: true), findsOneWidget);
    expect(server.puts, 0);

    await tester.tap(find.text('Valider l’appel'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Valider'));
    await tester.pumpAndSettle();
    expect(server.puts, 1);
    expect(server.saved.values.where((v) => v == 'absent').length, 14);
    expect(find.text('Appel validé — lecture seule.'), findsOneWidget);
    expect(find.text('Corriger l’appel'), findsOneWidget);
  });

  testWidgets('sans réseau : aucune fausse confirmation', (tester) async {
    final server = await start(tester);
    await openSheet(tester);
    await tester.tap(find.text('Marquer tous présents'));
    await tester.pumpAndSettle();
    server.offline = true;
    await tester.tap(find.text('Valider l’appel'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Valider'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Appel non enregistré'), findsOneWidget);
    expect(find.text('Appel validé — lecture seule.'), findsNothing);
    expect(find.text('Présents : 42', findRichText: true), findsOneWidget);
  });

  testWidgets('un appel incomplet ne part pas', (tester) async {
    final server = await start(tester);
    await openSheet(tester);
    await tester.tap(find.text('Valider l’appel'));
    await tester.pumpAndSettle();
    expect(find.text('Appel incomplet'), findsOneWidget);
    expect(server.puts, 0);
  });

  testWidgets('cocher une ligne ne la déclare pas présente', (tester) async {
    await start(tester);
    await openSheet(tester);
    await press(tester, find.byType(Checkbox).at(1));
    expect(find.text('1 choisi(s)'), findsOneWidget);
    expect(find.text('Présents : 0', findRichText: true), findsOneWidget);
  });

  testWidgets('brouillon gardé sur le téléphone, rien envoyé', (tester) async {
    final server = await start(tester);
    await openSheet(tester);
    await tester.tap(find.text('Marquer tous présents'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Enregistrer brouillon'));
    await tester.pumpAndSettle();
    await tester.tap(find.byType(BackButton));
    await tester.pumpAndSettle();
    await press(tester, find.text('Faire l’appel de présence'));
    expect(find.text('Présents : 42', findRichText: true), findsOneWidget);
    expect(server.puts, 0);
  });

  testWidgets('avant l’ouverture, on prépare mais on ne valide pas', (
    tester,
  ) async {
    await start(tester, now: DateTime(2026, 12, 14, 6));
    await openSheet(tester);
    final validate = tester.widget<ButtonStyleButton>(
      find.ancestor(
        of: find.text('Valider l’appel'),
        matching: find.bySubtype<ButtonStyleButton>(),
      ),
    );
    expect(validate.onPressed, isNull);
    expect(find.textContaining('Validation à partir du'), findsOneWidget);
  });

  for (final size in const [Size(320, 568), Size(390, 844), Size(768, 1024)]) {
    testWidgets('demande : déplacer un cours, suivre puis retirer en $size', (
      tester,
    ) async {
      final server = await start(tester, size: size);
      await openForm(tester);
      expect(tester.takeException(), isNull);
      expect(canSend(tester), isFalse);
      await press(tester, find.text('14:00 – 15:30'));
      expect(canSend(tester), isFalse); // le motif manque
      await tester.scrollUntilVisible(
        find.text('14:00 – 15:30 *'), // hors disponibilités
        60,
        scrollable: find.byType(Scrollable).first,
      );
      await writeReason(tester, 'Jury de soutenance');
      expect(tester.takeException(), isNull);
      expect(canSend(tester), isTrue);
      await tester.tap(find.text('Envoyer la demande'));
      await tester.pumpAndSettle();

      final sent = server.changes.single;
      expect(
        (sent['kind'], sent['session'], sent['reason']),
        ('move', 'o2', 'Jury de soutenance'),
      );
      expect(sent['proposed'], {
        'starts_at': DateTime(2026, 12, 16, 14).toUtc().toIso8601String(),
        'room': 'r2', // l'actuelle n'est pas libre à cet horaire
      });
      // le détail montre la demande, et n'en propose pas une seconde
      expect(find.textContaining('Demande envoyée'), findsOneWidget);
      expect(find.text('Demander un changement'), findsNothing);
      await tester.pumpAndSettle(const Duration(seconds: 6));
      await press(tester, find.text('Demande : déplacer'));
      expect(find.text('En attente d’accord'), findsOneWidget);
      expect(
        find.textContaining('Mer. 16 déc. à 14:00 · B104'),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
      await press(tester, find.text('Retirer la demande'));
      await tester.tap(find.text('Retirer'));
      await tester.pumpAndSettle();
      expect(find.text('En cours (0)'), findsOneWidget);
      expect(find.text('Terminées (1)'), findsOneWidget);
    });
  }

  testWidgets('demande : garder la salle actuelle ne la redemande pas', (
    tester,
  ) async {
    final server = await start(tester);
    await openForm(tester);
    await press(tester, find.text('14:00 – 15:30 *'));
    expect(find.text('A201 (60 places), actuelle'), findsWidgets);
    await writeReason(tester, 'Réunion');
    await tester.tap(find.text('Envoyer la demande'));
    await tester.pumpAndSettle();
    expect((server.changes.single['proposed'] as Map).keys, ['starts_at']);
    await tester.pumpAndSettle(const Duration(seconds: 6));
    await press(tester, find.text('Demande : déplacer'));
    expect(find.text('Jeu. 17 déc. à 14:00 · A201'), findsOneWidget);
  });

  testWidgets('demande : changer de quinzaine oublie l’horaire choisi', (
    tester,
  ) async {
    await start(tester);
    await openForm(tester);
    await press(tester, find.text('14:00 – 15:30'));
    await writeReason(tester, 'Réunion');
    expect(canSend(tester), isTrue);
    await press(tester, find.byTooltip('Deux semaines après'));
    expect(
      find.text('Aucun horaire libre sur ces deux semaines.'),
      findsOneWidget,
    );
    expect(canSend(tester), isFalse);
  });

  testWidgets('demande : annuler un cours prévient des heures perdues', (
    tester,
  ) async {
    final server = await start(tester);
    await openForm(tester);
    await press(tester, find.text('Annuler le cours'));
    expect(find.textContaining('heures seront perdues'), findsOneWidget);
    await writeReason(tester, 'Mission');
    await tester.tap(find.text('Envoyer la demande'));
    await tester.pumpAndSettle();
    expect(server.changes.single['kind'], 'cancel');
    expect(server.changes.single['proposed'], isEmpty);
  });

  testWidgets('demande : un cours annulé se rattrape', (tester) async {
    final server = await start(
      tester,
      now: DateTime(2026, 12, 14, 7),
      extra: [
        {'day': DateTime(2026, 12, 14, 16), 'status': 'cancelled'},
      ],
    );
    await tester.tap(find.text('Planning').last);
    await tester.pumpAndSettle();
    await press(tester, find.text('Annulé').last);
    await press(tester, find.text('Demander un rattrapage'));
    expect(find.text('Que voulez-vous faire ?'), findsNothing); // un seul choix
    await press(tester, find.text('14:00 – 15:30'));
    await writeReason(tester, 'Cours annulé');
    await tester.tap(find.text('Envoyer la demande'));
    await tester.pumpAndSettle();
    expect(server.changes.single['kind'], 'makeup');
    final p = server.changes.single['proposed'] as Map;
    expect((p['teacher'], p['room']), ('t1', 'r2'));
    expect(p['ends_at'], isNotNull);
  });

  testWidgets('demande : sans réseau, aucune fausse confirmation', (
    tester,
  ) async {
    final server = await start(tester);
    await openForm(tester);
    await press(tester, find.text('Annuler le cours'));
    await writeReason(tester, 'Mission');
    server.offline = true;
    await tester.tap(find.text('Envoyer la demande'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Demande non envoyée'), findsOneWidget);
    expect(find.text('Mission'), findsOneWidget); // la saisie est gardée
    expect(canSend(tester), isTrue);
    expect(server.changes, isEmpty);
  });

  testWidgets('demande : refus motivé, visible depuis le planning', (
    tester,
  ) async {
    await start(
      tester,
      setup: (s) => s.changes.add(
        s.change({
          'kind': 'cancel',
          'session': 'o2',
          'reason': 'Convenance',
          'proposed': {},
        }, stage: 'rejected'),
      ),
    );
    await tester.tap(find.text('Planning').last);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Mes demandes'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Terminées (1)'));
    await tester.pumpAndSettle();
    expect(find.text('Motif du refus : Examen proche'), findsOneWidget);
    expect(find.text('Retirer la demande'), findsNothing);
  });

  testWidgets('demande : rien pour un cours commencé', (tester) async {
    await start(tester); // 8 h 10 : le cours de 8 h est en cours
    await press(tester, find.text('Analyse Mathématique I'));
    expect(find.text('Demander un changement'), findsNothing);
  });

  testWidgets('demande : invisible pour un compte sans droit', (tester) async {
    await start(tester, setup: (s) => s.canAsk = false);
    await tester.tap(find.text('Planning').last);
    await tester.pumpAndSettle();
    expect(find.text('Mes demandes'), findsNothing);
  });

  // ── services ajoutés en 1.5 ────────────────────────────────────
  for (final size in const [Size(320, 640), Size(390, 844)]) {
    testWidgets(
      'absence : déclarer, voir les cours touchés, annuler en $size',
      (tester) async {
        final server = await start(tester, size: size);
        await tester.tap(find.text('Planning').last);
        await tester.pumpAndSettle();
        await press(tester, find.text('Déclarer une absence'));
        expect(find.textContaining('Aucune absence déclarée'), findsOneWidget);
        await press(tester, find.text('Déclarer une absence'));

        // aujourd'hui, journée entière : les deux cours sont touchés
        expect(find.textContaining('Analyse Mathématique I (CM)'), findsOne);
        expect(find.textContaining('Algèbre Linéaire (CM)'), findsOne);
        final sendable = find.ancestor(
          of: find.text('Déclarer l’absence'),
          matching: find.bySubtype<ButtonStyleButton>(),
        );
        bool enabled() =>
            tester.widget<ButtonStyleButton>(sendable).onPressed != null;
        expect(enabled(), isFalse);
        await writeReason(tester, 'Formation');
        expect(enabled(), isTrue);
        await press(tester, find.text('Déclarer l’absence'));

        expect(tester.takeException(), isNull);
        final sent = server.absences.single;
        expect(sent['teacher'], 't1');
        expect(DateTime.parse(sent['from']).toLocal(), DateTime(2026, 12, 14));
        expect(DateTime.parse(sent['to']).toLocal(), DateTime(2026, 12, 15));
        expect(find.textContaining('2 cours à traiter'), findsOneWidget);
        expect(find.text('Lundi 14 décembre'), findsOneWidget);
        expect(find.text('2 cours encore au planning'), findsOneWidget);
        // le message de confirmation s'efface avant qu'on touche la carte
        await tester.pump(const Duration(seconds: 5));
        await tester.pumpAndSettle();

        await press(tester, find.text('Annuler l’absence'));
        await tester.tap(find.text('Annuler l’absence').last);
        await tester.pumpAndSettle();
        expect(server.absences, isEmpty);
      },
    );
  }

  testWidgets('absence : quelques heures seulement, et jamais à l’envers', (
    tester,
  ) async {
    await start(tester);
    await tester.tap(find.text('Planning').last);
    await tester.pumpAndSettle();
    await press(tester, find.text('Déclarer une absence'));
    await press(tester, find.text('Déclarer une absence'));
    await press(tester, find.text('Journées entières'));
    expect(find.text('08:00'), findsOneWidget);
    expect(find.text('18:00'), findsOneWidget);
    expect(find.text('La fin doit suivre le début.'), findsNothing);
    // le dernier jour ne peut pas précéder le premier : seul l'horaire le pourrait
    await tester.tap(find.text('18:00'));
    await tester.pumpAndSettle();
    expect(find.byType(TimePickerDialog), findsOneWidget);
  });

  testWidgets('absence : sans réseau, rien n’est annoncé déclaré', (
    tester,
  ) async {
    final server = await start(tester);
    await tester.tap(find.text('Planning').last);
    await tester.pumpAndSettle();
    await press(tester, find.text('Déclarer une absence'));
    await press(tester, find.text('Déclarer une absence'));
    await writeReason(tester, 'Formation');
    server.offline = true;
    await press(tester, find.text('Déclarer l’absence'));
    expect(find.textContaining('Absence non déclarée'), findsOneWidget);
    expect(find.text('Formation'), findsOneWidget);
    expect(server.absences, isEmpty);
  });

  testWidgets('notifications : la pastille, la lecture et le bon jour', (
    tester,
  ) async {
    final server = await start(
      tester,
      setup: (s) => s.notes.add({
        'id': 'n1',
        'kind': 'timetable.changed',
        'title': 'Votre emploi du temps a changé',
        'body': 'Algèbre du mar. 5 janv. à 10:15 : annulé',
        'screen': 'planning',
        'date': '2027-01-05T09:15:00Z',
        'at': '2026-12-14T06:40:00Z',
        'read': false,
      }),
    );
    expect(find.byTooltip('Notifications : 1 non lu'), findsOneWidget);
    await tester.tap(find.byTooltip('Notifications : 1 non lu'));
    await tester.pumpAndSettle();
    expect(server.notes.single['read'], isTrue);
    await press(tester, find.text('Votre emploi du temps a changé'));
    expect(find.textContaining('4 janv. 2027'), findsOneWidget);
    await tester.tap(find.text('Accueil').last);
    await tester.pumpAndSettle();
    expect(find.byTooltip('Notifications'), findsOneWidget);
  });

  testWidgets('hors réseau : le planning lu reste, puis revient seul', (
    tester,
  ) async {
    final server = await start(tester);
    server.offline = true;
    // l'application est relancée : elle repart de la copie du téléphone
    await tester.pumpWidget(const SizedBox());
    FlutterSecureStorage.setMockInitialValues({
      ...await const FlutterSecureStorage().readAll(),
      'access': 'a',
      'refresh': 'r',
    });
    final again = AppState(
      ApiClient(client: MockClient(server.handle)),
      clock: () => DateTime(2026, 12, 14, 8, 30),
    );
    await again.initialize();
    await tester.pumpWidget(EduPlanApp(state: again));
    await tester.pumpAndSettle();
    expect(find.text('Hors connexion · planning lu à 08:10'), findsOneWidget);
    expect(find.text('Algèbre Linéaire'), findsOneWidget);
    server.offline = false;
    await tester.pump(const Duration(seconds: 21));
    await tester.pumpAndSettle();
    expect(find.textContaining('Hors connexion'), findsNothing);

    // se déconnecter efface la copie
    await again.logout();
    expect(await const FlutterSecureStorage().read(key: 'cache'), isNull);
  });

  testWidgets('réseau lent au démarrage : la copie d’abord, puis le serveur', (
    tester,
  ) async {
    final server = await start(tester);
    await tester.pumpWidget(const SizedBox());
    FlutterSecureStorage.setMockInitialValues({
      ...await const FlutterSecureStorage().readAll(),
      'access': 'a',
      'refresh': 'r',
    });
    final again = AppState(
      ApiClient(
        client: MockClient((r) async {
          await Future<void>.delayed(const Duration(seconds: 6));
          return server.handle(r);
        }),
      ),
      clock: () => DateTime(2026, 12, 14, 8, 30),
    );
    final started = again.initialize();
    await tester.pumpWidget(EduPlanApp(state: again));
    await tester.pump(const Duration(seconds: 4));
    await tester.pump(const Duration(seconds: 1));
    expect(find.textContaining('Hors connexion'), findsOneWidget);
    await tester.pump(const Duration(seconds: 6));
    await tester.pump(const Duration(seconds: 6));
    await started;
    await tester.pumpAndSettle();
    expect(find.textContaining('Hors connexion'), findsNothing);
    expect(find.text('Algèbre Linéaire'), findsOneWidget);
  });

  testWidgets('stockage illisible : on se reconnecte, sans rester bloqué', (
    tester,
  ) async {
    FlutterSecureStorage.setMockInitialValues({'access': 'a'});
    final state = AppState(
      ApiClient(
        client: MockClient((_) async => http.Response('{}', 200)),
        storage: const _LostKey(),
      ),
    );
    await state.initialize();
    expect(state.status, SessionStatus.anonymous);
    expect(await const FlutterSecureStorage().readAll(), isEmpty);
  });

  testWidgets('session refusée par le serveur : retour à la connexion', (
    tester,
  ) async {
    FlutterSecureStorage.setMockInitialValues({'access': 'a', 'cache': '{}'});
    final state = AppState(
      ApiClient(
        client: MockClient((_) async => http.Response('{"code":"x"}', 401)),
      ),
    );
    await state.initialize();
    expect(state.status, SessionStatus.anonymous);
    expect(await const FlutterSecureStorage().read(key: 'access'), isNull);
    expect(await const FlutterSecureStorage().read(key: 'cache'), isNull);
  });

  test('jeton renouvelé avant d’expirer, une seule fois pour tous', () async {
    String jwt(int n) =>
        'h.${base64Url.encode(utf8.encode('{"iat":0,"exp":1800,"n":$n}'))}.s';
    FlutterSecureStorage.setMockInitialValues({
      'access': jwt(1),
      'refresh': 'r1',
    });
    var renewals = 0;
    final used = <String?>{};
    final api = ApiClient(
      client: MockClient((r) async {
        if (r.url.path.endsWith('auth/refresh')) {
          renewals++;
          return http.Response('{"access":"${jwt(2)}","refresh":"r2"}', 200);
        }
        used.add(r.headers['Authorization']);
        return http.Response('{}', 200);
      }),
    );
    await api.restore();
    await Future.wait([api.get('a'), api.get('b'), api.get('c')]);
    await api.get('d');
    expect(renewals, 1);
    expect(used, {'Bearer ${jwt(2)}'});
    expect(await const FlutterSecureStorage().read(key: 'refresh'), 'r2');
  });

  test(
    'renouvellement impossible hors réseau : la session est gardée',
    () async {
      FlutterSecureStorage.setMockInitialValues({
        'access': 'a',
        'refresh': 'r',
      });
      var lost = false;
      final api = ApiClient(
        client: MockClient(
          (r) async => r.url.path.endsWith('auth/refresh')
              ? http.Response('<html>', 502)
              : http.Response('{}', 401),
        ),
      )..onExpired = () => lost = true;
      await api.restore();
      await expectLater(
        api.get('a'),
        throwsA(
          isA<ApiException>().having((e) => e.unreachable, 'panne', true),
        ),
      );
      expect(lost, isFalse);
    },
  );

  testWidgets('session finie sur une page ouverte : connexion et explication', (
    tester,
  ) async {
    final server = await start(tester);
    await tester.tap(find.text('Profil').last);
    await tester.pumpAndSettle();
    await press(tester, find.text('Mes absences'));
    server.expired = true;
    await press(tester, find.text('Déclarer une absence').last);
    await tester.pump(const Duration(seconds: 25));
    await tester.pumpAndSettle();
    expect(find.text('Se connecter'), findsOneWidget);
    expect(find.textContaining('Votre session a expiré'), findsOneWidget);
    expect(find.byType(BackButton), findsNothing);
  });

  for (final size in const [Size(320, 640), Size(390, 844)]) {
    testWidgets('heures : par matière, faites, programmées, reste en $size', (
      tester,
    ) async {
      await start(tester, size: size);
      await tester.tap(find.text('Cours').last);
      await tester.pumpAndSettle();
      await press(tester, find.text('Mes heures'));
      expect(find.text('15 h faites sur 35 h'), findsOneWidget);
      expect(find.text('10 h faites sur 30 h'), findsOneWidget);
      expect(
        find.text('18 h 30 programmées · 1 h 30 à programmer'),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
      await tester.scrollUntilVisible(find.text('Volume terminé'), 120);
    });
  }

  testWidgets('cahier de texte : après l’appel, écrire puis relire', (
    tester,
  ) async {
    final server = await start(tester);
    await press(tester, find.text('Analyse Mathématique I'));
    await press(tester, find.text('Cahier de texte'));
    expect(find.text('Limites et continuité'), findsOneWidget);
    await tester.enterText(find.byType(TextField).first, 'Dérivées');
    await tester.enterText(find.byType(TextField).last, 'Exercice 9');
    await tester.pumpAndSettle();
    await press(tester, find.text('Enregistrer'));
    expect(server.log!['content'], 'Dérivées');
    expect(server.log!['homework'], 'Exercice 9');
    expect(find.text('Cahier de texte enregistré.'), findsOneWidget);
    // modifié sans enregistrer : on demande avant de quitter
    await tester.enterText(find.byType(TextField).first, 'Autre');
    await tester.pumpAndSettle();
    await tester.tap(find.byType(BackButton));
    await tester.pumpAndSettle();
    expect(find.text('Quitter sans enregistrer ?'), findsOneWidget);
  });

  testWidgets('cahier de texte : rien à écrire avant le cours', (tester) async {
    await start(tester);
    await press(tester, find.text('Algèbre Linéaire'));
    await press(tester, find.text('Cahier de texte'));
    expect(find.text('À remplir une fois le cours commencé.'), findsOneWidget);
    expect(find.byType(TextField), findsNothing);
  });

  testWidgets('messages : écrire, recevoir sans rien toucher, être lu', (
    tester,
  ) async {
    final server = await start(tester);
    await tester.tap(find.byTooltip('Messages'));
    await tester.pumpAndSettle();
    await press(tester, find.text('Nouveau message'));
    await tester.enterText(find.byType(TextField), 'planif');
    await tester.pumpAndSettle();
    expect(find.text('Dr. Mbarga Jean'), findsNothing);
    await press(tester, find.text('Planificateur'));
    await tester.enterText(find.byType(TextField), 'Bonjour');
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Envoyer'));
    await tester.pumpAndSettle();
    expect(server.messages.single['body'], 'Bonjour');
    expect(find.textContaining('Lu'), findsOneWidget);

    server
      ..messages.add(server.message('Bien reçu', mine: false))
      ..unread = 1;
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
    expect(find.text('Bien reçu'), findsOneWidget);
    expect(server.unread, 0);

    // hors réseau : le texte reste, rien n'est annoncé envoyé
    server.offline = true;
    await tester.enterText(find.byType(TextField), 'Perdu ?');
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Envoyer'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Message non envoyé'), findsOneWidget);
    expect(find.text('Perdu ?'), findsOneWidget);
    expect(server.messages.length, 2);
  });

  testWidgets('délai d’appel : celui de l’établissement', (tester) async {
    await start(tester, setup: (s) => s.delay = {'opens': 60, 'closes': 10080});
    expect(find.text('Appel dès 09:00'), findsOneWidget);
  });

  Future<(FakeServer, FakePush, AppState)> signIn(
    WidgetTester tester, {
    bool remember = true,
    void Function(FakeServer s, FakePush p)? setup,
  }) async {
    FlutterSecureStorage.setMockInitialValues({});
    final server = FakeServer(), push = FakePush();
    setup?.call(server, push);
    final state = AppState(
      ApiClient(client: MockClient(server.handle)),
      clock: () => DateTime(2026, 12, 14, 8, 10),
      push: push,
    );
    await state.initialize();
    await tester.pumpWidget(EduPlanApp(state: state));
    await state.login('http://x/api/v1', 'e', 'p', remember: remember);
    await tester.pumpAndSettle();
    return (server, push, state);
  }

  testWidgets('alertes : inscrites à la connexion, retirées en partant', (
    tester,
  ) async {
    final (server, push, _) = await signIn(tester);
    expect(server.phones, {'telephone-1'});
    await tester.tap(find.text('Profil'));
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(
      find.text('Alertes activées'),
      120,
      scrollable: find.byType(Scrollable).last,
    );
    await press(tester, find.text('Se déconnecter'));
    expect(server.phones, isEmpty);
    expect(push.registered, isFalse);
  });

  testWidgets('alertes : une session expirée ne les coupe pas', (tester) async {
    final (server, push, state) = await signIn(tester);
    server.expired = true;
    await state.pulse();
    await tester.pumpAndSettle();
    expect(state.status, SessionStatus.anonymous);
    expect(server.phones, {'telephone-1'});
    expect(push.registered, isTrue);
  });

  testWidgets('alertes : bloquées par Android, puis autorisées', (
    tester,
  ) async {
    final (server, push, state) = await signIn(
      tester,
      setup: (_, p) => p.permitted = false,
    );
    expect(state.alerts, isFalse);
    expect(server.phones, isEmpty);
    push.permitted = true;
    await state.recheckAlerts();
    await tester.pumpAndSettle();
    expect(state.alerts, isTrue);
    expect(server.phones, {'telephone-1'});
    expect(push.asked, 1); // on ne redemande pas à chaque retour
  });

  testWidgets('alertes : ni sans Firebase, ni sur un téléphone prêté', (
    tester,
  ) async {
    var (server, push, state) = await signIn(
      tester,
      setup: (_, p) => p.available = false,
    );
    expect(state.alerts, isNull);
    (server, push, state) = await signIn(tester, remember: false);
    expect(push.asked, 0);
    expect(server.phones, isEmpty);
  });

  testWidgets('alerte touchée : la conversation, ou le bon jour', (
    tester,
  ) async {
    final (server, push, _) = await signIn(
      tester,
      setup: (s, _) {
        s.messages.add(s.message('Salle B104', mine: false));
        s.unread = 1;
      },
    );
    push.onOpened!({'user': 'u1', 'screen': 'messages', 'conversation': 'k1'});
    await tester.pumpAndSettle();
    expect(find.text('Salle B104'), findsOneWidget);
    // une seconde alerte remplace la page ouverte
    push.onOpened!({
      'user': 'u1',
      'screen': 'planning',
      'date': '2027-01-05T09:15:00Z',
    });
    await tester.pumpAndSettle();
    expect(find.textContaining('4 janv. 2027'), findsOneWidget);
    // destinée à la personne connectée avant : ignorée
    push.onOpened!({'user': 'u9', 'screen': 'messages', 'conversation': 'k1'});
    await tester.pumpAndSettle();
    expect(find.text('Salle B104'), findsNothing);
    expect(server.phones, isNotEmpty);
  });

  testWidgets('alerte qui lance l’application : ouverte après la connexion', (
    tester,
  ) async {
    final (server, _, _) = await signIn(
      tester,
      setup: (s, p) {
        s.messages.add(s.message('Réunion à 9 h', mine: false));
        p.launch = {'user': 'u1', 'screen': 'messages', 'conversation': 'k1'};
      },
    );
    expect(find.text('Réunion à 9 h'), findsOneWidget);
    expect(server.phones, {'telephone-1'});
  });
}
