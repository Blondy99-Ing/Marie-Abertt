/* Notifications : ce qui a changé pour l'enseignant. Se ferme avec celle touchée. */
import 'package:flutter/material.dart';

import '../app_state.dart';
import '../theme.dart';
import 'widgets.dart';

class NotificationsPage extends StatefulWidget {
  const NotificationsPage({super.key, required this.state});
  final AppState state;
  @override
  State<NotificationsPage> createState() => _NotificationsPageState();
}

class _NotificationsPageState extends State<NotificationsPage> {
  List<Map<String, dynamic>>? list;
  String? error;

  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    try {
      final got = await widget.state.notifications();
      error = null;
      list = got;
      if (mounted) setState(() {});
      // affichées, donc lues ; elles restent surlignées jusqu'à la fermeture
      final fresh = [
        for (final n in got)
          if (n['read'] != true) n['id'].toString(),
      ];
      if (fresh.isNotEmpty) await widget.state.readNotifications(fresh);
    } catch (e) {
      if (list == null) error = '$e';
    }
    if (mounted) setState(() {});
  }

  static (IconData, Color, Color) _look(String kind) => switch (kind) {
    'change.rejected' => (Icons.event_busy_outlined, Ep.error, Ep.errorBg),
    'change.approved' || 'change.applied' || 'absence.active' => (
      Icons.check_circle_outline_rounded,
      Ep.success,
      Ep.successBg,
    ),
    'timetable.changed' || 'timetable.published' => (
      Icons.event_repeat_rounded,
      Ep.blue,
      Ep.lightBlue,
    ),
    _ => (Icons.notifications_none_rounded, Ep.blue, Ep.lightBlue),
  };

  @override
  Widget build(BuildContext context) {
    final now = widget.state.now();
    return EpPage(
      title: 'Notifications',
      onRefresh: load,
      children: [
        if (error != null)
          Notice(
            error!,
            icon: Icons.cloud_off_rounded,
            action: 'Réessayer',
            onAction: load,
          )
        else if (list == null)
          const Padding(
            padding: EdgeInsets.all(40),
            child: Center(child: CircularProgressIndicator()),
          )
        else if (list!.isEmpty)
          const Notice(
            'Aucune notification. Vous serez prévenu ici si un cours change ou si une demande est traitée.',
            icon: Icons.notifications_none_rounded,
          ),
        for (final (i, n) in (list ?? const []).indexed)
          Reveal(
            order: i,
            child: Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: _card(n, now),
            ),
          ),
      ],
    );
  }

  Widget _card(Map<String, dynamic> n, DateTime now) {
    final (icon, color, background) = _look(n['kind'].toString());
    final fresh = n['read'] != true;
    return EpCard(
      onTap: () => Navigator.of(context).pop(n),
      border: fresh ? const Color(0xFF8DB4F7) : Ep.border,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SubjectTile(icon, size: 40, color: color, background: background),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: Text(
                        '${n['title']}',
                        style: TextStyle(
                          fontSize: 15,
                          height: 1.3,
                          fontWeight: fresh ? FontWeight.w800 : FontWeight.w600,
                          color: Ep.ink,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Text(
                      ago(DateTime.parse(n['at'].toString()).toLocal(), now),
                      style: const TextStyle(fontSize: 12, color: Ep.muted),
                    ),
                    if (fresh)
                      Padding(
                        padding: const EdgeInsets.only(left: 6, top: 4),
                        child: Semantics(
                          label: 'Nouvelle',
                          child: const CircleAvatar(
                            radius: 4,
                            backgroundColor: Ep.blue,
                          ),
                        ),
                      ),
                  ],
                ),
                const SizedBox(height: 3),
                Text(
                  '${n['body']}',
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
    );
  }
}
