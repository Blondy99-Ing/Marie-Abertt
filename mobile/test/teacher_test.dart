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
  bool offline = false;
  final saved = <String, String>{};
  int puts = 0;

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
      ];
    } else if (path == 'me/availability') {
      body = {'slots': [], 'available': [], 'preferences': []};
    } else if (path.endsWith('/attendance')) {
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
}) async {
  FlutterSecureStorage.setMockInitialValues({});
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final server = FakeServer();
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

  testWidgets('accueil : totaux, état des séances, jour suivant', (
    tester,
  ) async {
    await start(tester);
    expect(find.text('84'), findsOneWidget); // 42 attendus × 2 séances
    expect(find.text('3 h'), findsOneWidget);
    expect(find.text('En cours'), findsOneWidget);
    expect(find.text('À venir'), findsOneWidget);
    await tester.tap(find.byTooltip('Jour suivant'));
    await tester.pumpAndSettle();
    expect(find.text('Aucun cours programmé ce jour.'), findsOneWidget);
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
