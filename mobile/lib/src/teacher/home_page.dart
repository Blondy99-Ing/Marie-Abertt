/* Écran A — Accueil : les cours d'un jour. */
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
    required this.onProfile,
    required this.onRefresh,
  });
  final AppState state;
  final ValueChanged<Session> onOpen;
  final VoidCallback onProfile;
  final Future<void> Function() onRefresh;
  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  late DateTime day = DateUtils.dateOnly(widget.state.now());
  final scroll = ScrollController();

  @override
  void dispose() {
    scroll.dispose();
    super.dispose();
  }

  void show(DateTime d) {
    setState(() => day = DateUtils.dateOnly(d));
    if (scroll.hasClients) scroll.jumpTo(0);
  }

  String get dayName {
    final delta = day.difference(DateUtils.dateOnly(widget.state.now()));
    return switch ((delta.inHours / 24).round()) {
      0 => 'Aujourd’hui',
      1 => 'Demain',
      -1 => 'Hier',
      _ => const [
        'Lundi',
        'Mardi',
        'Mercredi',
        'Jeudi',
        'Vendredi',
        'Samedi',
        'Dimanche',
      ][day.weekday - 1],
    };
  }

  @override
  Widget build(BuildContext context) {
    final now = widget.state.now();
    final all = widget.state.sessions;
    final today = all.where((s) => sameDay(s.start, day)).toList();
    final next = all.where((s) => s.start.isAfter(day)).firstOrNull;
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
          onProfile: widget.onProfile,
        ),
        Expanded(
          child: RefreshIndicator(
            onRefresh: widget.onRefresh,
            child: ListView(
              controller: scroll,
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.only(bottom: 16),
              children: [
                Stack(
                  children: [
                    const Positioned(
                      left: 0,
                      right: 0,
                      bottom: 46,
                      child: Wave(height: 72, top: true),
                    ),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          FittedBox(
                            fit: BoxFit.scaleDown,
                            alignment: Alignment.centerLeft,
                            child: Text.rich(
                              TextSpan(
                                text: 'Bonjour, ',
                                children: [
                                  TextSpan(
                                    text: name,
                                    style: const TextStyle(
                                      fontWeight: FontWeight.w800,
                                    ),
                                  ),
                                ],
                              ),
                              style: const TextStyle(
                                fontSize: 23,
                                fontWeight: FontWeight.w600,
                                color: Ep.ink,
                              ),
                            ),
                          ),
                          const Text(
                            'Voici votre programme du jour',
                            style: TextStyle(fontSize: 15, color: Ep.muted),
                          ),
                          const SizedBox(height: 14),
                          _dayPicker(context),
                        ],
                      ),
                    ),
                  ],
                ),
                Padding(
                  // la clé rejoue l'entrée à chaque changement de jour
                  key: ValueKey(day),
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      const SizedBox(height: 14),
                      Reveal(child: _kpis(today)),
                      const SizedBox(height: 22),
                      const Reveal(
                        order: 1,
                        child: Text(
                          'Mes cours du jour',
                          style: TextStyle(
                            fontSize: 20,
                            fontWeight: FontWeight.w700,
                            color: Ep.ink,
                          ),
                        ),
                      ),
                      const SizedBox(height: 10),
                      if (today.isEmpty)
                        Reveal(
                          order: 2,
                          child: Notice(
                            'Aucun cours programmé ce jour.',
                            icon: Icons.event_available_outlined,
                            action: next == null
                                ? null
                                : 'Prochain cours : ${shortDay(next.start)}',
                            onAction: next == null
                                ? null
                                : () => show(next.start),
                          ),
                        ),
                      for (var i = 0; i < today.length; i++)
                        Reveal(
                          key: ValueKey(today[i].id),
                          order: 2 + i,
                          child: _CountedCard(
                            state: widget.state,
                            session: today[i],
                            now: now,
                            onTap: () => widget.onOpen(today[i]),
                          ),
                        ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _dayPicker(BuildContext context) => EpCard(
    padding: const EdgeInsets.fromLTRB(16, 8, 6, 8),
    child: Row(
      children: [
        Expanded(
          child: InkWell(
            borderRadius: BorderRadius.circular(10),
            onTap: () async {
              final picked = await showDatePicker(
                context: context,
                initialDate: day,
                firstDate: DateTime(day.year - 1),
                lastDate: DateTime(day.year + 2),
              );
              if (picked != null) show(picked);
            },
            child: Row(
              children: [
                const SubjectTile(Icons.calendar_month_outlined, size: 42),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        dayName,
                        style: const TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w600,
                          color: Ep.ink,
                        ),
                      ),
                      Text(
                        dayLabel(day),
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 14, color: Ep.ink),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
        IconButton(
          tooltip: 'Jour précédent',
          onPressed: () => show(DateTime(day.year, day.month, day.day - 1)),
          icon: const Icon(Icons.chevron_left_rounded, color: Ep.navy),
        ),
        IconButton(
          tooltip: 'Jour suivant',
          onPressed: () => show(DateTime(day.year, day.month, day.day + 1)),
          icon: const Icon(Icons.chevron_right_rounded, color: Ep.navy),
        ),
      ],
    ),
  );

  Widget _kpis(List<Session> today) {
    final volume = today.fold(Duration.zero, (sum, s) => sum + s.duration);
    // somme des effectifs attendus par séance, pas d'individus uniques
    final expected = Future.wait(
      today.map((s) => widget.state.attendance(s.id)),
    ).then((r) => r.fold<int>(0, (n, x) => n + (x['students'] as List).length));
    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Expanded(
            flex: 9,
            child: _Stat(Icons.menu_book_outlined, '${today.length}', 'Cours'),
          ),
          const SizedBox(width: 8),
          Expanded(
            flex: 11,
            child: FutureBuilder<int>(
              future: expected,
              builder: (_, snap) => _Stat(
                Icons.groups_outlined,
                snap.hasData ? '${snap.data}' : '—',
                'Étudiants',
              ),
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            flex: 9,
            child: _Stat(
              Icons.access_time_rounded,
              hoursLabel(volume),
              'Volume',
              color: const Color(0xFFC98200),
            ),
          ),
        ],
      ),
    );
  }
}

/// Carte d'une séance avec son effectif réel, lu sur la feuille d'appel.
class _CountedCard extends StatelessWidget {
  const _CountedCard({
    required this.state,
    required this.session,
    required this.now,
    required this.onTap,
  });
  final AppState state;
  final Session session;
  final DateTime now;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => FutureBuilder<Map<String, dynamic>>(
    future: state.attendance(session.id),
    builder: (_, snap) => SessionCard(
      session: session,
      now: now,
      students: (snap.data?['students'] as List?)?.length,
      onTap: onTap,
    ),
  );
}

class _Stat extends StatelessWidget {
  const _Stat(this.icon, this.value, this.label, {this.color = Ep.blue});
  final IconData icon;
  final String value, label;
  final Color color;
  @override
  Widget build(BuildContext context) => EpCard(
    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 12),
    child: FittedBox(
      fit: BoxFit.scaleDown,
      child: Row(
        children: [
          SubjectTile(
            icon,
            size: 36,
            color: color,
            background: color == Ep.blue
                ? Ep.lightBlue
                : const Color(0xFFFFF1D6),
          ),
          const SizedBox(width: 8),
          Column(
            children: [
              Text(
                value,
                style: const TextStyle(
                  fontSize: 21,
                  fontWeight: FontWeight.w800,
                  color: Ep.ink,
                ),
              ),
              Text(
                label,
                style: const TextStyle(fontSize: 12.5, color: Ep.ink),
              ),
            ],
          ),
        ],
      ),
    ),
  );
}

class _Header extends StatelessWidget {
  const _Header({required this.initials, required this.onProfile});
  final String initials;
  final VoidCallback onProfile;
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
              Text(
                'Espace Enseignant',
                style: TextStyle(fontSize: 12.5, color: Ep.navy),
              ),
            ],
          ),
        ),
        IconButton(
          tooltip: 'Notifications',
          onPressed: () => ScaffoldMessenger.of(
            context,
          ).showSnackBar(const SnackBar(content: Text('Aucune notification.'))),
          icon: const Icon(
            Icons.notifications_none_rounded,
            color: Ep.navy,
            size: 28,
          ),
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
