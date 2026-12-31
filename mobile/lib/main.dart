import 'package:flutter/material.dart';
import 'src/api_client.dart';
import 'src/app.dart';
import 'src/app_state.dart';
import 'src/push.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(
    EduPlanApp(
      state: AppState(ApiClient(), push: FirebasePush())..initialize(),
    ),
  );
}
