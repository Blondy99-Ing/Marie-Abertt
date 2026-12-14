/* Composants partagés des écrans enseignant. */
import 'package:flutter/material.dart';

import '../theme.dart';
import 'models.dart';

/// Glissement + fondu (guide §10) ; aucune animation si le système la refuse.
Route<T> epRoute<T>(Widget page) => PageRouteBuilder<T>(
  transitionDuration: const Duration(milliseconds: 260),
  reverseTransitionDuration: const Duration(milliseconds: 220),
  pageBuilder: (_, _, _) => page,
  transitionsBuilder: (context, animation, _, child) {
    if (MediaQuery.disableAnimationsOf(context)) return child;
    final curved = CurvedAnimation(
      parent: animation,
      curve: const Cubic(.2, 0, 0, 1),
      reverseCurve: const Cubic(.4, 0, 1, 1),
    );
    return FadeTransition(
      opacity: curved,
      child: SlideTransition(
        position: Tween(
          begin: const Offset(.12, 0),
          end: Offset.zero,
        ).animate(curved),
        child: child,
      ),
    );
  },
);

/// Entrée en cascade : fondu et léger glissement, décalé selon [order].
/// Rien ne bouge si le système demande à réduire les animations.
class Reveal extends StatelessWidget {
  const Reveal({super.key, required this.child, this.order = 0});
  final Widget child;
  final int order;
  @override
  Widget build(BuildContext context) {
    if (MediaQuery.disableAnimationsOf(context)) return child;
    final delay = 55 * order.clamp(0, 6);
    final total = 340 + delay;
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: 1),
      duration: Duration(milliseconds: total),
      curve: Interval(delay / total, 1, curve: Ep.curve),
      builder: (_, v, child) => Opacity(
        opacity: v.clamp(0, 1),
        child: Transform.translate(
          offset: Offset(0, 14 * (1 - v)),
          child: child,
        ),
      ),
      child: child,
    );
  }
}

/// Carte blanche bordée ; touchable si [onTap].
class EpCard extends StatefulWidget {
  const EpCard({
    super.key,
    required this.child,
    this.onTap,
    this.padding = const EdgeInsets.all(14),
    this.accent,
    this.radius = 16,
  });
  final Widget child;
  final VoidCallback? onTap;
  final EdgeInsets padding;
  final Color? accent;
  final double radius;
  @override
  State<EpCard> createState() => _EpCardState();
}

class _EpCardState extends State<EpCard> {
  bool down = false;

  @override
  Widget build(BuildContext context) {
    final radius = BorderRadius.circular(widget.radius);
    return AnimatedScale(
      scale: down ? .975 : 1,
      duration: const Duration(milliseconds: 130),
      curve: Ep.curve,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 130),
        decoration: BoxDecoration(
          borderRadius: radius,
          boxShadow: down ? Ep.pressedShadow : Ep.cardShadow,
        ),
        child: Material(
          color: Colors.white,
          shape: RoundedRectangleBorder(
            borderRadius: radius,
            side: const BorderSide(color: Ep.border),
          ),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: widget.onTap,
            onHighlightChanged: widget.onTap == null
                ? null
                : (v) => setState(() => down = v),
            child: widget.accent == null
                ? Padding(padding: widget.padding, child: widget.child)
                : Stack(
                    children: [
                      Padding(padding: widget.padding, child: widget.child),
                      // repère de statut : une barre arrondie, détachée des coins
                      Positioned(
                        left: 0,
                        top: 14,
                        bottom: 14,
                        child: Container(
                          width: 4,
                          decoration: BoxDecoration(
                            color: widget.accent,
                            borderRadius: const BorderRadius.horizontal(
                              right: Radius.circular(4),
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
          ),
        ),
      ),
    );
  }
}

class Pill extends StatelessWidget {
  const Pill(
    this.text, {
    super.key,
    this.color = Ep.navy,
    this.background = Ep.neutralBg,
    this.icon,
  });
  final String text;
  final Color color, background;
  final IconData? icon;
  @override
  Widget build(BuildContext context) => AnimatedContainer(
    duration: const Duration(milliseconds: 140),
    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
    decoration: BoxDecoration(
      color: background,
      borderRadius: BorderRadius.circular(999),
      border: Border.all(color: color.withValues(alpha: .14)),
    ),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (icon != null) ...[
          Icon(icon, size: 15, color: color),
          const SizedBox(width: 4),
        ],
        Flexible(
          child: Text(
            text,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w700,
              color: color,
            ),
          ),
        ),
      ],
    ),
  );
}

Pill statusPill(CourseStatus s) => switch (s) {
  CourseStatus.upcoming => const Pill('À venir'),
  CourseStatus.inProgress => const Pill(
    'En cours',
    color: Ep.royal,
    background: Ep.infoBg,
  ),
  CourseStatus.completed => const Pill('Terminé', color: Ep.muted),
  CourseStatus.cancelled => const Pill(
    'Annulé',
    color: Ep.error,
    background: Ep.errorBg,
  ),
};

IconData subjectIcon(String modality) => switch (modality) {
  'TD' => Icons.functions_rounded,
  'TP' => Icons.science_outlined,
  _ => Icons.calculate_outlined,
};

class SubjectTile extends StatelessWidget {
  const SubjectTile(
    this.icon, {
    super.key,
    this.size = 44,
    this.background = Ep.lightBlue,
    this.color = Ep.blue,
  });
  final IconData icon;
  final double size;
  final Color background, color;
  @override
  Widget build(BuildContext context) => Container(
    width: size,
    height: size,
    decoration: BoxDecoration(
      gradient: LinearGradient(
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
        colors: [Color.lerp(background, Colors.white, .28)!, background],
      ),
      borderRadius: BorderRadius.circular(size * .28),
      border: Border.all(color: color.withValues(alpha: .14)),
    ),
    child: Icon(icon, color: color, size: size * .56),
  );
}

/// Icône + texte, pour les métadonnées d'une séance.
class Meta extends StatelessWidget {
  const Meta(
    this.icon,
    this.text, {
    super.key,
    this.color = Ep.muted,
    this.size = 13,
    this.weight = FontWeight.w500,
  });
  final IconData icon;
  final String text;
  final Color color;
  final double size;
  final FontWeight weight;
  @override
  Widget build(BuildContext context) => Row(
    mainAxisSize: MainAxisSize.min,
    children: [
      Icon(icon, size: size + 4, color: color),
      const SizedBox(width: 6),
      Flexible(
        child: Text(
          text,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(fontSize: size, color: color, fontWeight: weight),
        ),
      ),
    ],
  );
}

/// Carte d'une séance (écran A, et listes Planning / Présences).
class SessionCard extends StatelessWidget {
  const SessionCard({
    super.key,
    required this.session,
    required this.now,
    required this.onTap,
    this.students,
    this.showDay = false,
  });
  final Session session;
  final DateTime now;
  final VoidCallback onTap;
  final int? students;
  final bool showDay;

  @override
  Widget build(BuildContext context) {
    final status = session.statusAt(now);
    final time = showDay
        ? '${shortDay(session.start)} · ${span(session)}'
        : span(session);
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: EpCard(
        onTap: onTap,
        padding: const EdgeInsets.fromLTRB(12, 10, 8, 10),
        accent: switch (status) {
          CourseStatus.upcoming => Ep.gold,
          CourseStatus.inProgress => Ep.blue,
          CourseStatus.completed => const Color(0xFF9AA8C4),
          CourseStatus.cancelled => Ep.error,
        },
        child: Row(
          children: [
            SubjectTile(subjectIcon(session.modality)),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // la salle passe à la ligne plutôt que d'être tronquée
                  SizedBox(
                    width: double.infinity,
                    child: Wrap(
                      alignment: WrapAlignment.spaceBetween,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      spacing: 6,
                      runSpacing: 4,
                      children: [
                        Meta(
                          Icons.access_time_rounded,
                          time,
                          color: Ep.blue,
                          weight: FontWeight.w700,
                        ),
                        Pill(
                          session.roomLabel,
                          icon: Icons.location_on_outlined,
                          background: Ep.subtle,
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    session.course,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 16,
                      height: 1.25,
                      fontWeight: FontWeight.w700,
                      color: Ep.ink,
                    ),
                  ),
                  Text(
                    '${modalityLabel(session.modality)} · ${session.groups}',
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 12.5, color: Ep.muted),
                  ),
                  const SizedBox(height: 4),
                  Row(
                    children: [
                      Expanded(
                        child: students == null
                            ? const SizedBox.shrink()
                            : Meta(
                                Icons.groups_outlined,
                                '$students étudiant${students! > 1 ? 's' : ''}',
                              ),
                      ),
                      statusPill(status),
                    ],
                  ),
                ],
              ),
            ),
            const Icon(Icons.chevron_right_rounded, color: Ep.navy),
          ],
        ),
      ),
    );
  }
}

/// Onglets en capsule : la pastille blanche glisse vers l'onglet choisi.
class SegmentTabs extends StatelessWidget {
  const SegmentTabs({
    super.key,
    required this.labels,
    required this.index,
    required this.onChanged,
  });
  final List<String> labels;
  final int index;
  final ValueChanged<int> onChanged;
  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.all(4),
    decoration: BoxDecoration(
      color: const Color(0xFFEAF0FD),
      borderRadius: BorderRadius.circular(14),
      border: Border.all(color: Ep.border),
    ),
    child: Stack(
      children: [
        Positioned.fill(
          child: AnimatedAlign(
            duration: const Duration(milliseconds: 260),
            curve: Ep.curve,
            alignment: Alignment(
              labels.length < 2 ? 0 : -1 + 2 * index / (labels.length - 1),
              0,
            ),
            child: FractionallySizedBox(
              widthFactor: 1 / labels.length,
              heightFactor: 1,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(10),
                  boxShadow: Ep.pressedShadow,
                ),
              ),
            ),
          ),
        ),
        Row(
          children: [
            for (var i = 0; i < labels.length; i++)
              Expanded(
                child: Semantics(
                  selected: i == index,
                  button: true,
                  child: InkWell(
                    borderRadius: BorderRadius.circular(10),
                    onTap: () => onChanged(i),
                    child: Container(
                      height: 40,
                      alignment: Alignment.center,
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 4),
                          child: AnimatedDefaultTextStyle(
                            duration: const Duration(milliseconds: 200),
                            style: TextStyle(
                              fontFamily: 'Roboto',
                              fontSize: 13.5,
                              fontWeight: FontWeight.w700,
                              color: i == index ? Ep.blue : Ep.muted,
                            ),
                            child: Text(labels[i]),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
          ],
        ),
      ],
    ),
  );
}

class Notice extends StatelessWidget {
  const Notice(
    this.text, {
    super.key,
    this.icon = Icons.info_outline_rounded,
    this.action,
    this.onAction,
  });
  final String text;
  final IconData icon;
  final String? action;
  final VoidCallback? onAction;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 28, horizontal: 16),
    child: Column(
      children: [
        Icon(icon, size: 42, color: const Color(0xFF9AA8C4)),
        const SizedBox(height: 12),
        Text(
          text,
          textAlign: TextAlign.center,
          style: const TextStyle(color: Ep.muted),
        ),
        if (action != null) ...[
          const SizedBox(height: 14),
          OutlinedButton(onPressed: onAction, child: Text(action!)),
        ],
      ],
    ),
  );
}

/// Vague bleue et or : haut droit de l'accueil (retournée) ou bas du détail.
class Wave extends StatelessWidget {
  const Wave({super.key, required this.height, this.top = false});
  final double height;
  final bool top;
  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    child: IgnorePointer(
      child: CustomPaint(
        size: Size(double.infinity, height),
        painter: _WavePainter(top),
      ),
    ),
  );
}

class _WavePainter extends CustomPainter {
  _WavePainter(this.top);
  final bool top;
  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width, h = size.height;
    final gold = Paint()..color = Ep.gold;
    final blue = Paint()
      ..shader = const LinearGradient(
        colors: [Color(0xFF0761EA), Color(0xFF003CBB)],
      ).createShader(Offset.zero & size);
    if (top) {
      canvas.drawPath(
        Path()
          ..moveTo(w * .55, h)
          ..cubicTo(w * .72, h * .9, w * .78, h * .05, w, 0)
          ..lineTo(w, h)
          ..close(),
        gold,
      );
      canvas.drawPath(
        Path()
          ..moveTo(w * .68, h)
          ..cubicTo(w * .82, h * .9, w * .86, h * .42, w, h * .34)
          ..lineTo(w, h)
          ..close(),
        blue,
      );
      return;
    }
    Path edge(double lift) => Path()
      ..moveTo(0, h * (.08 + lift))
      ..cubicTo(
        w * .18,
        h * (.75 + lift),
        w * .34,
        h * (.80 + lift),
        w * .5,
        h * (.80 + lift),
      )
      ..cubicTo(
        w * .70,
        h * (.80 + lift),
        w * .84,
        h * (.55 + lift),
        w,
        h * (.02 + lift),
      )
      ..lineTo(w, h)
      ..lineTo(0, h)
      ..close();
    canvas.drawPath(edge(0), gold);
    canvas.drawPath(edge(.16), blue);
  }

  @override
  bool shouldRepaint(_WavePainter old) => old.top != top;
}
