/* Onglets Planning, Cours, Présences et Profil. */
import 'package:flutter/material.dart';

import '../app_state.dart';
import '../theme.dart';
import 'availability_page.dart';
import 'changes_page.dart';
import 'hours_page.dart';
import 'models.dart';
import 'widgets.dart';

class _TabPage extends StatelessWidget {
  const _TabPage({
    required this.title,
    required this.children,
    required this.onRefresh,
  });
  final String title;
  final List<Widget> children;
  final Future<void> Function() onRefresh;
  @override
  Widget build(BuildContext context) => RefreshIndicator(
    onRefresh: onRefresh,
    child: ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 16),
      children: [
        Text(
          title,
          style: const TextStyle(
            fontSize: 24,
            fontWeight: FontWeight.w800,
            color: Ep.ink,
          ),
        ),
        const SizedBox(height: 14),
        ...children,
      ],
    ),
  );
}

Widget _section(String text) => Padding(
  padding: const EdgeInsets.only(top: 8, bottom: 8),
  child: Text(
    text,
    style: const TextStyle(
      fontSize: 16,
      fontWeight: FontWeight.w700,
      color: Ep.ink,
    ),
  ),
);

class PlanningTab extends StatelessWidget {
  const PlanningTab({
    super.key,
    required this.state,
    required this.day,
    required this.onDay,
    required this.onOpen,
    required this.onAbsences,
    required this.onRefresh,
  });
  final AppState state;
  final VoidCallback onAbsences;

  /// Un jour quelconque de la semaine affichée.
  final DateTime day;
  final ValueChanged<DateTime> onDay;
  final ValueChanged<Session> onOpen;
  final Future<void> Function() onRefresh;

  @override
  Widget build(BuildContext context) {
    final monday = DateTime(day.year, day.month, day.day - (day.weekday - 1));
    final next = DateTime(monday.year, monday.month, monday.day + 7);
    final week = state.sessions
        .where((s) => !s.start.isBefore(monday) && s.start.isBefore(next))
        .toList();
    final open = state.changes.where((c) => !c.closed).length;
    return _TabPage(
      title: 'Planning',
      onRefresh: onRefresh,
      children: [
        if (state.canAskChange)
          LinkCard(
            Icons.event_repeat_rounded,
            'Mes demandes',
            note: open > 0 ? '$open en cours' : null,
            onTap: () => Navigator.of(
              context,
            ).push(epRoute<void>(ChangesPage(state: state))),
          ),
        LinkCard(
          Icons.event_busy_outlined,
          'Déclarer une absence',
          onTap: onAbsences,
        ),
        EpCard(
          padding: const EdgeInsets.all(4),
          child: Row(
            children: [
              IconButton(
                tooltip: 'Semaine précédente',
                onPressed: () =>
                    onDay(DateTime(monday.year, monday.month, monday.day - 7)),
                icon: const Icon(Icons.chevron_left_rounded),
              ),
              Expanded(
                child: Text(
                  'Semaine du ${dayLabel(monday).substring(5)}',
                  textAlign: TextAlign.center,
                  style: const TextStyle(fontWeight: FontWeight.w700),
                ),
              ),
              IconButton(
                tooltip: 'Semaine suivante',
                onPressed: () => onDay(next),
                icon: const Icon(Icons.chevron_right_rounded),
              ),
            ],
          ),
        ),
        const SizedBox(height: 6),
        if (week.isEmpty) const Notice('Aucun cours publié cette semaine.'),
        for (var i = 0; i < week.length; i++) ...[
          if (i == 0 || !sameDay(week[i].start, week[i - 1].start))
            _section(dayLabel(week[i].start)),
          SessionCard(
            session: week[i],
            now: state.now(),
            onTap: () => onOpen(week[i]),
          ),
        ],
      ],
    );
  }
}

class CoursesTab extends StatelessWidget {
  const CoursesTab({
    super.key,
    required this.state,
    required this.onOpen,
    required this.onRefresh,
  });
  final AppState state;
  final ValueChanged<Session> onOpen;
  final Future<void> Function() onRefresh;

  @override
  Widget build(BuildContext context) {
    final now = state.now();
    final series = <String, List<Session>>{};
    for (final s in state.sessions.where((s) => !s.cancelled)) {
      series.putIfAbsent('${s.demandId}|${s.groups}', () => []).add(s);
    }
    final rows = series.values.toList()
      ..sort((a, b) => a.first.course.compareTo(b.first.course));
    return _TabPage(
      title: 'Mes cours',
      onRefresh: onRefresh,
      children: [
        LinkCard(
          Icons.timelapse_rounded,
          'Mes heures',
          onTap: () => Navigator.of(
            context,
          ).push(epRoute<void>(HoursPage(state: state))),
        ),
        if (rows.isEmpty) const Notice('Aucun cours publié.'),
        for (final list in rows)
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: EpCard(
              onTap: () => onOpen(
                list.firstWhere(
                  (s) => s.end.isAfter(now),
                  orElse: () => list.last,
                ),
              ),
              child: Row(
                children: [
                  SubjectTile(subjectIcon(list.first.modality)),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          list.first.course,
                          style: const TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.w700,
                            color: Ep.ink,
                          ),
                        ),
                        Text(
                          '${list.first.code} · ${list.first.modality} · ${list.first.groups}',
                          style: const TextStyle(
                            fontSize: 12.5,
                            color: Ep.muted,
                          ),
                        ),
                        _Progress(
                          list.where((s) => s.doneAt(now)).length,
                          list.length,
                        ),
                      ],
                    ),
                  ),
                  const Icon(
                    Icons.chevron_right_rounded,
                    color: Color(0xFF8A9BC0),
                  ),
                ],
              ),
            ),
          ),
      ],
    );
  }
}

/// Avancement d'un enseignement : séances passées sur le total publié.
class _Progress extends StatelessWidget {
  const _Progress(this.done, this.total);
  final int done, total;
  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      const SizedBox(height: 10),
      ExcludeSemantics(
        child: ClipRRect(
          borderRadius: BorderRadius.circular(3),
          child: LinearProgressIndicator(
            value: total == 0 ? 0 : done / total,
            minHeight: 5,
            color: Ep.blue,
            backgroundColor: Ep.infoBg,
          ),
        ),
      ),
      const SizedBox(height: 6),
      Text(
        '$done séance${done > 1 ? 's faites' : ' faite'} sur $total',
        style: const TextStyle(
          fontSize: 12.5,
          color: Ep.muted,
          fontFeatures: Ep.tabular,
        ),
      ),
    ],
  );
}

class AttendanceTab extends StatelessWidget {
  const AttendanceTab({
    super.key,
    required this.state,
    required this.onCall,
    required this.onRefresh,
  });
  final AppState state;
  final ValueChanged<Session> onCall;
  final Future<void> Function() onRefresh;

  @override
  Widget build(BuildContext context) {
    final now = state.now();
    final all = state.sessions.where((s) => !s.cancelled).toList();
    final open = all.where((s) => s.windowAt(now) == CallWindow.open).toList();
    final past = all
        .where((s) => s.windowAt(now) == CallWindow.after)
        .toList()
        .reversed
        .take(10)
        .toList();
    final coming = all
        .where((s) => s.windowAt(now) == CallWindow.before)
        .take(3)
        .toList();
    Widget card(Session s) => SessionCard(
      session: s,
      now: now,
      showDay: true,
      onTap: () => onCall(s),
    );
    return _TabPage(
      title: 'Présences',
      onRefresh: onRefresh,
      children: [
        _section('Appel ouvert maintenant'),
        if (open.isEmpty)
          const Text(
            'Aucune séance n’est ouverte à l’appel.',
            style: TextStyle(color: Ep.muted),
          ),
        ...open.map(card),
        if (coming.isNotEmpty) _section('À préparer'),
        ...coming.map(card),
        if (past.isNotEmpty) _section('Séances passées'),
        ...past.map(card),
      ],
    );
  }
}

class ProfileTab extends StatelessWidget {
  const ProfileTab({
    super.key,
    required this.state,
    required this.onAbsences,
    required this.onRefresh,
  });
  final AppState state;
  final VoidCallback onAbsences;
  final Future<void> Function() onRefresh;

  @override
  Widget build(BuildContext context) {
    final p = state.profile ?? const <String, dynamic>{};
    final full =
        '${p['title'] ?? ''} ${p['first_name'] ?? ''} ${p['last_name'] ?? ''}'
            .trim();
    Widget info(IconData icon, String label, Object? value) => ListTile(
      contentPadding: EdgeInsets.zero,
      visualDensity: const VisualDensity(vertical: -3),
      leading: Icon(icon, color: Ep.blue),
      title: Text(label, style: const TextStyle(fontSize: 12, color: Ep.muted)),
      subtitle: Text(
        value?.toString().isNotEmpty == true
            ? value.toString()
            : 'Non renseigné',
        style: const TextStyle(fontWeight: FontWeight.w700, color: Ep.ink),
      ),
    );
    return _TabPage(
      title: 'Profil',
      onRefresh: onRefresh,
      children: [
        EpCard(
          padding: const EdgeInsets.all(20),
          child: Column(
            children: [
              CircleAvatar(
                radius: 38,
                backgroundColor: Ep.lightBlue,
                child: Text(
                  initialsOf(
                    '${p['first_name'] ?? ''} ${p['last_name'] ?? ''}',
                  ),
                  style: const TextStyle(
                    fontSize: 24,
                    fontWeight: FontWeight.w800,
                    color: Ep.royal,
                  ),
                ),
              ),
              const SizedBox(height: 12),
              Text(
                full,
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontSize: 21,
                  fontWeight: FontWeight.w800,
                  color: Ep.ink,
                ),
              ),
              Text(
                state.me?['tenant_name']?.toString() ?? '',
                style: const TextStyle(color: Ep.muted),
              ),
              const SizedBox(height: 12),
              info(Icons.badge_outlined, 'Matricule', p['employee_code']),
              info(Icons.mail_outline_rounded, 'Courriel', state.me?['email']),
              info(Icons.phone_outlined, 'Téléphone', p['phone']),
            ],
          ),
        ),
        if (state.alerts case final on?) ...[
          const SizedBox(height: 12),
          EpCard(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                SubjectTile(
                  on
                      ? Icons.notifications_active_outlined
                      : Icons.notifications_off_outlined,
                  size: 40,
                  color: on ? Ep.success : Ep.error,
                  background: on ? Ep.successBg : Ep.errorBg,
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        on ? 'Alertes activées' : 'Alertes bloquées',
                        style: const TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w700,
                          color: Ep.ink,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        on
                            ? 'Vous êtes prévenu même quand EduPlan est fermé.'
                            : 'Autorisez les notifications d’EduPlan dans les réglages du téléphone, puis revenez ici.',
                        style: const TextStyle(
                          fontSize: 13.5,
                          height: 1.4,
                          color: Ep.muted,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ],
        const SizedBox(height: 12),
        OutlinedButton.icon(
          onPressed: () => Navigator.of(context).push(
            epRoute<void>(
              Scaffold(
                appBar: AppBar(title: const Text('Mes disponibilités')),
                body: AvailabilityPage(state: state),
              ),
            ),
          ),
          icon: const Icon(Icons.schedule_rounded),
          label: const Text('Mes disponibilités'),
        ),
        const SizedBox(height: 10),
        OutlinedButton.icon(
          onPressed: onAbsences,
          icon: const Icon(Icons.event_busy_outlined),
          label: const Text('Mes absences'),
        ),
        const SizedBox(height: 10),
        OutlinedButton.icon(
          onPressed: state.signOut,
          style: OutlinedButton.styleFrom(foregroundColor: Ep.error),
          icon: const Icon(Icons.logout_rounded),
          label: const Text('Se déconnecter'),
        ),
      ],
    );
  }
}
