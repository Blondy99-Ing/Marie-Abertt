import 'package:flutter/material.dart';
import 'api_client.dart';
import 'app_state.dart';

const navy = Color(0xFF071D3B);
const blue = Color(0xFF0B63F6);

class EduPlanApp extends StatefulWidget {
  const EduPlanApp({super.key});
  @override
  State<EduPlanApp> createState() => _EduPlanAppState();
}

class _EduPlanAppState extends State<EduPlanApp> {
  late final AppState state = AppState(ApiClient())..initialize();
  @override
  Widget build(BuildContext context) => AnimatedBuilder(
    animation: state,
    builder: (_, __) => MaterialApp(
      debugShowCheckedModeBanner: false,
      title: 'EduPlan Enseignant',
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(
          seedColor: blue,
          primary: blue,
          surface: const Color(0xFFF5F8FD),
        ),
        scaffoldBackgroundColor: const Color(0xFFF5F8FD),
        appBarTheme: const AppBarTheme(
          backgroundColor: Colors.white,
          foregroundColor: navy,
          elevation: 0,
        ),
        cardTheme: CardThemeData(
          color: Colors.white,
          elevation: 0,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(18),
            side: const BorderSide(color: Color(0xFFDDE7F5)),
          ),
        ),
        inputDecorationTheme: InputDecorationTheme(
          filled: true,
          fillColor: Colors.white,
          border: OutlineInputBorder(
            borderRadius: BorderRadius.circular(14),
            borderSide: const BorderSide(color: Color(0xFFD5E0EF)),
          ),
          enabledBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(14),
            borderSide: const BorderSide(color: Color(0xFFD5E0EF)),
          ),
        ),
      ),
      home: switch (state.status) {
        SessionStatus.loading => const _Splash(),
        SessionStatus.anonymous => LoginScreen(state: state),
        SessionStatus.ready => TeacherHome(state: state),
      },
    ),
  );
}

class _Splash extends StatelessWidget {
  const _Splash();
  @override
  Widget build(BuildContext context) =>
      const Scaffold(body: Center(child: CircularProgressIndicator()));
}

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key, required this.state});
  final AppState state;
  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final url = TextEditingController(
    text: const String.fromEnvironment(
      'EDUPLAN_API_URL',
      defaultValue: 'http://marie-albert.localhost:3200/api/v1',
    ),
  );
  final email = TextEditingController();
  final password = TextEditingController();
  bool hidden = true;
  @override
  void dispose() {
    url.dispose();
    email.dispose();
    password.dispose();
    super.dispose();
  }

  Future<void> submit() async {
    if (email.text.trim().isEmpty || password.text.isEmpty) return;
    try {
      await widget.state.login(url.text, email.text, password.text);
    } catch (_) {
      if (mounted)
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(widget.state.error ?? 'Connexion impossible.'),
          ),
        );
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    body: SafeArea(
      child: LayoutBuilder(
        builder: (context, size) => SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: ConstrainedBox(
            constraints: BoxConstraints(minHeight: size.maxHeight - 48),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Container(
                  width: 76,
                  height: 76,
                  decoration: BoxDecoration(
                    color: blue,
                    borderRadius: BorderRadius.circular(24),
                  ),
                  child: const Icon(
                    Icons.school_rounded,
                    color: Colors.white,
                    size: 42,
                  ),
                ),
                const SizedBox(height: 20),
                const Text(
                  'EduPlan',
                  style: TextStyle(
                    fontSize: 34,
                    fontWeight: FontWeight.w900,
                    color: navy,
                  ),
                ),
                const Text(
                  'Espace mobile enseignant',
                  style: TextStyle(color: Color(0xFF64748B)),
                ),
                const SizedBox(height: 32),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(20),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        const Text(
                          'Connexion',
                          style: TextStyle(
                            fontSize: 24,
                            fontWeight: FontWeight.w800,
                            color: navy,
                          ),
                        ),
                        const SizedBox(height: 16),
                        TextField(
                          controller: url,
                          keyboardType: TextInputType.url,
                          decoration: const InputDecoration(
                            labelText: 'Adresse API de l’établissement',
                            prefixIcon: Icon(Icons.domain_rounded),
                          ),
                        ),
                        const SizedBox(height: 12),
                        TextField(
                          controller: email,
                          keyboardType: TextInputType.emailAddress,
                          decoration: const InputDecoration(
                            labelText: 'Adresse e-mail',
                            prefixIcon: Icon(Icons.mail_outline_rounded),
                          ),
                        ),
                        const SizedBox(height: 12),
                        TextField(
                          controller: password,
                          obscureText: hidden,
                          onSubmitted: (_) => submit(),
                          decoration: InputDecoration(
                            labelText: 'Mot de passe',
                            prefixIcon: const Icon(Icons.lock_outline_rounded),
                            suffixIcon: IconButton(
                              onPressed: () => setState(() => hidden = !hidden),
                              icon: Icon(
                                hidden
                                    ? Icons.visibility_outlined
                                    : Icons.visibility_off_outlined,
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(height: 18),
                        FilledButton.icon(
                          onPressed: widget.state.busy ? null : submit,
                          icon: widget.state.busy
                              ? const SizedBox.square(
                                  dimension: 18,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                    color: Colors.white,
                                  ),
                                )
                              : const Icon(Icons.login_rounded),
                          label: const Padding(
                            padding: EdgeInsets.symmetric(vertical: 14),
                            child: Text('Se connecter'),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}

class TeacherHome extends StatefulWidget {
  const TeacherHome({super.key, required this.state});
  final AppState state;
  @override
  State<TeacherHome> createState() => _TeacherHomeState();
}

class _TeacherHomeState extends State<TeacherHome> {
  int index = 0;
  @override
  Widget build(BuildContext context) {
    final p = widget.state.profile ?? const <String, dynamic>{};
    final pages = [
      CoursesPage(state: widget.state),
      AvailabilityPage(state: widget.state),
      ProfilePage(state: widget.state),
    ];
    return Scaffold(
      appBar: AppBar(
        title: Row(
          children: [
            const CircleAvatar(
              backgroundColor: blue,
              foregroundColor: Colors.white,
              child: Icon(Icons.school_rounded),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'EduPlan',
                    style: TextStyle(fontWeight: FontWeight.w900),
                  ),
                  Text(
                    '${p['first_name'] ?? ''} ${p['last_name'] ?? ''}',
                    style: const TextStyle(
                      fontSize: 12,
                      color: Color(0xFF64748B),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
        actions: [
          IconButton(
            onPressed: widget.state.logout,
            icon: const Icon(Icons.logout_rounded),
            tooltip: 'Déconnexion',
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: widget.state.refresh,
        child: pages[index],
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: index,
        onDestinationSelected: (v) => setState(() => index = v),
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.calendar_month_outlined),
            selectedIcon: Icon(Icons.calendar_month_rounded),
            label: 'Mes cours',
          ),
          NavigationDestination(
            icon: Icon(Icons.schedule_outlined),
            selectedIcon: Icon(Icons.schedule_rounded),
            label: 'Disponibilités',
          ),
          NavigationDestination(
            icon: Icon(Icons.person_outline_rounded),
            selectedIcon: Icon(Icons.person_rounded),
            label: 'Profil',
          ),
        ],
      ),
    );
  }
}

class CoursesPage extends StatelessWidget {
  const CoursesPage({super.key, required this.state});
  final AppState state;
  @override
  Widget build(BuildContext context) => ListView(
    padding: const EdgeInsets.all(16),
    children: [
      const _Heading(
        icon: Icons.calendar_month_rounded,
        title: 'Mes prochains cours',
        subtitle: 'Planning publié des deux prochaines semaines',
      ),
      const SizedBox(height: 16),
      if (state.courses.isEmpty)
        const _Empty(
          icon: Icons.event_busy_rounded,
          text: 'Aucun cours publié sur cette période.',
        ),
      ...state.courses.map((c) => _CourseCard(course: c, state: state)),
    ],
  );
}

class _CourseCard extends StatelessWidget {
  const _CourseCard({required this.course, required this.state});
  final Map<String, dynamic> course;
  final AppState state;
  @override
  Widget build(BuildContext context) {
    final start = DateTime.tryParse(
      course['starts_at']?.toString() ?? '',
    )?.toLocal();
    final end = DateTime.tryParse(
      course['ends_at']?.toString() ?? '',
    )?.toLocal();
    final groups = ((course['groups'] as List?) ?? const [])
        .map((x) => (x as Map)['code'])
        .join(', ');
    final rooms = ((course['rooms'] as List?) ?? const [])
        .map((x) => (x as Map)['code'])
        .join(', ');
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    '${course['course'] ?? 'Cours'}',
                    style: const TextStyle(
                      fontSize: 17,
                      fontWeight: FontWeight.w800,
                      color: navy,
                    ),
                  ),
                ),
                _Pill(course['modality']?.toString() ?? ''),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              '${_day(start)} · ${_time(start)}–${_time(end)}',
              style: const TextStyle(fontWeight: FontWeight.w600),
            ),
            const SizedBox(height: 4),
            Text(
              '$groups · ${rooms.isEmpty ? 'Salle à confirmer' : rooms}',
              style: const TextStyle(color: Color(0xFF64748B)),
            ),
            const SizedBox(height: 14),
            SizedBox(
              width: double.infinity,
              child: OutlinedButton.icon(
                onPressed: () => _showAttendance(context, state, course),
                icon: const Icon(Icons.how_to_reg_rounded),
                label: const Text('Faire l’appel'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class AvailabilityPage extends StatefulWidget {
  const AvailabilityPage({super.key, required this.state});
  final AppState state;
  @override
  State<AvailabilityPage> createState() => _AvailabilityPageState();
}

class _AvailabilityPageState extends State<AvailabilityPage> {
  late Map<String, int> choices;

  @override
  void initState() {
    super.initState();
    choices = _initial();
  }

  Map<String, int> _initial() {
    final data = widget.state.availability ?? const <String, dynamic>{};
    final slots = ((data['slots'] as List?) ?? const []).cast<Map>();
    final available = ((data['available'] as List?) ?? const []).cast<Map>();
    final preferences = ((data['preferences'] as List?) ?? const [])
        .cast<Map>();
    return {
      for (final s in slots)
        s['id'].toString():
            preferences.any(
              (p) => p['weekday'] == s['weekday'] && _covers(p, s),
            )
            ? 2
            : available.any(
                (p) => p['weekday'] == s['weekday'] && _covers(p, s),
              )
            ? 1
            : 0,
    };
  }

  static bool _covers(Map p, Map s) =>
      p['start'].toString().compareTo(s['start'].toString()) <= 0 &&
      p['end'].toString().compareTo(s['end'].toString()) >= 0;
  @override
  Widget build(BuildContext context) {
    final slots = ((widget.state.availability?['slots'] as List?) ?? const [])
        .cast<Map>();
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        const _Heading(
          icon: Icons.schedule_rounded,
          title: 'Disponibilités',
          subtitle: 'Touchez un créneau : indisponible → disponible → préféré',
        ),
        const SizedBox(height: 16),
        if (slots.isEmpty)
          const _Empty(
            icon: Icons.schedule_rounded,
            text: 'Aucun créneau pédagogique n’est configuré.',
          ),
        GridView.builder(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          itemCount: slots.length,
          gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: 2,
            childAspectRatio: 1.55,
            crossAxisSpacing: 10,
            mainAxisSpacing: 10,
          ),
          itemBuilder: (_, i) {
            final s = slots[i];
            final key = s['id'].toString();
            final value = choices[key] ?? 0;
            final colors = [
              const Color(0xFFF1F5F9),
              const Color(0xFFECFDF3),
              const Color(0xFFF5F0FF),
            ];
            return InkWell(
              onTap: () => setState(() => choices[key] = (value + 1) % 3),
              borderRadius: BorderRadius.circular(15),
              child: Ink(
                decoration: BoxDecoration(
                  color: colors[value],
                  borderRadius: BorderRadius.circular(15),
                  border: Border.all(
                    color: [
                      const Color(0xFFCBD5E1),
                      const Color(0xFF86E3AE),
                      const Color(0xFFC4A7FF),
                    ][value],
                  ),
                ),
                padding: const EdgeInsets.all(12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Text(
                      '${_week(s['weekday'] as int)} · ${AppState.hm(s['start'])}–${AppState.hm(s['end'])}',
                      style: const TextStyle(
                        fontWeight: FontWeight.w800,
                        color: navy,
                      ),
                    ),
                    const SizedBox(height: 5),
                    Text(
                      ['Indisponible', 'Disponible', 'Préféré'][value],
                      style: TextStyle(
                        fontSize: 12,
                        color: [
                          const Color(0xFF64748B),
                          const Color(0xFF087A3F),
                          const Color(0xFF6D28D9),
                        ][value],
                      ),
                    ),
                  ],
                ),
              ),
            );
          },
        ),
        const SizedBox(height: 18),
        FilledButton.icon(
          onPressed: widget.state.busy || slots.isEmpty
              ? null
              : () async {
                  try {
                    await widget.state.saveAvailability(choices);
                    if (mounted)
                      ScaffoldMessenger.of(context).showSnackBar(
                        const SnackBar(
                          content: Text('Disponibilités enregistrées.'),
                        ),
                      );
                  } catch (_) {}
                },
          icon: const Icon(Icons.save_rounded),
          label: const Padding(
            padding: EdgeInsets.symmetric(vertical: 14),
            child: Text('Enregistrer'),
          ),
        ),
      ],
    );
  }
}

class ProfilePage extends StatelessWidget {
  const ProfilePage({super.key, required this.state});
  final AppState state;
  @override
  Widget build(BuildContext context) {
    final p = state.profile ?? const <String, dynamic>{};
    final full =
        '${p['title'] ?? ''} ${p['last_name'] ?? ''} ${p['first_name'] ?? ''}'
            .trim();
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        const _Heading(
          icon: Icons.person_rounded,
          title: 'Mon profil',
          subtitle: 'Informations professionnelles',
        ),
        const SizedBox(height: 16),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              children: [
                CircleAvatar(
                  radius: 38,
                  backgroundColor: const Color(0xFFE8F0FF),
                  foregroundColor: blue,
                  child: Text(
                    _initials(full),
                    style: const TextStyle(
                      fontSize: 24,
                      fontWeight: FontWeight.w900,
                    ),
                  ),
                ),
                const SizedBox(height: 14),
                Text(
                  full,
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    fontSize: 21,
                    fontWeight: FontWeight.w900,
                    color: navy,
                  ),
                ),
                Text(
                  p['grade']?.toString() ?? 'Enseignant',
                  style: const TextStyle(color: Color(0xFF64748B)),
                ),
                const SizedBox(height: 20),
                _Info(Icons.badge_outlined, 'Matricule', p['employee_code']),
                _Info(Icons.mail_outline_rounded, 'Courriel', p['email']),
                _Info(Icons.phone_outlined, 'Téléphone', p['phone']),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

Future<void> _showAttendance(
  BuildContext context,
  AppState state,
  Map<String, dynamic> course,
) async {
  showModalBottomSheet(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    builder: (_) => _AttendanceSheet(state: state, course: course),
  );
}

class _AttendanceSheet extends StatefulWidget {
  const _AttendanceSheet({required this.state, required this.course});
  final AppState state;
  final Map<String, dynamic> course;
  @override
  State<_AttendanceSheet> createState() => _AttendanceSheetState();
}

class _AttendanceSheetState extends State<_AttendanceSheet> {
  late final Future<Map<String, dynamic>> request = widget.state.attendance(
    widget.course['id'].toString(),
  );
  final statuses = <String, String>{};
  @override
  Widget build(BuildContext context) => FutureBuilder<Map<String, dynamic>>(
    future: request,
    builder: (_, snap) {
      if (snap.connectionState != ConnectionState.done)
        return const SizedBox(
          height: 280,
          child: Center(child: CircularProgressIndicator()),
        );
      if (snap.hasError)
        return Padding(
          padding: const EdgeInsets.all(24),
          child: Text(snap.error.toString()),
        );
      final students = ((snap.data?['students'] as List?) ?? const [])
          .cast<Map>();
      for (final s in students) {
        statuses.putIfAbsent(
          s['id'].toString(),
          () => s['status']?.toString() ?? 'present',
        );
      }
      return DraggableScrollableSheet(
        expand: false,
        initialChildSize: .82,
        maxChildSize: .96,
        builder: (_, scroll) => Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(20),
              child: Row(
                children: [
                  const Icon(Icons.how_to_reg_rounded, color: blue),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      'Appel — ${widget.course['course']}',
                      style: const TextStyle(
                        fontSize: 19,
                        fontWeight: FontWeight.w900,
                        color: navy,
                      ),
                    ),
                  ),
                  IconButton(
                    onPressed: Navigator.of(context).pop,
                    icon: const Icon(Icons.close),
                  ),
                ],
              ),
            ),
            Expanded(
              child: students.isEmpty
                  ? const _Empty(
                      icon: Icons.groups_outlined,
                      text: 'Aucun étudiant inscrit dans ce groupe.',
                    )
                  : ListView.separated(
                      controller: scroll,
                      padding: const EdgeInsets.symmetric(horizontal: 16),
                      itemCount: students.length,
                      separatorBuilder: (_, _) => const SizedBox(height: 8),
                      itemBuilder: (_, i) {
                        final s = students[i];
                        final id = s['id'].toString();
                        final present = statuses[id] == 'present';
                        return Card(
                          child: ListTile(
                            title: Text(
                              '${s['last_name']} ${s['first_name']}',
                              style: const TextStyle(
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                            subtitle: Text(
                              '${s['registration_number']} · ${s['group']}',
                            ),
                            trailing: FilterChip(
                              selected: present,
                              avatar: Icon(
                                present ? Icons.check : Icons.close,
                                size: 16,
                              ),
                              label: Text(present ? 'Présent' : 'Absent'),
                              onSelected: (_) => setState(
                                () => statuses[id] = present
                                    ? 'absent'
                                    : 'present',
                              ),
                            ),
                          ),
                        );
                      },
                    ),
            ),
            Padding(
              padding: const EdgeInsets.all(16),
              child: SizedBox(
                width: double.infinity,
                child: FilledButton.icon(
                  onPressed: students.isEmpty
                      ? null
                      : () async {
                          try {
                            await widget.state.saveAttendance(
                              widget.course['id'].toString(),
                              students
                                  .map(
                                    (s) => {
                                      'student': s['id'],
                                      'status': statuses[s['id'].toString()],
                                      'note': s['note'] ?? '',
                                    },
                                  )
                                  .toList(),
                            );
                            if (context.mounted) Navigator.pop(context);
                          } catch (e) {
                            if (context.mounted)
                              ScaffoldMessenger.of(context).showSnackBar(
                                SnackBar(content: Text(e.toString())),
                              );
                          }
                        },
                  icon: const Icon(Icons.save_rounded),
                  label: const Padding(
                    padding: EdgeInsets.symmetric(vertical: 14),
                    child: Text('Enregistrer l’appel'),
                  ),
                ),
              ),
            ),
          ],
        ),
      );
    },
  );
}

class _Heading extends StatelessWidget {
  const _Heading({
    required this.icon,
    required this.title,
    required this.subtitle,
  });
  final IconData icon;
  final String title, subtitle;
  @override
  Widget build(BuildContext context) => Row(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Container(
        width: 48,
        height: 48,
        decoration: BoxDecoration(
          color: const Color(0xFFE8F0FF),
          borderRadius: BorderRadius.circular(15),
        ),
        child: Icon(icon, color: blue),
      ),
      const SizedBox(width: 14),
      Expanded(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              title,
              style: const TextStyle(
                fontSize: 22,
                fontWeight: FontWeight.w900,
                color: navy,
              ),
            ),
            Text(subtitle, style: const TextStyle(color: Color(0xFF64748B))),
          ],
        ),
      ),
    ],
  );
}

class _Empty extends StatelessWidget {
  const _Empty({required this.icon, required this.text});
  final IconData icon;
  final String text;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.all(32),
    child: Column(
      children: [
        Icon(icon, size: 44, color: const Color(0xFF94A3B8)),
        const SizedBox(height: 12),
        Text(
          text,
          textAlign: TextAlign.center,
          style: const TextStyle(color: Color(0xFF64748B)),
        ),
      ],
    ),
  );
}

class _Pill extends StatelessWidget {
  const _Pill(this.text);
  final String text;
  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
    decoration: BoxDecoration(
      color: const Color(0xFFE8F0FF),
      borderRadius: BorderRadius.circular(8),
    ),
    child: Text(
      text,
      style: const TextStyle(
        fontSize: 12,
        fontWeight: FontWeight.w800,
        color: blue,
      ),
    ),
  );
}

class _Info extends StatelessWidget {
  const _Info(this.icon, this.label, this.value);
  final IconData icon;
  final String label;
  final Object? value;
  @override
  Widget build(BuildContext context) => ListTile(
    contentPadding: EdgeInsets.zero,
    leading: Icon(icon, color: blue),
    title: Text(
      label,
      style: const TextStyle(fontSize: 12, color: Color(0xFF64748B)),
    ),
    subtitle: Text(
      value?.toString().isNotEmpty == true ? value.toString() : 'Non renseigné',
      style: const TextStyle(fontWeight: FontWeight.w700, color: navy),
    ),
  );
}

String _time(DateTime? d) => d == null
    ? '--:--'
    : '${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}';
String _day(DateTime? d) {
  if (d == null) return 'Date inconnue';
  final today = DateTime.now();
  if (d.year == today.year && d.month == today.month && d.day == today.day)
    return 'Aujourd’hui';
  return '${d.day.toString().padLeft(2, '0')}/${d.month.toString().padLeft(2, '0')}/${d.year}';
}

String _week(int d) =>
    const ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'][d - 1];
String _initials(String name) {
  final p = name.split(RegExp(r'\s+')).where((x) => x.isNotEmpty).toList();
  return p.take(2).map((x) => x[0].toUpperCase()).join();
}
