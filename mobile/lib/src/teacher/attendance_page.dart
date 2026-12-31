/* Écran C — Appel de présence d'une séance.
   Le serveur n'accepte qu'un appel complet (présent ou absent pour chacun) et
   dans sa fenêtre horaire ; le brouillon reste sur le téléphone. */
import 'package:flutter/material.dart';

import '../app_state.dart';
import '../theme.dart';
import 'lesson_log_page.dart';
import 'models.dart';
import 'widgets.dart';

class AttendancePage extends StatefulWidget {
  const AttendancePage({
    super.key,
    required this.state,
    required this.session,
    this.summary = false,
  });
  final AppState state;
  final Session session;
  final bool summary;
  @override
  State<AttendancePage> createState() => _AttendancePageState();
}

class _AttendancePageState extends State<AttendancePage> {
  List<Student> students = [];
  final selected = <String>{};
  late int tab = widget.summary ? 1 : 0;
  String query = '';
  Mark? filter;
  bool loading = true, saving = false, dirty = false;
  bool validated = false, correcting = false, draft = false;
  String? failure;

  Session get s => widget.session;
  CallWindow get window => s.windowAt(widget.state.now());
  bool get locked =>
      window == CallWindow.after || (validated && !correcting) || s.cancelled;

  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    setState(() {
      loading = true;
      failure = null;
    });
    try {
      final data = await widget.state.attendance(s.id, fresh: true);
      students = (data['students'] as List)
          .map((x) => Student.fromJson(Map<String, dynamic>.from(x as Map)))
          .toList();
      students.sort((a, b) => a.name.compareTo(b.name));
      validated = data['closed'] == true;
      draft = dirty = correcting = false;
      final local = validated ? null : await widget.state.readDraft(s.id);
      if (local != null) {
        for (final student in students) {
          student.mark = markOf(local[student.id] ?? student.mark.name);
        }
        draft = true;
      }
    } catch (e) {
      failure = e.toString();
    }
    if (mounted) setState(() => loading = false);
  }

  void mark(Iterable<Student> who, Mark value) {
    final list = who.toList();
    setState(() {
      for (final student in list) {
        student.mark = value;
      }
      dirty = true;
    });
  }

  void say(String text) => ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(text)));

  Future<void> saveDraft() async {
    await widget.state.saveDraft(s.id, {
      for (final student in students) student.id: student.mark.name,
    });
    if (!mounted) return;
    setState(() {
      dirty = false;
      draft = true;
    });
    say('Brouillon enregistré sur ce téléphone (pas encore envoyé).');
  }

  Future<bool> ask(String title, String body, String yes, String no) async =>
      await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: Text(title),
          content: Text(body),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: Text(no),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(context, true),
              child: Text(yes),
            ),
          ],
        ),
      ) ??
      false;

  Future<void> validate() async {
    final totals = Totals(students);
    final missing = totals.unmarked;
    if (missing > 0) {
      final complete = await ask(
        'Appel incomplet',
        '$missing personne${missing > 1 ? 's' : ''} non renseignée${missing > 1 ? 's' : ''}. Chaque étudiant doit être présent ou absent.',
        'Compléter',
        'Annuler',
      );
      if (complete && mounted) {
        setState(() {
          tab = 0;
          filter = Mark.unmarked;
          query = '';
        });
      }
      return;
    }
    final go = await ask(
      'Valider l’appel ?',
      'Présents : ${totals.present}\nAbsents : ${totals.absent}\nTotal : ${totals.total}',
      'Valider',
      'Annuler',
    );
    if (!go || !mounted) return;
    setState(() => saving = true);
    try {
      await widget.state.saveAttendance(s.id, [
        for (final student in students)
          {
            'student': student.id,
            'status': student.mark.name,
            'note': student.note,
          },
      ]);
      if (!mounted) return;
      setState(() {
        validated = true;
        correcting = dirty = draft = false;
        selected.clear();
      });
      say('Appel validé.');
    } catch (e) {
      if (mounted) say('Appel non enregistré : $e');
    }
    if (mounted) setState(() => saving = false);
  }

  Future<void> leave() async {
    final go = await ask(
      'Quitter sans enregistrer ?',
      'Vos modifications seront perdues.',
      'Quitter',
      'Rester',
    );
    if (go && mounted) {
      setState(() => dirty = false);
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) Navigator.of(context).pop();
      });
    }
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !dirty,
    onPopInvokedWithResult: (popped, _) {
      if (!popped) leave();
    },
    child: Scaffold(
      appBar: AppBar(
        title: const Text('Appel de présence'),
        actions: [
          PopupMenuButton<String>(
            tooltip: 'Actions',
            onSelected: (v) =>
                v == 'reload' ? load() : mark(students, markOf(v)),
            itemBuilder: (_) => [
              if (!locked) ...const [
                PopupMenuItem(
                  value: 'present',
                  child: Text('Tout marquer présent'),
                ),
                PopupMenuItem(
                  value: 'absent',
                  child: Text('Tout marquer absent'),
                ),
                PopupMenuItem(value: 'unmarked', child: Text('Tout effacer')),
              ],
              const PopupMenuItem(value: 'reload', child: Text('Recharger')),
            ],
          ),
        ],
      ),
      body: SafeArea(
        top: false,
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 760),
            child: loading
                ? const Center(child: CircularProgressIndicator())
                : failure != null
                ? Center(
                    child: Notice(
                      failure!,
                      icon: Icons.cloud_off_rounded,
                      action: 'Réessayer',
                      onAction: load,
                    ),
                  )
                : _content(),
          ),
        ),
      ),
    ),
  );

  Widget _content() {
    final visible = students
        .where((x) => x.matches(query) && (filter == null || x.mark == filter))
        .toList();
    return LayoutBuilder(
      builder: (context, box) {
        // Sur les petits écrans, le pied défile avec la liste.
        final pinned = box.maxHeight >= 560;
        return Column(
          children: [
            Expanded(
              child: CustomScrollView(
                slivers: [
                  SliverPadding(
                    padding: const EdgeInsets.fromLTRB(16, 4, 16, 0),
                    sliver: SliverList.list(
                      children: [
                        Reveal(
                          child: EpCard(
                            padding: const EdgeInsets.all(12),
                            child: _summaryCard(),
                          ),
                        ),
                        const SizedBox(height: 12),
                        ..._banners(),
                        SegmentTabs(
                          labels: [
                            'Liste des étudiants (${students.length})',
                            'Résumé',
                          ],
                          index: tab,
                          onChanged: (i) => setState(() => tab = i),
                        ),
                        const SizedBox(height: 10),
                        if (students.isEmpty)
                          const Notice(
                            'Aucun étudiant dans ce groupe. Signalez-le à la scolarité.',
                            icon: Icons.groups_outlined,
                          )
                        else if (tab == 0) ...[
                          _search(),
                          const SizedBox(height: 10),
                          _listHeader(visible),
                        ] else
                          _resume(),
                      ],
                    ),
                  ),
                  if (tab == 0 && students.isNotEmpty)
                    SliverPadding(
                      padding: const EdgeInsets.symmetric(horizontal: 16),
                      sliver: visible.isEmpty
                          ? const SliverToBoxAdapter(
                              child: Notice(
                                'Aucun étudiant ne correspond.',
                                icon: Icons.search_off_rounded,
                              ),
                            )
                          : SliverList.builder(
                              itemCount: visible.length,
                              itemBuilder: (_, i) => _row(visible[i]),
                            ),
                    ),
                  if (!pinned && students.isNotEmpty)
                    SliverToBoxAdapter(child: _footer()),
                ],
              ),
            ),
            if (pinned && students.isNotEmpty) _footer(),
          ],
        );
      },
    );
  }

  Widget _summaryCard() => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Row(
        children: [
          SubjectTile(
            subjectIcon(s.modality),
            size: 52,
            background: Ep.royal,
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
                    fontSize: 18,
                    height: 1.25,
                    fontWeight: FontWeight.w800,
                    color: Ep.ink,
                  ),
                ),
                Text(
                  '${modalityLabel(s.modality)} · ${s.groups}',
                  style: const TextStyle(fontSize: 13, color: Ep.ink),
                ),
              ],
            ),
          ),
        ],
      ),
      const SizedBox(height: 10),
      Row(
        children: [
          Expanded(
            child: _meta(Icons.calendar_today_outlined, dayLabel(s.start)),
          ),
          Expanded(child: _meta(Icons.access_time_rounded, span(s))),
        ],
      ),
      const SizedBox(height: 6),
      Row(
        children: [
          Expanded(child: _meta(Icons.location_on_outlined, s.roomLabel)),
          Expanded(
            child: _meta(
              Icons.groups_outlined,
              '${students.length} étudiant${students.length > 1 ? 's' : ''}',
            ),
          ),
        ],
      ),
    ],
  );

  Widget _meta(IconData icon, String text) =>
      Meta(icon, text, color: Ep.ink, size: 13);

  List<Widget> _banners() {
    final (String, Color, Color, IconData)? banner = s.cancelled
        ? ('Séance annulée.', Ep.error, Ep.errorBg, Icons.event_busy_outlined)
        : validated && !correcting
        ? (
            'Appel validé — lecture seule.',
            Ep.success,
            Ep.successBg,
            Icons.check_circle_outline_rounded,
          )
        : window == CallWindow.after
        ? (
            'Fenêtre d’appel fermée : lecture seule.',
            Ep.muted,
            Ep.neutralBg,
            Icons.lock_outline_rounded,
          )
        : window == CallWindow.before
        ? (
            '${draft ? 'Brouillon gardé sur ce téléphone. ' : 'Préparation. '}Validation à partir du ${shortDay(s.callOpens).toLowerCase()} à ${clock(s.callOpens)}.',
            Ep.royal,
            Ep.infoBg,
            Icons.schedule_rounded,
          )
        : draft
        ? (
            'Brouillon enregistré sur ce téléphone, pas encore envoyé.',
            Ep.royal,
            Ep.infoBg,
            Icons.save_outlined,
          )
        : null;
    if (banner == null) return const [];
    final (text, color, background, icon) = banner;
    return [
      Container(
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
        decoration: BoxDecoration(
          color: background,
          borderRadius: BorderRadius.circular(12),
        ),
        child: Row(
          children: [
            Icon(icon, size: 18, color: color),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                text,
                style: TextStyle(
                  fontSize: 12.5,
                  fontWeight: FontWeight.w600,
                  color: color,
                ),
              ),
            ),
          ],
        ),
      ),
    ];
  }

  Widget _search() => Row(
    children: [
      Expanded(
        child: TextFormField(
          initialValue: query,
          onChanged: (v) => setState(() => query = v),
          decoration: const InputDecoration(
            hintText: 'Rechercher un étudiant…',
            prefixIcon: Icon(Icons.search_rounded, color: Ep.navy),
          ),
        ),
      ),
      const SizedBox(width: 10),
      PopupMenuButton<String>(
        tooltip: 'Filtrer',
        onSelected: (v) =>
            setState(() => filter = v == 'all' ? null : markOf(v)),
        itemBuilder: (_) => [
          for (final (value, label) in const [
            ('all', 'Tous'),
            ('present', 'Présents'),
            ('absent', 'Absents'),
            ('unmarked', 'Non renseignés'),
          ])
            CheckedPopupMenuItem(
              value: value,
              checked: value == (filter?.name ?? 'all'),
              child: Text(label),
            ),
        ],
        child: Container(
          width: 48,
          height: 48,
          decoration: BoxDecoration(
            color: filter == null ? const Color(0xFFEEF3FF) : Ep.blue,
            borderRadius: BorderRadius.circular(12),
          ),
          child: Icon(
            Icons.filter_alt_outlined,
            color: filter == null ? Ep.navy : Colors.white,
          ),
        ),
      ),
    ],
  );

  /// La case sert à la sélection groupée, jamais à déclarer une présence.
  Widget _listHeader(List<Student> visible) {
    final all =
        visible.isNotEmpty && visible.every((x) => selected.contains(x.id));
    final chosen = students.where((x) => selected.contains(x.id)).toList();
    return Container(
      decoration: BoxDecoration(
        color: Ep.subtle,
        borderRadius: BorderRadius.circular(10),
      ),
      padding: const EdgeInsets.only(right: 12),
      child: Row(
        children: [
          Checkbox(
            value: all,
            semanticLabel: 'Sélectionner la liste',
            onChanged: locked
                ? null
                : (v) => setState(() {
                    for (final x in visible) {
                      v == true ? selected.add(x.id) : selected.remove(x.id);
                    }
                  }),
          ),
          if (chosen.isEmpty) ...[
            const Expanded(child: _Column('Étudiant')),
            const _Column('Présence'),
          ] else ...[
            Expanded(child: _Column('${chosen.length} choisi(s)')),
            TextButton(
              onPressed: () => mark(chosen, Mark.present),
              child: const Text('Présents'),
            ),
            TextButton(
              onPressed: () => mark(chosen, Mark.absent),
              style: TextButton.styleFrom(foregroundColor: Ep.error),
              child: const Text('Absents'),
            ),
          ],
        ],
      ),
    );
  }

  Widget _row(Student student) => Padding(
    padding: const EdgeInsets.only(top: 8),
    child: Material(
      // le contour prend la couleur de la présence saisie
      color: Colors.white,
      animationDuration: const Duration(milliseconds: 220),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: BorderSide(
          color: switch (student.mark) {
            Mark.present => const Color(0xFFBFE6CD),
            Mark.absent => const Color(0xFFF4C3CB),
            Mark.unmarked => Ep.border,
          },
        ),
      ),
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 60),
        child: _rowContent(student),
      ),
    ),
  );

  Widget _rowContent(Student student) => Padding(
    padding: const EdgeInsets.only(right: 6),
    child: Row(
      children: [
        Checkbox(
          value: selected.contains(student.id),
          semanticLabel: 'Sélectionner ${student.name}',
          onChanged: locked
              ? null
              : (v) => setState(
                  () => v == true
                      ? selected.add(student.id)
                      : selected.remove(student.id),
                ),
        ),
        CircleAvatar(
          radius: 19,
          backgroundColor: Ep.lightBlue,
          child: Text(
            student.initials,
            style: const TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w800,
              color: Ep.royal,
            ),
          ),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                student.name,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  fontWeight: FontWeight.w700,
                  color: Ep.ink,
                ),
              ),
              Text(
                student.number,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(fontSize: 12, color: Ep.muted),
              ),
            ],
          ),
        ),
        Semantics(
          button: !locked,
          liveRegion: true,
          child: InkWell(
            borderRadius: BorderRadius.circular(999),
            onTap: locked ? null : () => _choose(student),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(6, 10, 4, 10),
              child: AnimatedSwitcher(
                duration: const Duration(milliseconds: 200),
                switchInCurve: Ep.curve,
                transitionBuilder: (child, a) => ScaleTransition(
                  scale: Tween<double>(begin: .8, end: 1).animate(a),
                  child: FadeTransition(opacity: a, child: child),
                ),
                child: KeyedSubtree(
                  key: ValueKey(student.mark),
                  child: _markPill(student.mark),
                ),
              ),
            ),
          ),
        ),
      ],
    ),
  );

  Widget _markPill(Mark value) => switch (value) {
    Mark.present => const Pill(
      'Présent',
      icon: Icons.check_rounded,
      color: Ep.success,
      background: Ep.successBg,
    ),
    Mark.absent => const Pill(
      'Absent',
      icon: Icons.close_rounded,
      color: Ep.error,
      background: Ep.errorBg,
    ),
    Mark.unmarked => const Pill(
      'À noter',
      icon: Icons.remove_rounded,
      color: Ep.muted,
    ),
  };

  Future<void> _choose(Student student) async {
    final value = await showModalBottomSheet<Mark>(
      context: context,
      useSafeArea: true,
      showDragHandle: true,
      builder: (context) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              student.name,
              style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800),
            ),
            for (final m in Mark.values)
              ListTile(
                title: Center(child: _markPill(m)),
                selected: m == student.mark,
                onTap: () => Navigator.pop(context, m),
              ),
          ],
        ),
      ),
    );
    if (value != null && value != student.mark) mark([student], value);
  }

  Widget _resume() {
    final totals = Totals(students);
    final absents = students.where((x) => x.mark == Mark.absent).toList();
    Widget line(String label, String value, Color color) => Padding(
      padding: const EdgeInsets.symmetric(vertical: 9),
      child: Row(
        children: [
          Expanded(child: Text(label)),
          Text(
            value,
            style: TextStyle(
              fontSize: 18,
              fontWeight: FontWeight.w800,
              color: color,
            ),
          ),
        ],
      ),
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        EpCard(
          child: Column(
            children: [
              line('Inscrits', '${totals.total}', Ep.ink),
              line('Présents', '${totals.present}', Ep.success),
              line('Absents', '${totals.absent}', Ep.error),
              line('Non renseignés', '${totals.unmarked}', Ep.muted),
              line('Taux de présence', totals.rate, Ep.royal),
            ],
          ),
        ),
        const SizedBox(height: 12),
        if (absents.isNotEmpty)
          const Text(
            'Absents',
            style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
          ),
        for (final x in absents)
          ListTile(
            contentPadding: EdgeInsets.zero,
            title: Text(x.name),
            subtitle: Text(x.number),
          ),
        const SizedBox(height: 12),
      ],
    );
  }

  Widget _footer() {
    final totals = Totals(students);
    final canCorrect = validated && !correcting && window == CallWindow.open;
    return Container(
      decoration: const BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
        boxShadow: [
          BoxShadow(
            color: Color(0x1F122B61),
            blurRadius: 20,
            offset: Offset(0, -4),
          ),
        ],
      ),
      margin: const EdgeInsets.only(top: 8),
      padding: const EdgeInsets.fromLTRB(16, 10, 16, 10),
      child: Column(
        children: [
          if (!locked && totals.unmarked > 0)
            TextButton.icon(
              onPressed: () => mark(
                students.where((x) => x.mark == Mark.unmarked),
                Mark.present,
              ),
              icon: const Icon(Icons.done_all_rounded),
              label: _ButtonText(
                totals.unmarked == totals.total
                    ? 'Marquer tous présents'
                    : 'Marquer les ${totals.unmarked} restants présents',
              ),
            ),
          Row(
            children: [
              _total('Présents', '${totals.present}', Ep.success, Ep.successBg),
              const SizedBox(width: 8),
              _total('Absents', '${totals.absent}', Ep.error, Ep.errorBg),
              const SizedBox(width: 8),
              _total('Taux', totals.rate, Ep.success, Ep.successBg),
            ],
          ),
          if (canCorrect) ...[
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(
                      padding: const EdgeInsets.symmetric(horizontal: 8),
                    ),
                    onPressed: () => setState(() => correcting = true),
                    icon: const Icon(Icons.edit_outlined, size: 19),
                    label: const _ButtonText('Corriger l’appel'),
                  ),
                ),
                const SizedBox(width: 10),
                // l'appel fait, il reste à dire ce qui a été vu
                Expanded(
                  child: FilledButton.icon(
                    style: FilledButton.styleFrom(
                      padding: const EdgeInsets.symmetric(horizontal: 8),
                    ),
                    onPressed: () => Navigator.of(context).push(
                      epRoute<void>(
                        LessonLogPage(state: widget.state, session: s),
                      ),
                    ),
                    icon: const Icon(Icons.menu_book_outlined, size: 19),
                    label: const _ButtonText('Cahier de texte'),
                  ),
                ),
              ],
            ),
          ] else if (!locked) ...[
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(
                      padding: const EdgeInsets.symmetric(horizontal: 8),
                      minimumSize: const Size(48, 52),
                    ),
                    onPressed: saving || validated ? null : saveDraft,
                    icon: const Icon(Icons.save_outlined, size: 19),
                    label: const _ButtonText('Enregistrer brouillon'),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: FilledButton.icon(
                    style: FilledButton.styleFrom(
                      padding: const EdgeInsets.symmetric(horizontal: 8),
                      minimumSize: const Size(48, 52),
                    ),
                    onPressed: saving || window != CallWindow.open
                        ? null
                        : validate,
                    icon: saving
                        ? const SizedBox.square(
                            dimension: 16,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Icon(Icons.check_rounded, size: 20),
                    label: const _ButtonText('Valider l’appel'),
                  ),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }

  Widget _total(String label, String value, Color color, Color background) =>
      Expanded(
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 9),
          decoration: BoxDecoration(
            color: background,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: color.withValues(alpha: .18)),
          ),
          child: FittedBox(
            fit: BoxFit.scaleDown,
            child: Text.rich(
              TextSpan(
                text: '$label : ',
                style: const TextStyle(fontSize: 13, color: Ep.ink),
                children: [
                  TextSpan(
                    text: value,
                    style: TextStyle(
                      fontSize: 17,
                      fontWeight: FontWeight.w800,
                      color: color,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      );
}

class _Column extends StatelessWidget {
  const _Column(this.text);
  final String text;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 10),
    child: Text(
      text,
      style: const TextStyle(fontWeight: FontWeight.w700, color: Ep.ink),
    ),
  );
}

class _ButtonText extends StatelessWidget {
  const _ButtonText(this.text);
  final String text;
  @override
  Widget build(BuildContext context) =>
      FittedBox(fit: BoxFit.scaleDown, child: Text(text, maxLines: 1));
}
