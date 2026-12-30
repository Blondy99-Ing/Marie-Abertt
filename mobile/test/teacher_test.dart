/* Les trois écrans enseignant, face à un serveur simulé (aucun réseau). */
import 'dart:convert';

import 'package:eduplan_mobile/src/api_client.dart';
import 'package:eduplan_mobile/src/app.dart';
import 'package:eduplan_mobile/src/app_state.dart';
import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

/// Serveur minimal : 42 inscrits, dont les 28 premiers présents une fois notés.
class FakeServer {
  bool offline = false, attendanceDown = false;
  final saved = <String, String>{};
  int puts = 0;
  List<Map<String, Object>> extra = const [];

  Map<String, dynamic> occurrence(String id, int hour, String course) => {
    'id': id,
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
    final path = request.url.path.replaceFirst('/api/v1/', '');
    Object body;
    if (path == 'me') {
      body = {'id': 'u1', 'email': 'e@demo.test', 'tenant_name': 'Démo'};
    } else if (path == 'me/profile') {
      body = {'title': 'Dr.', 'first_name': 'Paul', 'last_name': 'Kamga'};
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
}) async {
  FlutterSecureStorage.setMockInitialValues({});
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final server = FakeServer()
    ..attendanceDown = attendanceDown
    ..extra = extra;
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
}
