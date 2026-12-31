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
  static const border = Color(0xFFDDE6F6);
  static const ink = Color(0xFF081947);
  static const muted = Color(0xFF566582);
  static const success = Color(0xFF168542);
  static const successBg = Color(0xFFDAF4E3);
  static const error = Color(0xFFB72132);
  static const errorBg = Color(0xFFFCE5E8);
  static const infoBg = Color(0xFFD9E8FF);
  static const neutralBg = Color(0xFFEDF1F9);

  /// Texte secondaire sur fond marine (contraste ≥ 7).
  static const onNavy = Color(0xFFC9D8F7);

  /// Chiffres de même largeur : rien ne bouge quand une valeur change.
  static const tabular = [FontFeature.tabularFigures()];

  static const heroGradient = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [Color(0xFF123D8E), Color(0xFF071D50), Color(0xFF072963)],
    stops: [0, .72, 1],
  );
  static const buttonGradient = LinearGradient(
    colors: [Color(0xFF0765F4), Color(0xFF0641B8)],
  );

  /// Deux couches : un contact net, puis une diffusion large.
  static const cardShadow = [
    BoxShadow(color: Color(0x0D122B61), blurRadius: 3, offset: Offset(0, 1)),
    BoxShadow(
      color: Color(0x1A122B61),
      blurRadius: 22,
      spreadRadius: -6,
      offset: Offset(0, 10),
    ),
  ];
  static const pressedShadow = [
    BoxShadow(color: Color(0x12122B61), blurRadius: 6, offset: Offset(0, 2)),
  ];

  /// Ombre teintée des surfaces bleues (bandeau, action principale).
  static const blueShadow = [
    BoxShadow(
      color: Color(0x4D0A49C4),
      blurRadius: 24,
      spreadRadius: -8,
      offset: Offset(0, 12),
    ),
  ];
  static const curve = Cubic(.2, .8, .2, 1);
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
    dividerTheme: const DividerThemeData(color: Ep.border),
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
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: Ep.navy,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
    ),
    popupMenuTheme: PopupMenuThemeData(
      color: Colors.white,
      surfaceTintColor: Colors.transparent,
      elevation: 10,
      shadowColor: const Color(0x40122B61),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: const BorderSide(color: Ep.border),
      ),
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: Colors.white,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
    ),
    // calendrier et horloge aux couleurs de l'application, pas au gris par défaut
    datePickerTheme: const DatePickerThemeData(
      backgroundColor: Colors.white,
      surfaceTintColor: Colors.transparent,
      headerForegroundColor: Ep.navy,
      dividerColor: Ep.border,
    ),
    timePickerTheme: const TimePickerThemeData(
      backgroundColor: Colors.white,
      dialBackgroundColor: Color(0xFFEEF3FF),
      hourMinuteColor: Color(0xFFEEF3FF),
    ),
    bottomSheetTheme: const BottomSheetThemeData(
      backgroundColor: Colors.white,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
    ),
  );
}
