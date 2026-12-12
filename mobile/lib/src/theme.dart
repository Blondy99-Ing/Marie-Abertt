/* Jetons visuels du guide « EduPlan — Espace enseignant » (§4). */
import 'package:flutter/material.dart';

abstract final class Ep {
  static const navy = Color(0xFF091C4F);
  static const deepNavy = Color(0xFF08255D);
  static const blue = Color(0xFF075BE6);
  static const royal = Color(0xFF1044B8);
  static const lightBlue = Color(0xFFEAF2FF);
  static const gold = Color(0xFFFFA91F);
  static const page = Color(0xFFF7F9FF);
  static const subtle = Color(0xFFF1F5FD);
  static const border = Color(0xFFD5E0F4);
  static const ink = Color(0xFF081947);
  static const muted = Color(0xFF566582);
  static const success = Color(0xFF168542);
  static const successBg = Color(0xFFDAF4E3);
  static const error = Color(0xFFB72132);
  static const errorBg = Color(0xFFFCE5E8);
  static const infoBg = Color(0xFFD9E8FF);
  static const neutralBg = Color(0xFFEDF1F9);

  static const heroGradient = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [Color(0xFF123D8E), Color(0xFF071D50), Color(0xFF072963)],
    stops: [0, .72, 1],
  );
  static const buttonGradient = LinearGradient(
    colors: [Color(0xFF0765F4), Color(0xFF0641B8)],
  );
  static const cardShadow = [
    BoxShadow(color: Color(0x14122B61), blurRadius: 18, offset: Offset(0, 5)),
  ];
}

ThemeData eduTheme() {
  final scheme = ColorScheme.fromSeed(
    seedColor: Ep.blue,
    primary: Ep.blue,
    secondary: Ep.gold,
    error: Ep.error,
    surface: Colors.white,
    onSurface: Ep.ink,
  );
  OutlineInputBorder input(Color c, [double w = 1]) => OutlineInputBorder(
    borderRadius: BorderRadius.circular(12),
    borderSide: BorderSide(color: c, width: w),
  );
  return ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    scaffoldBackgroundColor: Ep.page,
    dividerColor: Ep.border,
    appBarTheme: const AppBarTheme(
      backgroundColor: Ep.page,
      surfaceTintColor: Colors.transparent,
      foregroundColor: Ep.navy,
      elevation: 0,
      centerTitle: true,
      titleTextStyle: TextStyle(
        fontFamily: 'Roboto',
        fontSize: 18,
        fontWeight: FontWeight.w700,
        color: Ep.navy,
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Colors.white,
      isDense: true,
      border: input(const Color(0xFFC6D4EE)),
      enabledBorder: input(const Color(0xFFC6D4EE)),
      focusedBorder: input(Ep.blue, 2),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        minimumSize: const Size(48, 48),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(13)),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        minimumSize: const Size(48, 48),
        foregroundColor: Ep.navy,
        backgroundColor: Colors.white,
        side: const BorderSide(color: Color(0xFFB8CEF8)),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(13)),
      ),
    ),
    snackBarTheme: const SnackBarThemeData(behavior: SnackBarBehavior.floating),
  );
}
