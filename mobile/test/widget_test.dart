import 'package:eduplan_mobile/src/app.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('affiche le formulaire de connexion', (tester) async {
    FlutterSecureStorage.setMockInitialValues({});
    await tester.pumpWidget(const EduPlanApp());
    await tester.pumpAndSettle();

    expect(find.text('Connexion'), findsOneWidget);
    expect(find.text('Se connecter'), findsOneWidget);
  });
}
