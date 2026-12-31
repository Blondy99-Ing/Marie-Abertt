import 'package:eduplan_mobile/src/api_client.dart';
import 'package:eduplan_mobile/src/app.dart';
import 'package:eduplan_mobile/src/app_state.dart';
import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  for (final size in const [Size(390, 844), Size(320, 568), Size(800, 1280)]) {
    testWidgets('page de connexion sans débordement en $size', (tester) async {
      FlutterSecureStorage.setMockInitialValues({});
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        EduPlanApp(state: AppState(ApiClient())..initialize()),
      );
      await tester.pumpAndSettle();

      expect(find.text('Espace enseignant'), findsOneWidget);
      expect(find.text('Email ou matricule'), findsOneWidget);
      expect(find.text('Se connecter'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }
}
