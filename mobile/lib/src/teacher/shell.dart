/* Navigation basse, ouverture des séances et des pages, battement réseau. */
import 'dart:async';

import 'package:flutter/material.dart';

import '../app_state.dart';
import '../theme.dart';
import 'absences_page.dart';
import 'attendance_page.dart';
import 'changes_page.dart';
import 'detail_page.dart';
import 'home_page.dart';
import 'messages_page.dart';
import 'models.dart';
import 'notifications_page.dart';
import 'tabs.dart';
import 'widgets.dart';

class TeacherShell extends StatefulWidget {
  const TeacherShell({super.key, required this.state});
  final AppState state;
  @override
  State<TeacherShell> createState() => _TeacherShellState();
}

class _TeacherShellState extends State<TeacherShell>
    with WidgetsBindingObserver {
  int index = 0;
  late DateTime week = widget.state.now();
  Timer? pulse;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    widget.state.addListener(_alert);
    WidgetsBinding.instance.addPostFrameCallback((_) => _alert());
    pulse = Timer.periodic(const Duration(seconds: 20), (_) {
      // en arrière-plan, on ne relève rien et la session n'est pas prolongée
      final phase = WidgetsBinding.instance.lifecycleState;
      if (phase == null || phase == AppLifecycleState.resumed) {
        widget.state.pulse();
      }
    });
  }

  @override
  void dispose() {
    pulse?.cancel();
    widget.state.removeListener(_alert);
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      widget.state.pulse();
      widget.state.recheckAlerts();
    }
  }

  /// Alerte touchée sur le téléphone : on ouvre ce dont elle parle.
  Future<void> _alert() async {
    final alert = widget.state.opened;
    if (alert == null || !mounted) return;
    widget.state.opened = null;
    // elle visait la personne connectée avant
    if (alert['user'] != widget.state.me?['id']?.toString()) return;
    Navigator.of(context).popUntil((route) => route.isFirst);
    if (alert['screen'] != 'messages') {
      widget.state.pulse();
      return go(alert);
    }
    try {
      await widget.state.loadConversations();
    } catch (_) {
      // hors réseau : la liste dira l'erreur
    }
    if (!mounted) return;
    final c = widget.state.conversations
        .where((c) => c.id == alert['conversation'])
        .firstOrNull;
    await push(
      c == null
          ? MessagesPage(state: widget.state)
          : ThreadPage(
              state: widget.state,
              id: c.id,
              title: c.title,
              role: c.role,
              group: c.group,
            ),
    );
  }

  Future<void> push(Widget page) =>
      Navigator.of(context).push(epRoute<void>(page));

  void absences() => push(AbsencesPage(state: widget.state, onOpen: open));

  Future<void> bell() async {
    final n = await Navigator.of(context).push(
      epRoute<Map<String, dynamic>>(NotificationsPage(state: widget.state)),
    );
    if (n != null && mounted) await go(n);
  }

  Future<void> go(Map<String, dynamic> n) async {
    switch (n['screen']) {
      case 'planning':
        final day = DateTime.tryParse('${n['date']}')?.toLocal();
        setState(() {
          week = day ?? week;
          index = 1;
        });
      case 'changes':
        await push(ChangesPage(state: widget.state));
      case 'absences':
        absences();
    }
  }

  Future<void> refresh() async {
    try {
      await widget.state.refresh();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Données non actualisées : $e')));
      }
    }
  }

  Future<void> open(Session session) async {
    final planning = await Navigator.of(context).push(
      epRoute<DateTime>(DetailPage(state: widget.state, session: session)),
    );
    if (planning != null && mounted) {
      Navigator.of(context).popUntil((route) => route.isFirst);
      setState(() {
        week = planning;
        index = 1;
      });
    }
  }

  void call(Session session) => Navigator.of(
    context,
  ).push(epRoute<void>(AttendancePage(state: widget.state, session: session)));

  @override
  Widget build(BuildContext context) {
    final state = widget.state;
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 760),
            child: Column(
              children: [
                if (state.offline) _Offline(state),
                Expanded(child: _tabs(state)),
              ],
            ),
          ),
        ),
      ),
      bottomNavigationBar: _bar(),
    );
  }

  Widget _tabs(AppState state) => _TabFade(
    index: index,
    children: [
      HomePage(
        state: state,
        onOpen: open,
        onCall: call,
        onPlanning: (d) => setState(() {
          week = d;
          index = 1;
        }),
        onProfile: () => setState(() => index = 4),
        onBell: bell,
        onMessages: () => push(MessagesPage(state: state)),
        onRefresh: refresh,
      ),
      PlanningTab(
        state: state,
        day: week,
        onDay: (d) => setState(() => week = d),
        onOpen: open,
        onAbsences: absences,
        onRefresh: refresh,
      ),
      CoursesTab(state: state, onOpen: open, onRefresh: refresh),
      AttendanceTab(state: state, onCall: call, onRefresh: refresh),
      ProfileTab(state: state, onAbsences: absences, onRefresh: refresh),
    ],
  );

  Widget _bar() => DecoratedBox(
    decoration: const BoxDecoration(
      color: Colors.white,
      border: Border(top: BorderSide(color: Ep.border)),
      boxShadow: Ep.cardShadow,
    ),
    child: NavigationBarTheme(
      data: NavigationBarThemeData(
        height: 68,
        backgroundColor: Colors.white,
        surfaceTintColor: Colors.transparent,
        indicatorColor: Ep.blue,
        iconTheme: WidgetStateProperty.resolveWith(
          (s) => IconThemeData(
            color: s.contains(WidgetState.selected)
                ? Colors.white
                : const Color(0xFF273C66),
          ),
        ),
        labelTextStyle: WidgetStateProperty.resolveWith(
          (s) => TextStyle(
            fontSize: 12,
            fontWeight: s.contains(WidgetState.selected)
                ? FontWeight.w700
                : FontWeight.w500,
            color: s.contains(WidgetState.selected)
                ? Ep.blue
                : const Color(0xFF273C66),
          ),
        ),
      ),
      child: NavigationBar(
        selectedIndex: index,
        onDestinationSelected: (v) => setState(() => index = v),
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.home_outlined),
            selectedIcon: Icon(Icons.home_rounded),
            label: 'Accueil',
          ),
          NavigationDestination(
            icon: Icon(Icons.calendar_today_outlined),
            selectedIcon: Icon(Icons.calendar_today_rounded),
            label: 'Planning',
          ),
          NavigationDestination(
            icon: Icon(Icons.library_books_outlined),
            selectedIcon: Icon(Icons.library_books_rounded),
            label: 'Cours',
          ),
          NavigationDestination(
            icon: Icon(Icons.check_box_outlined),
            selectedIcon: Icon(Icons.check_box_rounded),
            label: 'Présences',
          ),
          NavigationDestination(
            icon: Icon(Icons.person_outline_rounded),
            selectedIcon: Icon(Icons.person_rounded),
            label: 'Profil',
          ),
        ],
      ),
    ),
  );
}

/// Le serveur ne répond pas : de quand datent les données affichées.
class _Offline extends StatelessWidget {
  const _Offline(this.state);
  final AppState state;
  @override
  Widget build(BuildContext context) {
    final at = state.syncedAt;
    return Semantics(
      liveRegion: true,
      child: Container(
        width: double.infinity,
        color: const Color(0xFFFFF0D6),
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
        child: Meta(
          Icons.cloud_off_rounded,
          at == null
              ? 'Hors connexion'
              : 'Hors connexion · planning lu ${sameDay(at, state.now()) ? 'à ${clock(at)}' : 'le ${shortDay(at).toLowerCase()}'}',
          color: const Color(0xFF6B4000),
          weight: FontWeight.w600,
        ),
      ),
    );
  }
}

/// Les onglets gardent leur état ; celui qu'on ouvre apparaît en fondu.
class _TabFade extends StatefulWidget {
  const _TabFade({required this.index, required this.children});
  final int index;
  final List<Widget> children;
  @override
  State<_TabFade> createState() => _TabFadeState();
}

class _TabFadeState extends State<_TabFade>
    with SingleTickerProviderStateMixin {
  late final controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 240),
    value: 1,
  );
  late final curved = CurvedAnimation(parent: controller, curve: Ep.curve);

  @override
  void didUpdateWidget(_TabFade old) {
    super.didUpdateWidget(old);
    if (old.index != widget.index && !MediaQuery.disableAnimationsOf(context)) {
      controller.forward(from: 0);
    }
  }

  @override
  void dispose() {
    curved.dispose();
    controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FadeTransition(
    opacity: curved,
    child: SlideTransition(
      position: Tween(
        begin: const Offset(0, .015),
        end: Offset.zero,
      ).animate(curved),
      child: IndexedStack(index: widget.index, children: widget.children),
    ),
  );
}
