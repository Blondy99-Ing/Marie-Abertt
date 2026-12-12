/* Écran B — Détail d'une séance. Se ferme avec la date à montrer au planning. */
import 'package:flutter/material.dart';

import '../app_state.dart';
import '../theme.dart';
import 'attendance_page.dart';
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
              x.demandId == s.demandId &&
              x.groups == s.groups &&
              !x.cancelled,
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

  @override
  Widget build(BuildContext context) {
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
                      _hero(),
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
                      _PrimaryAction(
                        label: 'Faire l’appel de présence',
                        onTap: s.cancelled ? null : openAttendance,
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
                      _Action(
                        Icons.fact_check_outlined,
                        'Consulter les présences',
                        () => openAttendance(summary: true),
                      ),
                      const _Action(
                        Icons.upload_file_outlined,
                        'Ajouter un support de cours',
                        null,
                        note: 'Bientôt',
                      ),
                      _Action(
                        Icons.calendar_month_outlined,
                        'Voir le planning du cours',
                        () => Navigator.of(context).pop(s.start),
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

  Widget _hero() => Container(
    padding: const EdgeInsets.fromLTRB(16, 16, 16, 14),
    decoration: BoxDecoration(
      gradient: Ep.heroGradient,
      borderRadius: BorderRadius.circular(18),
      boxShadow: Ep.cardShadow,
    ),
    child: Column(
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
    ),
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
        Icon(icon, size: 20, color: Ep.blue),
        const SizedBox(width: 14),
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

class _PrimaryAction extends StatelessWidget {
  const _PrimaryAction({required this.label, required this.onTap});
  final String label;
  final VoidCallback? onTap;
  @override
  Widget build(BuildContext context) => Opacity(
    opacity: onTap == null ? .45 : 1,
    child: Material(
      color: Colors.transparent,
      child: Ink(
        height: 56,
        decoration: BoxDecoration(
          gradient: Ep.buttonGradient,
          borderRadius: BorderRadius.circular(13),
        ),
        child: InkWell(
          borderRadius: BorderRadius.circular(13),
          onTap: onTap,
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
                    label,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w700,
                      color: Colors.white,
                    ),
                  ),
                ),
                const Icon(Icons.chevron_right_rounded, color: Colors.white),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}

class _Action extends StatelessWidget {
  const _Action(this.icon, this.label, this.onTap, {this.note});
  final IconData icon;
  final String label;
  final VoidCallback? onTap;
  final String? note;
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
              child: Text(
                label,
                style: const TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w600,
                  color: Ep.ink,
                ),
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
