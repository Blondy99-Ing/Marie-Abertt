/* Écran B — Détail d'une séance. Se ferme avec la date à montrer au planning. */
import 'package:flutter/material.dart';

import '../app_state.dart';
import '../theme.dart';
import 'attendance_page.dart';
import 'changes_page.dart';
import 'lesson_log_page.dart';
import 'models.dart';
import 'widgets.dart';

class DetailPage extends StatefulWidget {
  const DetailPage({super.key, required this.state, required this.session});
  final AppState state;
  final Session session;
  @override
  State<DetailPage> createState() => _DetailPageState();
}

class _DetailPageState extends State<DetailPage> {
  int tab = 0;
  Session get s => widget.session;

  /// Rang de la séance parmi celles du même enseignement et du même groupe.
  (int, int) get rank {
    final series = widget.state.sessions
        .where(
          (x) =>
              x.demandId == s.demandId && x.groups == s.groups && !x.cancelled,
        )
        .toList();
    return (series.indexWhere((x) => x.id == s.id) + 1, series.length);
  }

  Future<void> openAttendance({bool summary = false}) async {
    await Navigator.of(context).push(
      epRoute<void>(
        AttendancePage(state: widget.state, session: s, summary: summary),
      ),
    );
    if (mounted) setState(() {});
  }

  Future<void> openChanges() async {
    ScaffoldMessenger.of(context).hideCurrentSnackBar();
    await Navigator.of(
      context,
    ).push(epRoute<void>(ChangesPage(state: widget.state)));
    if (mounted) setState(() {});
  }

  Future<void> askChange() async {
    final sent = await Navigator.of(
      context,
    ).push(epRoute<bool>(ChangeFormPage(state: widget.state, session: s)));
    if (!mounted) return;
    setState(() {});
    if (sent == true) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: const Text('Demande envoyée au responsable pédagogique.'),
          persist: false, // avec une action, il resterait affiché
          action: SnackBarAction(
            label: 'Voir',
            textColor: Ep.gold,
            onPressed: openChanges,
          ),
        ),
      );
    }
  }

  /// La demande ouverte s'il y en a une, sinon le formulaire.
  Widget? _change() {
    final state = widget.state;
    final open = state.openChange(s.sessionId);
    if (open != null) {
      return _Action(
        Icons.event_repeat_rounded,
        'Demande : ${open.action.$1.toLowerCase()}',
        openChanges,
        below: stagePill(open.stage),
      );
    }
    if (!state.canAskChange || !s.changeableAt(state.now())) return null;
    return _Action(
      Icons.event_repeat_rounded,
      s.lost ? 'Demander un rattrapage' : 'Demander un changement',
      askChange,
    );
  }

  @override
  Widget build(BuildContext context) {
    final change = _change();
    final window = s.windowAt(widget.state.now());
    final hint = s.cancelled
        ? 'Séance annulée : pas d’appel.'
        : switch (window) {
            CallWindow.before =>
              'Validation de l’appel à partir du ${shortDay(s.callOpens).toLowerCase()} à ${clock(s.callOpens)}.',
            CallWindow.after =>
              'Appel fermé depuis le ${shortDay(s.callCloses).toLowerCase()} à ${clock(s.callCloses)}.',
            CallWindow.open => null,
          };
    return Scaffold(
      appBar: AppBar(
        title: const Text('Détail du cours'),
        actions: [
          PopupMenuButton<String>(
            tooltip: 'Options',
            onSelected: (_) => Navigator.of(context).pop(s.start),
            itemBuilder: (_) => const [
              PopupMenuItem(
                value: 'planning',
                child: Text('Voir dans le planning'),
              ),
            ],
          ),
        ],
      ),
      body: SafeArea(
        top: false,
        bottom: false,
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 760),
            child: CustomScrollView(
              slivers: [
                SliverPadding(
                  padding: const EdgeInsets.fromLTRB(16, 4, 16, 0),
                  sliver: SliverList.list(
                    children: [
                      Reveal(child: _hero()),
                      const SizedBox(height: 16),
                      SegmentTabs(
                        labels: const [
                          'Informations',
                          'Ressources',
                          'Évaluations',
                        ],
                        index: tab,
                        onChanged: (i) => setState(() => tab = i),
                      ),
                      const SizedBox(height: 14),
                      AnimatedSwitcher(
                        duration: const Duration(milliseconds: 180),
                        child: switch (tab) {
                          0 => _infos(),
                          1 => const Notice(
                            'Les supports de cours ne sont pas encore gérés par EduPlan.',
                            key: ValueKey(1),
                            icon: Icons.folder_open_rounded,
                          ),
                          _ => const Notice(
                            'Les évaluations ne sont pas encore gérées par EduPlan.',
                            key: ValueKey(2),
                            icon: Icons.assignment_outlined,
                          ),
                        },
                      ),
                      const SizedBox(height: 18),
                      Reveal(
                        order: 2,
                        child: _PrimaryAction(
                          label: 'Faire l’appel de présence',
                          onTap: s.cancelled ? null : openAttendance,
                        ),
                      ),
                      if (hint != null)
                        Padding(
                          padding: const EdgeInsets.only(top: 6, left: 4),
                          child: Text(
                            hint,
                            style: const TextStyle(
                              fontSize: 12.5,
                              color: Ep.muted,
                            ),
                          ),
                        ),
                      const SizedBox(height: 10),
                      if (!s.lost)
                        Reveal(
                          order: 3,
                          child: _Action(
                            Icons.menu_book_outlined,
                            'Cahier de texte',
                            () => Navigator.of(context).push(
                              epRoute<void>(
                                LessonLogPage(state: widget.state, session: s),
                              ),
                            ),
                          ),
                        ),
                      if (change != null) Reveal(order: 3, child: change),
                      Reveal(
                        order: 3,
                        child: _Action(
                          Icons.fact_check_outlined,
                          'Consulter les présences',
                          () => openAttendance(summary: true),
                        ),
                      ),
                      const Reveal(
                        order: 4,
                        child: _Action(
                          Icons.upload_file_outlined,
                          'Ajouter un support de cours',
                          null,
                          note: 'Bientôt',
                        ),
                      ),
                      Reveal(
                        order: 5,
                        child: _Action(
                          Icons.calendar_month_outlined,
                          'Voir le planning du cours',
                          () => Navigator.of(context).pop(s.start),
                        ),
                      ),
                    ],
                  ),
                ),
                const SliverFillRemaining(
                  hasScrollBody: false,
                  child: Align(
                    alignment: Alignment.bottomCenter,
                    child: Padding(
                      padding: EdgeInsets.only(top: 8),
                      child: Wave(height: 72),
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

  /// Halo décoratif du bandeau.
  Widget _halo(double size, double alpha) => Container(
    width: size,
    height: size,
    decoration: BoxDecoration(
      shape: BoxShape.circle,
      color: Colors.white.withValues(alpha: alpha),
    ),
  );

  Widget _hero() => DecoratedBox(
    decoration: BoxDecoration(
      borderRadius: BorderRadius.circular(22),
      boxShadow: Ep.blueShadow,
    ),
    child: ClipRRect(
      borderRadius: BorderRadius.circular(22),
      child: DecoratedBox(
        decoration: const BoxDecoration(gradient: Ep.heroGradient),
        child: Stack(
          children: [
            Positioned(top: -56, right: -34, child: _halo(160, .07)),
            Positioned(bottom: -70, left: -40, child: _halo(150, .05)),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 14),
              child: _heroContent(),
            ),
          ],
        ),
      ),
    ),
  );

  Widget _heroContent() => Column(
    children: [
      Row(
        children: [
          SubjectTile(
            subjectIcon(s.modality),
            size: 56,
            background: const Color(0xFF1B4699),
            color: Colors.white,
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  s.course,
                  style: const TextStyle(
                    fontSize: 21,
                    height: 1.2,
                    fontWeight: FontWeight.w800,
                    color: Colors.white,
                  ),
                ),
                const SizedBox(height: 3),
                Text(
                  '${modalityLabel(s.modality)} · ${s.groups}',
                  style: const TextStyle(fontSize: 14, color: Colors.white),
                ),
              ],
            ),
          ),
        ],
      ),
      const Padding(
        padding: EdgeInsets.symmetric(vertical: 12),
        child: Divider(height: 1, color: Color(0x40FFFFFF)),
      ),
      Row(
        children: [
          Expanded(
            child: _white(Icons.calendar_today_outlined, dayLabel(s.start)),
          ),
          const SizedBox(width: 8),
          Expanded(child: _white(Icons.access_time_rounded, span(s))),
        ],
      ),
      const SizedBox(height: 10),
      Row(
        children: [
          Expanded(child: _white(Icons.location_on_outlined, s.roomLabel)),
          const SizedBox(width: 8),
          Expanded(
            child: FutureBuilder<Map<String, dynamic>>(
              future: widget.state.attendance(s.id),
              builder: (_, snap) {
                final n = (snap.data?['students'] as List?)?.length;
                return _white(
                  Icons.groups_outlined,
                  n == null ? 'Effectif…' : '$n étudiant${n > 1 ? 's' : ''}',
                );
              },
            ),
          ),
        ],
      ),
    ],
  );

  Widget _white(IconData icon, String text) =>
      Meta(icon, text, color: Colors.white, size: 13.5);

  Widget _infos() {
    final (n, total) = rank;
    return EpCard(
      key: const ValueKey(0),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 2),
      child: Column(
        children: [
          _InfoRow(Icons.description_outlined, 'Code', s.code),
          const Divider(height: 1),
          _InfoRow(Icons.event_outlined, 'Séance', 'Séance $n / $total'),
          const Divider(height: 1),
          _InfoRow(Icons.layers_outlined, 'Type', modalityLabel(s.modality)),
          const Divider(height: 1),
          _InfoRow(Icons.access_time_rounded, 'Volume', hoursLabel(s.duration)),
        ],
      ),
    );
  }
}

class _InfoRow extends StatelessWidget {
  const _InfoRow(this.icon, this.label, this.value);
  final IconData icon;
  final String label, value;
  @override
  Widget build(BuildContext context) => ConstrainedBox(
    constraints: const BoxConstraints(minHeight: 44),
    child: Row(
      children: [
        SubjectTile(icon, size: 30),
        const SizedBox(width: 12),
        Expanded(
          flex: 2,
          child: Text(
            label,
            style: const TextStyle(fontWeight: FontWeight.w700, color: Ep.ink),
          ),
        ),
        Expanded(
          flex: 3,
          child: Text(value, style: const TextStyle(color: Ep.ink)),
        ),
      ],
    ),
  );
}

class _PrimaryAction extends StatefulWidget {
  const _PrimaryAction({required this.label, required this.onTap});
  final String label;
  final VoidCallback? onTap;
  @override
  State<_PrimaryAction> createState() => _PrimaryActionState();
}

class _PrimaryActionState extends State<_PrimaryAction> {
  bool down = false;

  @override
  Widget build(BuildContext context) {
    final enabled = widget.onTap != null;
    final radius = BorderRadius.circular(16);
    return Opacity(
      opacity: enabled ? 1 : .45,
      child: AnimatedScale(
        scale: down ? .97 : 1,
        duration: const Duration(milliseconds: 130),
        curve: Ep.curve,
        // l'ombre est hors du Material, qui la couperait en rectangle
        child: DecoratedBox(
          decoration: BoxDecoration(
            borderRadius: radius,
            boxShadow: enabled ? Ep.blueShadow : null,
          ),
          child: Material(
            color: Colors.transparent,
            child: Ink(
              height: 56,
              decoration: BoxDecoration(
                gradient: Ep.buttonGradient,
                borderRadius: radius,
              ),
              child: InkWell(
                borderRadius: radius,
                onTap: widget.onTap,
                onHighlightChanged: (v) => setState(() => down = v),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 18),
                  child: Row(
                    children: [
                      const Icon(
                        Icons.how_to_reg_outlined,
                        color: Colors.white,
                        size: 28,
                      ),
                      const SizedBox(width: 14),
                      Expanded(
                        child: Text(
                          widget.label,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.w700,
                            color: Colors.white,
                          ),
                        ),
                      ),
                      const Icon(
                        Icons.arrow_forward_rounded,
                        color: Colors.white,
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _Action extends StatelessWidget {
  const _Action(this.icon, this.label, this.onTap, {this.note, this.below});
  final IconData icon;
  final String label;
  final VoidCallback? onTap;
  final String? note;
  final Widget? below;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 10),
    child: Opacity(
      opacity: onTap == null ? .55 : 1,
      child: EpCard(
        radius: 13,
        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
        onTap: onTap,
        child: Row(
          children: [
            Icon(icon, color: Ep.navy),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    label,
                    style: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w600,
                      color: Ep.ink,
                    ),
                  ),
                  if (below != null) ...[const SizedBox(height: 6), below!],
                ],
              ),
            ),
            if (note != null) Pill(note!, color: Ep.muted),
            if (onTap != null)
              const Icon(Icons.chevron_right_rounded, color: Ep.navy),
          ],
        ),
      ),
    ),
  );
}
