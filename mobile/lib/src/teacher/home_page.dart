/* Écran A — Accueil : la journée en cours, et rien d'autre.
   Les autres jours se consultent dans l'onglet Planning. */
import 'dart:async';

import 'package:flutter/material.dart';

import '../app_state.dart';
import '../theme.dart';
import 'models.dart';
import 'widgets.dart';

class HomePage extends StatefulWidget {
  const HomePage({
    super.key,
    required this.state,
    required this.onOpen,
    required this.onCall,
    required this.onPlanning,
    required this.onProfile,
    required this.onBell,
    required this.onMessages,
    required this.onRefresh,
  });
  final AppState state;
  final ValueChanged<Session> onOpen, onCall;
  final ValueChanged<DateTime> onPlanning;
  final VoidCallback onProfile, onBell, onMessages;
  final Future<void> Function() onRefresh;
  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  /// Feuilles d'appel du jour ; null = lecture impossible (hors ligne…).
  Map<String, Roll?> rolls = const {};
  Timer? tick;

  @override
  void initState() {
    super.initState();
    load();
    // le compte à rebours, l'état des cours et le passage à minuit
    tick = Timer.periodic(const Duration(seconds: 30), (_) => load());
  }

  @override
  void didUpdateWidget(HomePage old) {
    super.didUpdateWidget(old);
    load(); // après une actualisation ou un appel validé
  }

  @override
  void dispose() {
    tick?.cancel();
    super.dispose();
  }

  List<Session> get today {
    final now = widget.state.now();
    return widget.state.sessions.where((s) => sameDay(s.start, now)).toList();
  }

  Future<void> load() async {
    final entries = await Future.wait(
      today.where((s) => !s.cancelled).map((s) async {
        try {
          return MapEntry(
            s.id,
            Roll.fromJson(await widget.state.attendance(s.id)),
          );
        } catch (_) {
          return MapEntry<String, Roll?>(s.id, rolls[s.id]);
        }
      }),
    );
    if (mounted) setState(() => rolls = Map.fromEntries(entries));
  }

  @override
  Widget build(BuildContext context) {
    final now = widget.state.now();
    final all = widget.state.sessions;
    final list = all.where((s) => sameDay(s.start, now)).toList();
    final next = upcoming(all, now);
    final p = widget.state.profile ?? const <String, dynamic>{};
    final name =
        '${p['title'] ?? ''} ${p['first_name'] ?? ''} ${(p['last_name'] ?? '').toString().toUpperCase()}'
            .trim();
    return Column(
      children: [
        _Header(
          initials: initialsOf(
            '${p['first_name'] ?? ''} ${p['last_name'] ?? ''}',
          ),
          state: widget.state,
          onProfile: widget.onProfile,
          onBell: widget.onBell,
          onMessages: widget.onMessages,
        ),
        Expanded(
          child: RefreshIndicator(
            onRefresh: widget.onRefresh,
            child: ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.fromLTRB(16, 18, 16, 20),
              children: [
                FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.centerLeft,
                  child: Text.rich(
                    TextSpan(
                      text: now.hour < 18 ? 'Bonjour, ' : 'Bonsoir, ',
                      children: [
                        TextSpan(
                          text: name,
                          style: const TextStyle(fontWeight: FontWeight.w800),
                        ),
                      ],
                    ),
                    style: const TextStyle(
                      fontSize: 23,
                      height: 1.2,
                      fontWeight: FontWeight.w500,
                      color: Ep.ink,
                    ),
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  fullDay(now),
                  style: const TextStyle(fontSize: 14.5, color: Ep.muted),
                ),
                const SizedBox(height: 16),
                Reveal(
                  child: _DayPanel(all: all, sessions: list, now: now),
                ),
                if (list.isEmpty && next != null) ...[
                  const SizedBox(height: 14),
                  OutlinedButton(
                    onPressed: () => widget.onPlanning(next.start),
                    child: const Text('Voir dans le planning'),
                  ),
                ],
                if (list.isNotEmpty) ...[
                  const SizedBox(height: 24),
                  const Text(
                    'Mes cours du jour',
                    style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w700,
                      color: Ep.ink,
                    ),
                  ),
                  const SizedBox(height: 12),
                  for (var i = 0; i < list.length; i++)
                    Reveal(
                      key: ValueKey(list[i].id),
                      order: 1 + i,
                      child: _TimelineItem(
                        session: list[i],
                        roll: rolls[list[i].id],
                        loaded: rolls.containsKey(list[i].id),
                        now: now,
                        first: i == 0,
                        last: i == list.length - 1,
                        onOpen: () => widget.onOpen(list[i]),
                        onCall: () => widget.onCall(list[i]),
                      ),
                    ),
                ],
              ],
            ),
          ),
        ),
      ],
    );
  }
}

/// Où en est la journée, puis les cours prévus et faits du jour et du mois.
class _DayPanel extends StatelessWidget {
  const _DayPanel({
    required this.all,
    required this.sessions,
    required this.now,
  });

  /// Tout le planning (pour le mois), et les seules séances du jour.
  final List<Session> all, sessions;
  final DateTime now;

  @override
  Widget build(BuildContext context) {
    final active = sessions.where((s) => !s.cancelled).toList();
    final current = active
        .where((s) => s.statusAt(now) == CourseStatus.inProgress)
        .firstOrNull;
    final next = active.where((s) => s.start.isAfter(now)).firstOrNull;
    final done = active.where((s) => s.doneAt(now)).length;
    final month = all.where(
      (s) =>
          !s.cancelled &&
          s.start.year == now.year &&
          s.start.month == now.month,
    );
    final nextDay = upcoming(all, now);
    final total = active.fold(Duration.zero, (sum, s) => sum + s.duration);
    final elapsed = active.fold(
      Duration.zero,
      (sum, s) => sum + s.elapsed(now),
    );

    final (title, detail) = switch ((current, next)) {
      (final s?, _) => (
        'Fin du cours dans ${countdown(s.end.difference(now))}',
        '${s.roomLabel} · ${s.course}',
      ),
      (_, final s?) => (
        '${s == active.first ? 'Premier' : 'Prochain'} cours dans ${countdown(s.start.difference(now))}',
        '${s.roomLabel} · ${s.course}',
      ),
      _ when sessions.isEmpty => (
        'Aucun cours aujourd’hui',
        nextDay == null
            ? 'Aucun cours à venir n’est publié.'
            : 'Prochain cours : ${fullDay(nextDay.start).toLowerCase()} à ${clock(nextDay.start)}\n${nextDay.roomLabel} · ${nextDay.course}',
      ),
      _ when active.isEmpty => (
        'Cours annulés',
        'Toutes les séances du jour sont annulées.',
      ),
      _ => ('Journée terminée', 'Vous n’avez plus de cours aujourd’hui.'),
    };

    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(22),
        gradient: Ep.heroGradient,
        boxShadow: Ep.blueShadow,
      ),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(18, 18, 18, 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              title,
              style: const TextStyle(
                fontSize: 20,
                height: 1.25,
                fontWeight: FontWeight.w700,
                color: Colors.white,
                fontFeatures: Ep.tabular,
              ),
            ),
            const SizedBox(height: 3),
            Text(
              detail,
              maxLines: sessions.isEmpty ? 4 : 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                fontSize: 13.5,
                height: 1.4,
                color: Ep.onNavy,
              ),
            ),
            if (active.isNotEmpty) ...[
              const SizedBox(height: 16),
              _DayBar(sessions: active, now: now),
              const SizedBox(height: 7),
              Row(
                children: [
                  Text(clock(active.first.start), style: _small),
                  Expanded(
                    child: Text(
                      elapsed == Duration.zero
                          ? '${countdown(total)} de cours'
                          : '${countdown(elapsed, up: false)} sur ${countdown(total)}',
                      textAlign: TextAlign.center,
                      overflow: TextOverflow.ellipsis,
                      style: _small,
                    ),
                  ),
                  Text(clock(dayEnd(active)), style: _small),
                ],
              ),
            ],
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 14),
              child: Divider(height: 1, color: Color(0x2EFFFFFF)),
            ),
            IntrinsicHeight(
              child: Row(
                children: [
                  _Period('Aujourd’hui', total: active.length, done: done),
                  const VerticalDivider(width: 33, color: Color(0x2EFFFFFF)),
                  _Period(
                    'Ce mois',
                    total: month.length,
                    done: month.where((s) => s.doneAt(now)).length,
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  static const _small = TextStyle(
    fontSize: 12,
    color: Ep.onNavy,
    fontFeatures: Ep.tabular,
  );
}

/// Un segment par cours, long comme sa durée, rempli à mesure du temps.
class _DayBar extends StatelessWidget {
  const _DayBar({required this.sessions, required this.now});
  final List<Session> sessions;
  final DateTime now;
  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    child: TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: 1),
      duration: MediaQuery.disableAnimationsOf(context)
          ? Duration.zero
          : const Duration(milliseconds: 900),
      curve: Ep.curve,
      builder: (_, t, _) => Row(
        children: [
          for (var i = 0; i < sessions.length; i++) ...[
            if (i > 0) const SizedBox(width: 4),
            Expanded(
              flex: sessions[i].duration.inMinutes.clamp(1, 1440),
              child: ClipRRect(
                borderRadius: BorderRadius.circular(3),
                child: Container(
                  height: 6,
                  color: const Color(0x33FFFFFF),
                  alignment: Alignment.centerLeft,
                  child: FractionallySizedBox(
                    widthFactor: sessions[i].progress(now) * t,
                    child: const ColoredBox(
                      color: Ep.gold,
                      child: SizedBox.expand(),
                    ),
                  ),
                ),
              ),
            ),
          ],
        ],
      ),
    ),
  );
}

/// Cours prévus et cours faits sur une période.
class _Period extends StatelessWidget {
  const _Period(this.label, {required this.total, required this.done});
  final String label;
  final int total, done;

  @override
  Widget build(BuildContext context) => Expanded(
    child: Semantics(
      container: true,
      label: '$label : $total cours, dont $done fait${done > 1 ? 's' : ''}',
      excludeSemantics: true,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w600,
              color: Colors.white,
            ),
          ),
          const SizedBox(height: 6),
          Row(
            children: [
              _figure(total, 'Cours', Colors.white),
              const SizedBox(width: 8),
              // l'or désigne ce qui est fait, comme sur la barre
              _figure(done, done > 1 ? 'Faits' : 'Fait', Ep.gold),
            ],
          ),
        ],
      ),
    ),
  );

  Widget _figure(int value, String unit, Color color) => Expanded(
    child: FittedBox(
      fit: BoxFit.scaleDown,
      alignment: Alignment.centerLeft,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            '$value',
            style: TextStyle(
              fontSize: 26,
              height: 1.15,
              fontWeight: FontWeight.w700,
              color: color,
              fontFeatures: Ep.tabular,
            ),
          ),
          Text(unit, style: const TextStyle(fontSize: 12, color: Ep.onNavy)),
        ],
      ),
    ),
  );
}

/// Un cours sur la ligne de temps : heure, repère d'état, carte.
class _TimelineItem extends StatelessWidget {
  const _TimelineItem({
    required this.session,
    required this.roll,
    required this.loaded,
    required this.now,
    required this.first,
    required this.last,
    required this.onOpen,
    required this.onCall,
  });
  final Session session;
  final Roll? roll;
  final bool loaded, first, last;
  final DateTime now;
  final VoidCallback onOpen, onCall;

  static const _nodeTop = 17.0, _node = 16.0;

  @override
  Widget build(BuildContext context) {
    final status = session.statusAt(now);
    final past = status == CourseStatus.completed;
    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SizedBox(
            width: 43,
            child: Padding(
              padding: const EdgeInsets.only(top: 15),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  _hour(session.start, past ? Ep.muted : Ep.ink, true),
                  const SizedBox(height: 1),
                  _hour(session.end, Ep.muted, false),
                ],
              ),
            ),
          ),
          SizedBox(
            width: 28,
            child: Stack(
              children: [
                Positioned(
                  left: 11,
                  width: 2,
                  top: first ? _nodeTop + _node / 2 : 0,
                  bottom: last ? null : 0,
                  height: last ? _nodeTop + _node / 2 : null,
                  child: first && last
                      ? const SizedBox.shrink()
                      : const ColoredBox(color: Color(0xFFD3DEF3)),
                ),
                Positioned(left: 4, top: _nodeTop, child: _dot(status)),
              ],
            ),
          ),
          Expanded(
            child: Padding(
              padding: EdgeInsets.only(bottom: last ? 0 : 12),
              child: EpCard(
                onTap: onOpen,
                padding: const EdgeInsets.fromLTRB(14, 13, 14, 14),
                border: status == CourseStatus.inProgress
                    ? const Color(0xFF8DB4F7)
                    : Ep.border,
                child: _content(status),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _hour(DateTime d, Color color, bool strong) => FittedBox(
    fit: BoxFit.scaleDown,
    alignment: Alignment.centerLeft,
    child: Text(
      clock(d),
      style: TextStyle(
        fontSize: strong ? 14.5 : 12.5,
        fontWeight: strong ? FontWeight.w700 : FontWeight.w400,
        color: color,
        fontFeatures: Ep.tabular,
      ),
    ),
  );

  Widget _dot(CourseStatus status) {
    final (fill, line, icon) = switch (status) {
      CourseStatus.inProgress => (Ep.blue, Ep.blue, null),
      CourseStatus.completed when session.missed => (
        Ep.error,
        Ep.error,
        Icons.close_rounded,
      ),
      CourseStatus.completed => (Ep.success, Ep.success, Icons.check_rounded),
      CourseStatus.cancelled => (Ep.error, Ep.error, Icons.close_rounded),
      CourseStatus.upcoming => (Ep.page, const Color(0xFF9DB2DC), null),
    };
    return Container(
      width: _node,
      height: _node,
      decoration: BoxDecoration(
        color: fill,
        shape: BoxShape.circle,
        border: Border.all(color: line, width: 2),
        // un anneau clair détache le repère de la ligne
        boxShadow: [
          BoxShadow(
            color: status == CourseStatus.inProgress
                ? const Color(0x33075BE6)
                : Ep.page,
            spreadRadius: 4,
          ),
        ],
      ),
      child: icon == null ? null : Icon(icon, size: 11, color: Colors.white),
    );
  }

  Widget _content(CourseStatus status) {
    final n = roll?.total;
    final cancelled = status == CourseStatus.cancelled;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          session.course,
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
            fontSize: 16,
            height: 1.3,
            fontWeight: FontWeight.w700,
            color: cancelled ? Ep.muted : Ep.ink,
            decoration: cancelled ? TextDecoration.lineThrough : null,
          ),
        ),
        const SizedBox(height: 2),
        Row(
          children: [
            Expanded(
              child: Text(
                '${modalityLabel(session.modality)} · ${session.groups}',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(fontSize: 13, color: Ep.muted),
              ),
            ),
            if (cancelled || status == CourseStatus.inProgress) ...[
              const SizedBox(width: 8),
              statusPill(status),
            ],
          ],
        ),
        const SizedBox(height: 10),
        Wrap(
          spacing: 16,
          runSpacing: 6,
          children: [
            Meta(
              Icons.location_on_outlined,
              session.roomLabel,
              color: Ep.ink,
              weight: FontWeight.w600,
            ),
            if (n != null && n > 0)
              Meta(Icons.groups_outlined, '$n étudiant${n > 1 ? 's' : ''}'),
          ],
        ),
        ..._call(),
      ],
    );
  }

  /// Où en est l'appel de ce cours, ou le bouton pour le faire.
  List<Widget> _call() {
    if (session.cancelled) return const [];
    Widget line(IconData icon, String text, Color color) => Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Meta(icon, text, color: color, weight: FontWeight.w500),
    );
    if (session.missed) {
      return [line(Icons.event_busy_outlined, 'Cours non assuré', Ep.error)];
    }
    final r = roll;
    if (r != null && r.closed) {
      return [
        line(
          Icons.check_circle_outline_rounded,
          'Appel fait · ${r.present}/${r.total} présents',
          Ep.success,
        ),
      ];
    }
    if (r != null && r.total == 0) {
      return [
        line(Icons.info_outline_rounded, 'Aucun étudiant inscrit', Ep.muted),
      ];
    }
    return switch (session.windowAt(now)) {
      CallWindow.before => [
        line(
          Icons.how_to_reg_outlined,
          'Appel dès ${clock(session.callOpens)}',
          Ep.muted,
        ),
      ],
      CallWindow.open => [
        const SizedBox(height: 14),
        SizedBox(
          width: double.infinity,
          child: FilledButton.icon(
            onPressed: onCall,
            icon: const Icon(Icons.how_to_reg_outlined, size: 20),
            label: const Text('Faire l’appel'),
          ),
        ),
      ],
      CallWindow.after when r != null => [
        line(Icons.error_outline_rounded, 'Appel non fait', Ep.error),
      ],
      CallWindow.after when loaded => [
        line(Icons.cloud_off_rounded, 'Présences indisponibles', Ep.muted),
      ],
      CallWindow.after => const [],
    };
  }
}

class _Header extends StatelessWidget {
  const _Header({
    required this.initials,
    required this.state,
    required this.onProfile,
    required this.onBell,
    required this.onMessages,
  });
  final String initials;
  final AppState state;
  final VoidCallback onProfile, onBell, onMessages;
  @override
  Widget build(BuildContext context) => Container(
    decoration: const BoxDecoration(
      color: Colors.white,
      borderRadius: BorderRadius.vertical(bottom: Radius.circular(20)),
      boxShadow: Ep.cardShadow,
    ),
    padding: const EdgeInsets.fromLTRB(16, 8, 14, 10),
    child: Row(
      children: [
        Image.asset('assets/logo.png', width: 50, excludeFromSemantics: true),
        const SizedBox(width: 8),
        const Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text.rich(
                TextSpan(
                  text: 'Edu',
                  children: [
                    TextSpan(
                      text: 'Plan',
                      style: TextStyle(color: Ep.blue),
                    ),
                  ],
                ),
                style: TextStyle(
                  fontSize: 22,
                  height: 1.1,
                  fontWeight: FontWeight.w800,
                  color: Ep.navy,
                ),
              ),
              FittedBox(
                fit: BoxFit.scaleDown,
                child: Text(
                  'Espace Enseignant',
                  style: TextStyle(fontSize: 12.5, color: Ep.navy),
                ),
              ),
            ],
          ),
        ),
        if (state.canWrite)
          BadgeIcon(
            Icons.forum_outlined,
            label: 'Messages',
            count: state.unreadMessages,
            onPressed: onMessages,
          ),
        BadgeIcon(
          Icons.notifications_none_rounded,
          label: 'Notifications',
          count: state.unreadNotifications,
          onPressed: onBell,
        ),
        const SizedBox(width: 6),
        Semantics(
          button: true,
          label: 'Mon profil',
          child: InkWell(
            customBorder: const CircleBorder(),
            onTap: onProfile,
            child: CircleAvatar(
              radius: 22,
              backgroundColor: Ep.lightBlue,
              child: Text(
                initials,
                style: const TextStyle(
                  fontWeight: FontWeight.w800,
                  color: Ep.royal,
                ),
              ),
            ),
          ),
        ),
      ],
    ),
  );
}
