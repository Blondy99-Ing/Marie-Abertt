import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

import 'api_client.dart';
import 'app_state.dart';
import 'login_screen.dart';
import 'teacher/shell.dart';
import 'theme.dart';

class EduPlanApp extends StatefulWidget {
  const EduPlanApp({super.key, this.state});

  /// Fourni par les tests ; sinon l'application crée le sien.
  final AppState? state;
  @override
  State<EduPlanApp> createState() => _EduPlanAppState();
}

class _EduPlanAppState extends State<EduPlanApp> {
  late final AppState state =
      widget.state ?? (AppState(ApiClient())..initialize());
  @override
  Widget build(BuildContext context) => AnimatedBuilder(
    animation: state,
    builder: (_, _) => MaterialApp(
      // session finie : les pages ouvertes par-dessus se ferment aussi
      key: ValueKey(state.status == SessionStatus.anonymous),
      debugShowCheckedModeBanner: false,
      title: 'EduPlan Enseignant',
      theme: eduTheme(),
      locale: const Locale('fr'),
      supportedLocales: const [Locale('fr')],
      localizationsDelegates: GlobalMaterialLocalizations.delegates,
      home: switch (state.status) {
        SessionStatus.loading => const Scaffold(
          body: Center(child: CircularProgressIndicator()),
        ),
        SessionStatus.anonymous => LoginScreen(state: state),
        SessionStatus.ready => TeacherShell(state: state),
      },
    ),
  );
}
