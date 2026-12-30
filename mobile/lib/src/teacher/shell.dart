/* Navigation basse et ouverture des séances. */
import 'package:flutter/material.dart';

import '../app_state.dart';
import '../theme.dart';
import 'attendance_page.dart';
import 'detail_page.dart';
import 'home_page.dart';
import 'models.dart';
import 'tabs.dart';
import 'widgets.dart';

class TeacherShell extends StatefulWidget {
  const TeacherShell({super.key, required this.state});
  final AppState state;
  @override
  State<TeacherShell> createState() => _TeacherShellState();
}

class _TeacherShellState extends State<TeacherShell> {
  int index = 0;
  late DateTime week = widget.state.now();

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
            child: _TabFade(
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
                  onRefresh: refresh,
                ),
                PlanningTab(
                  state: state,
                  day: week,
                  onDay: (d) => setState(() => week = d),
                  onOpen: open,
                  onRefresh: refresh,
                ),
                CoursesTab(state: state, onOpen: open, onRefresh: refresh),
                AttendanceTab(state: state, onCall: call, onRefresh: refresh),
                ProfileTab(state: state, onRefresh: refresh),
              ],
            ),
          ),
        ),
      ),
      bottomNavigationBar: DecoratedBox(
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
