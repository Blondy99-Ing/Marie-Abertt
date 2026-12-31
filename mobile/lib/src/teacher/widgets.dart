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
    this.border = Ep.border,
    this.radius = 16,
  });
  final Widget child;
  final VoidCallback? onTap;
  final EdgeInsets padding;
  final Color border;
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
            side: BorderSide(color: widget.border),
          ),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: widget.onTap,
            onHighlightChanged: widget.onTap == null
                ? null
                : (v) => setState(() => down = v),
            child: Padding(padding: widget.padding, child: widget.child),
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
    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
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

/// Carte d'une séance dans les listes Planning et Présences.
class SessionCard extends StatelessWidget {
  const SessionCard({
    super.key,
    required this.session,
    required this.now,
    required this.onTap,
    this.showDay = false,
  });
  final Session session;
  final DateTime now;
  final VoidCallback onTap;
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
        padding: const EdgeInsets.fromLTRB(14, 13, 8, 13),
        border: status == CourseStatus.inProgress
            ? const Color(0xFF8DB4F7)
            : Ep.border,
        child: Row(
          children: [
            SubjectTile(subjectIcon(session.modality)),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    time,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                      color: Ep.blue,
                      fontFeatures: Ep.tabular,
                    ),
                  ),
                  const SizedBox(height: 3),
                  Text(
                    session.course,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 16,
                      height: 1.3,
                      fontWeight: FontWeight.w700,
                      color: Ep.ink,
                    ),
                  ),
                  const SizedBox(height: 1),
                  Text(
                    '${modalityLabel(session.modality)} · ${session.groups}',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 13, color: Ep.muted),
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Expanded(
                        child: Meta(
                          Icons.location_on_outlined,
                          session.roomLabel,
                          color: Ep.ink,
                          weight: FontWeight.w600,
                        ),
                      ),
                      const SizedBox(width: 8),
                      statusPill(status),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(width: 4),
            const Icon(Icons.chevron_right_rounded, color: Color(0xFF8A9BC0)),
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

/// Vague bleue et or, au bas du détail.
class Wave extends StatelessWidget {
  const Wave({super.key, required this.height});
  final double height;
  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    child: IgnorePointer(
      child: CustomPaint(
        size: Size(double.infinity, height),
        painter: _WavePainter(),
      ),
    ),
  );
}

class _WavePainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width, h = size.height;
    final gold = Paint()..color = Ep.gold;
    final blue = Paint()
      ..shader = const LinearGradient(
        colors: [Color(0xFF0761EA), Color(0xFF003CBB)],
      ).createShader(Offset.zero & size);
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
  bool shouldRepaint(_WavePainter old) => false;
}

void toast(BuildContext context, String text) => ScaffoldMessenger.of(context)
  ..hideCurrentSnackBar()
  ..showSnackBar(SnackBar(content: Text(text)));

class Hint extends StatelessWidget {
  const Hint(this.icon, this.text, {super.key});
  final IconData icon;
  final String text;
  @override
  Widget build(BuildContext context) => Container(
    margin: const EdgeInsets.only(bottom: 8),
    padding: const EdgeInsets.all(12),
    decoration: BoxDecoration(
      color: const Color(0xFFFFF6E5),
      borderRadius: BorderRadius.circular(12),
      border: Border.all(color: const Color(0xFFF5DDAE)),
    ),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(icon, size: 20, color: const Color(0xFF8A5200)),
        const SizedBox(width: 10),
        Expanded(
          child: Text(
            text,
            style: const TextStyle(
              fontSize: 13.5,
              height: 1.4,
              color: Color(0xFF6B4000),
            ),
          ),
        ),
      ],
    ),
  );
}

/// Page ouverte par-dessus les onglets : titre, liste centrée, et une action
/// facultative en bas, au-dessus du clavier.
class EpPage extends StatelessWidget {
  const EpPage({
    super.key,
    required this.title,
    required this.children,
    this.onRefresh,
    this.actions,
    this.bottom,
  });
  final String title;
  final List<Widget> children;
  final Future<void> Function()? onRefresh;
  final List<Widget>? actions;
  final Widget? bottom;

  @override
  Widget build(BuildContext context) {
    final list = ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      children: children,
    );
    return Scaffold(
      appBar: AppBar(title: Text(title), actions: actions),
      body: SafeArea(
        top: false,
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 760),
            child: onRefresh == null
                ? list
                : RefreshIndicator(onRefresh: onRefresh!, child: list),
          ),
        ),
      ),
      bottomNavigationBar: bottom == null ? null : BottomAction(child: bottom!),
    );
  }
}

class BottomAction extends StatelessWidget {
  const BottomAction({super.key, required this.child});
  final Widget child;
  @override
  Widget build(BuildContext context) => Material(
    color: Colors.white,
    shape: const Border(top: BorderSide(color: Ep.border)),
    child: SafeArea(
      top: false,
      child: Padding(
        padding: EdgeInsets.fromLTRB(
          16,
          10,
          16,
          10 + MediaQuery.viewInsetsOf(context).bottom,
        ),
        child: child,
      ),
    ),
  );
}

/// Bouton principal d'un formulaire, avec son état d'envoi.
class SendButton extends StatelessWidget {
  const SendButton(
    this.label, {
    super.key,
    required this.icon,
    required this.busy,
    required this.onPressed,
  });
  final String label;
  final IconData icon;
  final bool busy;
  final VoidCallback? onPressed;
  @override
  Widget build(BuildContext context) => FilledButton.icon(
    onPressed: busy ? null : onPressed,
    icon: busy
        ? const SizedBox.square(
            dimension: 18,
            child: CircularProgressIndicator(strokeWidth: 2),
          )
        : Icon(icon),
    label: Text(busy ? 'Envoi…' : label),
  );
}

/// Ligne touchable qui ouvre une page : icône, libellé, compteur éventuel.
class LinkCard extends StatelessWidget {
  const LinkCard(
    this.icon,
    this.label, {
    super.key,
    required this.onTap,
    this.note,
  });
  final IconData icon;
  final String label;
  final String? note;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 10),
    child: EpCard(
      onTap: onTap,
      child: Row(
        children: [
          Icon(icon, color: Ep.blue),
          const SizedBox(width: 12),
          Expanded(
            child: Text(
              label,
              style: const TextStyle(
                fontSize: 15,
                fontWeight: FontWeight.w600,
                color: Ep.ink,
              ),
            ),
          ),
          if (note != null) Pill(note!, color: Ep.royal, background: Ep.infoBg),
          const Icon(Icons.chevron_right_rounded, color: Color(0xFF8A9BC0)),
        ],
      ),
    ),
  );
}

/// Titre d'une partie de formulaire ou de liste.
class PartTitle extends StatelessWidget {
  const PartTitle(this.text, {super.key});
  final String text;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(top: 8, bottom: 8),
    child: Text(
      text,
      style: const TextStyle(
        fontSize: 15,
        fontWeight: FontWeight.w700,
        color: Ep.ink,
      ),
    ),
  );
}

/// Icône avec son compteur de nouveautés.
class BadgeIcon extends StatelessWidget {
  const BadgeIcon(
    this.icon, {
    super.key,
    required this.label,
    required this.count,
    required this.onPressed,
  });
  final IconData icon;
  final String label;
  final int count;
  final VoidCallback onPressed;
  @override
  Widget build(BuildContext context) => IconButton(
    tooltip: count == 0
        ? label
        : '$label : $count non lu${count > 1 ? 's' : ''}',
    constraints: const BoxConstraints.tightFor(width: 44, height: 44),
    padding: EdgeInsets.zero,
    onPressed: onPressed,
    icon: Badge(
      isLabelVisible: count > 0,
      label: Text(count > 99 ? '99+' : '$count'),
      backgroundColor: Ep.error,
      child: Icon(icon, color: Ep.navy, size: 27),
    ),
  );
}

/// Question avant une action qui engage.
Future<bool> confirm(
  BuildContext context,
  String title,
  String body, {
  required String yes,
  required String no,
}) async =>
    await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(title),
        content: Text(body),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: Text(no),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: Text(yes),
          ),
        ],
      ),
    ) ??
    false;

/// « 14:05 » aujourd'hui, « Hier », sinon la date.
String ago(DateTime at, DateTime now) {
  if (sameDay(at, now)) return clock(at);
  if (sameDay(at, DateTime(now.year, now.month, now.day - 1))) return 'Hier';
  return '${at.day} ${fullMonth(at)}';
}
