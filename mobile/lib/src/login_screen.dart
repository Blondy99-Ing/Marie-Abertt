/* Page de connexion, d'après la maquette « Espace enseignant ».
 * Cotes relevées sur la maquette (750 px de large) et mises à l'échelle de l'écran. */
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'app_state.dart';
import 'teacher/widgets.dart' show Reveal;

const _navy = Color(0xFF07184A);
const _blue = Color(0xFF0B57D0);
const _orange = Color(0xFFF89B0E);
const _grey = Color(0xFF6B7393);
const _page = Color(0xFFFCFDFF);

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key, required this.state});
  final AppState state;
  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  late final url = TextEditingController(text: widget.state.api.baseUrl);
  final identifier = TextEditingController();
  final password = TextEditingController();
  bool hidden = true;
  bool remember = true;

  @override
  void initState() {
    super.initState();
    final notice = widget.state.notice;
    widget.state.notice = null;
    if (notice != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _say(notice));
    }
  }

  @override
  void dispose() {
    url.dispose();
    identifier.dispose();
    password.dispose();
    super.dispose();
  }

  Future<void> submit() async {
    if (identifier.text.trim().isEmpty || password.text.isEmpty) {
      _say('Saisissez votre email (ou matricule) et votre mot de passe.');
      return;
    }
    FocusScope.of(context).unfocus();
    try {
      await widget.state.login(
        url.text,
        identifier.text,
        password.text,
        remember: remember,
      );
    } catch (_) {
      _say(widget.state.error ?? 'Connexion impossible.');
    }
  }

  void _say(String text) {
    if (!mounted) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(text)));
  }

  void _info(String title, String text) => showDialog<void>(
    context: context,
    builder: (dialog) => AlertDialog(
      title: Text(title),
      content: Text(text),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(dialog),
          child: const Text('Fermer'),
        ),
      ],
    ),
  );

  /// Aide, avec l'adresse du serveur : elle change quand le PC change de réseau.
  void _assistance() => showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (sheet) => Padding(
      padding: EdgeInsets.fromLTRB(
        24,
        0,
        24,
        24 + MediaQuery.viewInsetsOf(sheet).bottom,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Assistance',
            style: TextStyle(
              fontSize: 22,
              fontWeight: FontWeight.w800,
              color: _navy,
            ),
          ),
          const SizedBox(height: 12),
          const Text(
            '• Le téléphone et le serveur doivent être sur le même réseau Wi-Fi.\n'
            '• Utilisez l’email de votre invitation, ou votre matricule.\n'
            '• Compte bloqué ou oublié : contactez l’administration.',
          ),
          const SizedBox(height: 18),
          TextField(
            controller: url,
            keyboardType: TextInputType.url,
            autocorrect: false,
            decoration: const InputDecoration(
              labelText: 'Adresse du serveur',
              border: OutlineInputBorder(),
            ),
          ),
          const SizedBox(height: 12),
          FilledButton(
            onPressed: () => Navigator.pop(sheet),
            child: const Text('Enregistrer'),
          ),
        ],
      ),
    ),
  );

  @override
  Widget build(BuildContext context) => AnnotatedRegion<SystemUiOverlayStyle>(
    value: SystemUiOverlayStyle.dark.copyWith(statusBarColor: Colors.transparent),
    child: Scaffold(
      backgroundColor: _page,
      body: MediaQuery.withClampedTextScaling(
        maxScaleFactor: 1.15,
        child: SafeArea(
          bottom: false,
          child: LayoutBuilder(
            builder: (context, size) {
              final width = math.min(size.maxWidth, 480.0);
              final s = width / 750;
              return SingleChildScrollView(
                child: ConstrainedBox(
                  constraints: BoxConstraints(minHeight: size.maxHeight),
                  child: Center(
                    heightFactor: 1,
                    child: SizedBox(
                      width: width,
                      child: ConstrainedBox(
                        constraints: BoxConstraints(minHeight: size.maxHeight),
                        child: Reveal(
                          child: IntrinsicHeight(child: _content(s)),
                        ),
                      ),
                    ),
                  ),
                ),
              );
            },
          ),
        ),
      ),
    ),
  );

  Widget _content(double s) {
    TextStyle text(double px, {Color color = _navy, FontWeight? weight}) =>
        TextStyle(
          fontSize: px * s,
          height: 1.2,
          color: color,
          fontWeight: weight,
        );
    final link = text(26, color: _blue, weight: FontWeight.w500).copyWith(
      decoration: TextDecoration.underline,
      decorationColor: _blue,
    );
    return Column(
      children: [
        Image.asset(
          'assets/login_header.png',
          width: 750 * s,
          height: 488 * s,
          fit: BoxFit.cover,
          semanticLabel:
              'EduPlan, plateforme de gestion des établissements : emploi du temps, cours et notifications',
        ),
        FittedBox(
          fit: BoxFit.scaleDown,
          child: Text(
            'Espace enseignant',
            style: text(64, weight: FontWeight.w900).copyWith(letterSpacing: -s),
          ),
        ),
        SizedBox(height: 14 * s),
        Container(
          width: 124 * s,
          height: 6 * s,
          decoration: BoxDecoration(
            color: _orange,
            borderRadius: BorderRadius.circular(3 * s),
          ),
        ),
        SizedBox(height: 22 * s),
        Padding(
          padding: EdgeInsets.symmetric(horizontal: 40 * s),
          child: Text(
            'Connectez-vous pour accéder à vos cours,\nvotre emploi du temps et vos notifications.',
            textAlign: TextAlign.center,
            style: text(29, color: const Color(0xFF2B3556)),
          ),
        ),
        SizedBox(height: 26 * s),
        Container(
          margin: EdgeInsets.symmetric(horizontal: 20 * s),
          padding: EdgeInsets.fromLTRB(36 * s, 40 * s, 36 * s, 32 * s),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(38 * s),
            boxShadow: [
              BoxShadow(
                color: const Color(0x1F1B3A75),
                blurRadius: 36 * s,
                offset: Offset(0, 10 * s),
              ),
            ],
          ),
          child: AutofillGroup(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _field(
                  s,
                  controller: identifier,
                  icon: Icons.mail_outline_rounded,
                  hint: 'Email ou matricule',
                  keyboard: TextInputType.emailAddress,
                  action: TextInputAction.next,
                  autofill: const [AutofillHints.username],
                ),
                SizedBox(height: 22 * s),
                _field(
                  s,
                  controller: password,
                  icon: Icons.lock_outline_rounded,
                  hint: 'Mot de passe',
                  obscure: hidden,
                  action: TextInputAction.done,
                  autofill: const [AutofillHints.password],
                  onSubmitted: (_) => submit(),
                  trailing: IconButton(
                    tooltip: hidden
                        ? 'Afficher le mot de passe'
                        : 'Masquer le mot de passe',
                    onPressed: () => setState(() => hidden = !hidden),
                    icon: Icon(
                      hidden
                          ? Icons.visibility_off_outlined
                          : Icons.visibility_outlined,
                      size: 44 * s,
                      color: const Color(0xFF3D4566),
                    ),
                  ),
                ),
                SizedBox(height: 22 * s),
                Row(
                  children: [
                    Expanded(
                      child: InkWell(
                        onTap: () => setState(() => remember = !remember),
                        child: Padding(
                          padding: EdgeInsets.symmetric(vertical: 10 * s),
                          child: Row(
                            children: [
                              Semantics(
                                checked: remember,
                                child: Container(
                                  width: 40 * s,
                                  height: 40 * s,
                                  decoration: BoxDecoration(
                                    color: remember ? _blue : Colors.white,
                                    borderRadius: BorderRadius.circular(8 * s),
                                    border: Border.all(
                                      color: remember ? _blue : _grey,
                                      width: 2 * s,
                                    ),
                                  ),
                                  child: remember
                                      ? Icon(
                                          Icons.check_rounded,
                                          size: 32 * s,
                                          color: Colors.white,
                                        )
                                      : null,
                                ),
                              ),
                              SizedBox(width: 18 * s),
                              Flexible(
                                child: Text(
                                  'Se souvenir de moi',
                                  style: text(26),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                    InkWell(
                      onTap: () => _info(
                        'Mot de passe oublié',
                        'Contactez l’administration de votre établissement : elle vous aidera à retrouver l’accès à votre compte.',
                      ),
                      child: Padding(
                        padding: EdgeInsets.symmetric(vertical: 10 * s),
                        child: Text('Mot de passe oublié ?', style: link),
                      ),
                    ),
                  ],
                ),
                SizedBox(height: 22 * s),
                _submitButton(s, text(34, color: Colors.white, weight: FontWeight.w700)),
                SizedBox(height: 22 * s),
                Row(
                  children: [
                    const Expanded(child: Divider(color: Color(0xFFC3CBDD))),
                    Padding(
                      padding: EdgeInsets.symmetric(horizontal: 30 * s),
                      child: Text('ou', style: text(28, color: const Color(0xFF3D4566))),
                    ),
                    const Expanded(child: Divider(color: Color(0xFFC3CBDD))),
                  ],
                ),
                SizedBox(height: 22 * s),
                OutlinedButton(
                  onPressed: () => _info(
                    'Contacter l’administration',
                    'Adressez-vous au secrétariat ou à l’administrateur EduPlan de votre établissement : il peut créer votre compte, vous renvoyer une invitation ou vérifier votre accès.',
                  ),
                  style: OutlinedButton.styleFrom(
                    minimumSize: Size.fromHeight(76 * s),
                    side: BorderSide(color: _blue, width: 2.5 * s),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(18 * s),
                    ),
                  ),
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    child: Row(
                      children: [
                        Icon(Icons.headset_mic_outlined, size: 48 * s, color: _orange),
                        SizedBox(width: 22 * s),
                        Text(
                          'Contacter l’administration',
                          style: text(31, weight: FontWeight.w700),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
        SizedBox(height: 20 * s),
        InkWell(
          onTap: _assistance,
          child: Padding(
            padding: EdgeInsets.symmetric(horizontal: 12, vertical: 8 * s),
            child: FittedBox(
              fit: BoxFit.scaleDown,
              child: Row(
                children: [
                  Icon(Icons.help_outline_rounded, size: 40 * s, color: _blue),
                  SizedBox(width: 14 * s),
                  Text('Besoin d’aide ?  ', style: text(26)),
                  Text('Consultez l’assistance', style: link),
                ],
              ),
            ),
          ),
        ),
        const Spacer(),
        ExcludeSemantics(
          child: CustomPaint(
            size: Size(750 * s, 76 * s),
            painter: _Waves(),
          ),
        ),
      ],
    );
  }

  Widget _field(
    double s, {
    required TextEditingController controller,
    required IconData icon,
    required String hint,
    required TextInputAction action,
    required List<String> autofill,
    TextInputType? keyboard,
    bool obscure = false,
    Widget? trailing,
    ValueChanged<String>? onSubmitted,
  }) {
    OutlineInputBorder border(Color color, double w) => OutlineInputBorder(
      borderRadius: BorderRadius.circular(16 * s),
      borderSide: BorderSide(color: color, width: w),
    );
    return TextField(
      controller: controller,
      obscureText: obscure,
      keyboardType: keyboard,
      textInputAction: action,
      autofillHints: autofill,
      autocorrect: false,
      enableSuggestions: false,
      onSubmitted: onSubmitted,
      style: TextStyle(fontSize: 29 * s, color: _navy),
      decoration: InputDecoration(
        hintText: hint,
        hintStyle: TextStyle(fontSize: 29 * s, color: _grey),
        filled: true,
        fillColor: Colors.white,
        isDense: true,
        contentPadding: EdgeInsets.symmetric(vertical: 24 * s),
        constraints: BoxConstraints(minHeight: 78 * s),
        prefixIcon: Padding(
          padding: EdgeInsets.only(left: 28 * s, right: 30 * s),
          child: Icon(icon, size: 46 * s, color: const Color(0xFF3D4566)),
        ),
        prefixIconConstraints: BoxConstraints(minHeight: 46 * s),
        suffixIcon: trailing,
        suffixIconConstraints: BoxConstraints(minHeight: 46 * s),
        enabledBorder: border(const Color(0xFFAEB7CC), 1.8 * s),
        focusedBorder: border(_blue, 3 * s),
      ),
    );
  }

  Widget _submitButton(double s, TextStyle style) {
    final busy = widget.state.busy;
    final radius = BorderRadius.circular(22 * s);
    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: radius,
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [Color(0xFF0A6BE8), Color(0xFF05368F)],
        ),
        boxShadow: [
          BoxShadow(
            color: const Color(0x400A55C9),
            blurRadius: 18 * s,
            offset: Offset(0, 8 * s),
          ),
        ],
      ),
      child: Material(
        type: MaterialType.transparency,
        child: InkWell(
          borderRadius: radius,
          onTap: busy ? null : submit,
          child: SizedBox(
            height: 86 * s,
            child: Center(
              child: busy
                  ? SizedBox.square(
                      dimension: 36 * s,
                      child: const CircularProgressIndicator(
                        strokeWidth: 2,
                        color: Colors.white,
                      ),
                    )
                  : FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Row(
                        children: [
                          Icon(Icons.login_rounded, size: 46 * s, color: Colors.white),
                          SizedBox(width: 26 * s),
                          Text('Se connecter', style: style),
                        ],
                      ),
                    ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Vagues bleue et orange du bas de page.
class _Waves extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width, h = size.height;
    canvas.drawPath(
      Path()
        ..moveTo(w * 0.48, h)
        ..cubicTo(w * 0.70, h * 0.92, w * 0.82, h * 0.10, w, 0)
        ..lineTo(w, h)
        ..close(),
      Paint()
        ..shader = const LinearGradient(
          colors: [Color(0xFFFFC14D), _orange],
        ).createShader(Offset.zero & size),
    );
    canvas.drawPath(
      Path()
        ..moveTo(w * 0.55, h)
        ..cubicTo(w * 0.74, h * 0.90, w * 0.86, h * 0.44, w, h * 0.40)
        ..lineTo(w, h)
        ..close(),
      Paint()..color = const Color(0xFF9CC3F5),
    );
    canvas.drawPath(
      Path()
        ..moveTo(0, h * 0.28)
        ..cubicTo(w * 0.18, h * 0.90, w * 0.42, h * 0.46, w * 0.62, h * 0.74)
        ..cubicTo(w * 0.76, h * 0.94, w * 0.90, h * 0.72, w, h * 0.66)
        ..lineTo(w, h)
        ..lineTo(0, h)
        ..close(),
      Paint()
        ..shader = const LinearGradient(
          colors: [Color(0xFF05368F), Color(0xFF0A6BE8)],
        ).createShader(Offset.zero & size),
    );
  }

  @override
  bool shouldRepaint(_Waves oldDelegate) => false;
}
