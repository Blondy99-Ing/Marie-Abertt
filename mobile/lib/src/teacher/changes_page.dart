/* Demandes de changement : le suivi, et le formulaire d'une séance. */
import 'package:flutter/material.dart';

import '../app_state.dart';
import '../theme.dart';
import 'models.dart';
import 'widgets.dart';

/// Ce qu'on peut demander pour une séance ; la liste permise vient du serveur.
const _kinds = {
  'move': ('Déplacer', Icons.event_repeat_rounded),
  'room': ('Changer de salle', Icons.meeting_room_outlined),
  'cancel': ('Annuler le cours', Icons.event_busy_rounded),
  'makeup': ('Rattraper', Icons.event_available_rounded),
};

class ChangeRequest {
  ChangeRequest.fromJson(Map<String, dynamic> j)
    : id = j['id'].toString(),
      sessionId = j['session']?.toString(),
      kind = j['kind'].toString(),
      stage = j['stage'].toString(),
      reason = j['reason']?.toString() ?? '',
      createdAt = DateTime.parse(j['created_at'].toString()).toLocal(),
      canWithdraw = j['can_withdraw'] == true,
      refusal = ((j['steps'] as List?) ?? const [])
          .cast<Map>()
          .where((s) => s['decision'] == 'rejected')
          .map((s) => s['comment']?.toString() ?? '')
          .where((c) => c.isNotEmpty)
          .firstOrNull,
      _snapshot = (j['snapshot'] as Map?) ?? const {},
      _proposed = (j['proposed'] as Map?) ?? const {};

  final String id, kind, stage, reason;
  final String? sessionId, refusal;
  final DateTime createdAt;
  final bool canWithdraw;
  final Map _snapshot, _proposed;

  Map get _names => (_snapshot['proposed'] as Map?) ?? const {};
  bool get closed => const ['applied', 'rejected', 'withdrawn'].contains(stage);

  String get course {
    final modality = _snapshot['modality']?.toString() ?? '';
    final name = _snapshot['course']?.toString() ?? 'Séance';
    return modality.isEmpty ? name : '$name ($modality)';
  }

  String get groups => ((_snapshot['groups'] as List?) ?? const []).join(', ');

  (String, IconData) get action => switch (kind) {
    'replace' when _proposed['teacher'] != null => (
      'Remplacer l’enseignant',
      Icons.person_outline_rounded,
    ),
    'replace' => _kinds['room']!,
    'add' => ('Ajouter', Icons.event_available_rounded),
    _ => _kinds[kind] ?? ('Changer', Icons.event_repeat_rounded),
  };

  static String? _when(Object? iso) {
    if (iso == null) return null;
    final d = DateTime.parse(iso.toString()).toLocal();
    return '${shortDay(d)} à ${clock(d)}';
  }

  static String _join(Iterable<String?> parts) =>
      parts.where((p) => p != null && p.isNotEmpty).join(' · ');

  /// Horaire inchangé : seul un remplacement le garde.
  String? get kept => kind == 'replace' ? _when(_snapshot['starts_at']) : null;
  String get _rooms => ((_snapshot['rooms'] as List?) ?? const []).join(', ');
  String get before {
    if (kind != 'replace') {
      return _join([_when(_snapshot['starts_at']), _rooms]);
    }
    return _join([
      if (_proposed['room'] != null) _rooms,
      if (_proposed['teacher'] != null)
        ((_snapshot['teachers'] as List?) ?? const []).join(', '),
    ]);
  }

  String get after => _join([
    _when(_proposed['starts_at']),
    // un déplacement sans nouvelle salle garde l'actuelle
    _names['room']?.toString() ?? (kind == 'move' ? _rooms : null),
    if (kind == 'replace') _names['teacher']?.toString(),
  ]);
}

Pill stagePill(String stage) => switch (stage) {
  'submitted' => const Pill(
    'En attente d’accord',
    color: Color(0xFF8A5200),
    background: Color(0xFFFFF0D6),
  ),
  'applied' => const Pill(
    'Publiée',
    color: Ep.success,
    background: Ep.successBg,
  ),
  'rejected' => const Pill('Refusée', color: Ep.error, background: Ep.errorBg),
  'withdrawn' => const Pill('Retirée', color: Ep.muted),
  // accordée : les étapes internes du planificateur se résument à une attente
  _ => const Pill(
    'Accordée, à publier',
    color: Ep.royal,
    background: Ep.infoBg,
  ),
};

void _toast(BuildContext context, String text) => ScaffoldMessenger.of(context)
  ..hideCurrentSnackBar()
  ..showSnackBar(SnackBar(content: Text(text)));

class ChangesPage extends StatefulWidget {
  const ChangesPage({super.key, required this.state});
  final AppState state;
  @override
  State<ChangesPage> createState() => _ChangesPageState();
}

class _ChangesPageState extends State<ChangesPage> {
  int tab = 0;
  bool loading = true;
  String? error;

  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    try {
      await widget.state.loadChanges();
      error = null;
    } catch (e) {
      error = '$e';
    }
    if (mounted) setState(() => loading = false);
  }

  Future<void> withdraw(ChangeRequest c) async {
    final sure = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Retirer la demande ?'),
        content: Text('${c.action.$1} : ${c.course}'),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Garder'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Retirer'),
          ),
        ],
      ),
    );
    if (sure != true) return;
    String text;
    try {
      await widget.state.withdrawChange(c.id);
      text = 'Demande retirée.';
    } catch (e) {
      text = 'Demande non retirée : $e';
    }
    if (!mounted) return;
    setState(() {});
    _toast(context, text);
  }

  @override
  Widget build(BuildContext context) {
    final all = widget.state.changes;
    final open = all.where((c) => !c.closed).toList();
    final closed = all.where((c) => c.closed).toList();
    final shown = tab == 0 ? open : closed;
    return Scaffold(
      appBar: AppBar(title: const Text('Mes demandes')),
      body: SafeArea(
        top: false,
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 760),
            child: RefreshIndicator(
              onRefresh: load,
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
                children: [
                  SegmentTabs(
                    labels: [
                      'En cours (${open.length})',
                      'Terminées (${closed.length})',
                    ],
                    index: tab,
                    onChanged: (i) => setState(() => tab = i),
                  ),
                  const SizedBox(height: 14),
                  if (error != null)
                    Notice(
                      error!,
                      icon: Icons.cloud_off_rounded,
                      action: 'Réessayer',
                      onAction: load,
                    )
                  else if (loading && all.isEmpty)
                    const Padding(
                      padding: EdgeInsets.all(40),
                      child: Center(child: CircularProgressIndicator()),
                    )
                  else if (shown.isEmpty)
                    Notice(
                      tab == 0
                          ? 'Aucune demande en cours. Pour en faire une, ouvrez un cours et choisissez « Demander un changement ».'
                          : 'Aucune demande terminée.',
                      icon: Icons.event_repeat_rounded,
                    ),
                  for (final (i, c) in shown.indexed)
                    Reveal(
                      order: i,
                      child: _ChangeCard(
                        c,
                        onWithdraw: c.canWithdraw ? () => withdraw(c) : null,
                      ),
                    ),
                  if (tab == 0 && open.isNotEmpty)
                    const Padding(
                      padding: EdgeInsets.fromLTRB(4, 4, 4, 0),
                      child: Text(
                        'Votre planning change seulement après la publication.',
                        style: TextStyle(fontSize: 12.5, color: Ep.muted),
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
}

class _ChangeCard extends StatelessWidget {
  const _ChangeCard(this.c, {this.onWithdraw});
  final ChangeRequest c;
  final VoidCallback? onWithdraw;

  @override
  Widget build(BuildContext context) {
    const small = TextStyle(fontSize: 13.5, height: 1.4, color: Ep.ink);
    const struck = TextStyle(
      color: Ep.muted,
      decoration: TextDecoration.lineThrough,
    );
    final (label, icon) = c.action;
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: EpCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                SubjectTile(icon),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        label,
                        style: const TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w700,
                          color: Ep.blue,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        c.course,
                        style: const TextStyle(
                          fontSize: 16,
                          height: 1.3,
                          fontWeight: FontWeight.w700,
                          color: Ep.ink,
                        ),
                      ),
                      Text(
                        [
                          if (c.groups.isNotEmpty) c.groups,
                          'demandé le ${c.createdAt.day} ${fullMonth(c.createdAt)}',
                        ].join(' · '),
                        style: const TextStyle(fontSize: 13, color: Ep.muted),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            stagePill(c.stage),
            const SizedBox(height: 10),
            if (c.kept != null) Text(c.kept!, style: small),
            if (c.before.isNotEmpty)
              Text(
                c.before,
                semanticsLabel: 'Avant : ${c.before}',
                style: c.after.isEmpty && c.kind != 'cancel'
                    ? small
                    : small.merge(struck),
              ),
            if (c.after.isNotEmpty)
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Padding(
                    padding: EdgeInsets.only(top: 2, right: 4),
                    child: Icon(
                      Icons.arrow_forward_rounded,
                      size: 15,
                      color: Ep.blue,
                    ),
                  ),
                  Expanded(
                    child: Text(
                      c.after,
                      semanticsLabel: 'Demandé : ${c.after}',
                      style: small.copyWith(fontWeight: FontWeight.w700),
                    ),
                  ),
                ],
              ),
            const SizedBox(height: 6),
            Text('« ${c.reason} »', style: small),
            if (c.refusal != null)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Text(
                  'Motif du refus : ${c.refusal}',
                  style: small.copyWith(
                    color: Ep.error,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            if (onWithdraw != null)
              Padding(
                padding: const EdgeInsets.only(top: 12),
                child: OutlinedButton.icon(
                  onPressed: onWithdraw,
                  icon: const Icon(Icons.undo_rounded),
                  label: const Text('Retirer la demande'),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

/// Formulaire d'une séance. Se ferme avec `true` une fois la demande reçue par le serveur.
class ChangeFormPage extends StatefulWidget {
  const ChangeFormPage({super.key, required this.state, required this.session});
  final AppState state;
  final Session session;
  @override
  State<ChangeFormPage> createState() => _ChangeFormPageState();
}

class _ChangeFormPageState extends State<ChangeFormPage> {
  final reason = TextEditingController();

  /// Premier chargement : nature, salles ; [slots] suit la quinzaine affichée.
  Map<String, dynamic>? options;
  List<Map> slots = const [];
  String? error;
  bool loading = true, sending = false;

  /// Décalage de la quinzaine affichée, en nombre de quinzaines.
  int page = 0;
  String? kind, room;
  Map? slot;

  Session get s => widget.session;
  bool get timed => kind == 'move' || kind == 'makeup';
  List<Map> get rooms => ((options?['rooms'] as List?) ?? const []).cast<Map>();

  DateTime day(int page) {
    final now = widget.state.now();
    return DateTime(now.year, now.month, now.day + 14 * page);
  }

  bool get last {
    final until = DateTime.tryParse(options?['until']?.toString() ?? '');
    return until == null || day(page + 1).isAfter(until);
  }

  /// Salles proposées : celles libres au créneau choisi, ou à l'horaire actuel.
  List<Map> get freeRooms => timed
      ? [
          for (final r in rooms)
            if (((slot?['rooms'] as List?) ?? const []).contains(r['id'])) r,
        ]
      : [
          for (final r in rooms)
            if (r['free'] == true) r,
        ];

  /// Au créneau choisi, la première salle est la mieux adaptée (ordre du serveur).
  String? get chosenRoom {
    final free = freeRooms;
    if (free.any((r) => r['id'] == room)) return room;
    return timed && free.isNotEmpty ? free.first['id'].toString() : null;
  }

  bool get ready =>
      !sending &&
      reason.text.trim().isNotEmpty &&
      switch (kind) {
        'move' || 'makeup' => slot != null && chosenRoom != null,
        'room' => chosenRoom != null,
        'cancel' => true,
        _ => false,
      };

  @override
  void initState() {
    super.initState();
    load(0);
  }

  @override
  void dispose() {
    reason.dispose();
    super.dispose();
  }

  Future<void> load(int to) async {
    setState(() {
      loading = true;
      error = null;
      page = to;
      slot = null; // un horaire choisi reste toujours visible
    });
    try {
      final data = await widget.state.changeOptions(s.sessionId, day(to));
      if (!mounted || page != to) return;
      if (options == null) {
        options = data;
        final allowed = (data['kinds'] as List).cast<String>();
        kind = allowed.where(_kinds.containsKey).firstOrNull;
      }
      slots = (data['slots'] as List).cast<Map>();
    } catch (e) {
      if (!mounted || page != to) return;
      error = '$e';
    }
    setState(() => loading = false);
  }

  Future<void> send() async {
    final current = options!['session'] as Map;
    final teachers = (current['teachers'] as List).cast<Map>();
    final keeps = (current['rooms'] as List).any(
      (r) => (r as Map)['id'] == chosenRoom,
    );
    final proposed = switch (kind) {
      'move' => {
        'starts_at': slot!['starts_at'],
        if (!keeps) 'room': chosenRoom,
      },
      'makeup' => {
        'starts_at': slot!['starts_at'],
        'ends_at': slot!['ends_at'],
        'room': chosenRoom,
        'teacher': teachers.firstWhere(
          (t) => t['role'] == 'lead',
          orElse: () => teachers.first,
        )['id'],
      },
      'room' => {'room': chosenRoom},
      _ => <String, Object?>{},
    };
    setState(() => sending = true);
    try {
      await widget.state.askChange({
        'kind': kind == 'room' ? 'replace' : kind,
        'session': s.sessionId,
        if (kind == 'makeup') 'demand': s.demandId,
        'reason': reason.text.trim(),
        'proposed': proposed,
      });
      if (mounted) Navigator.of(context).pop(true);
    } catch (e) {
      if (!mounted) return;
      setState(() => sending = false);
      _toast(context, 'Demande non envoyée : $e');
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Demander un changement')),
    body: SafeArea(
      top: false,
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 760),
          child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
            keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
            children: [_course(), const SizedBox(height: 16), ..._body()],
          ),
        ),
      ),
    ),
    bottomNavigationBar: kind == null
        ? null
        : Material(
            color: Colors.white,
            shape: const Border(top: BorderSide(color: Ep.border)),
            child: SafeArea(
              top: false,
              child: Padding(
                // la barre reste au-dessus du clavier
                padding: EdgeInsets.fromLTRB(
                  16,
                  10,
                  16,
                  10 + MediaQuery.viewInsetsOf(context).bottom,
                ),
                child: FilledButton.icon(
                  onPressed: ready ? send : null,
                  icon: sending
                      ? const SizedBox.square(
                          dimension: 18,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Icon(Icons.send_rounded),
                  label: Text(sending ? 'Envoi…' : 'Envoyer la demande'),
                ),
              ),
            ),
          ),
  );

  Widget _course() => EpCard(
    child: Row(
      children: [
        SubjectTile(subjectIcon(s.modality)),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                '${s.course} (${s.modality})',
                style: const TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w700,
                  color: Ep.ink,
                ),
              ),
              Text(
                '${shortDay(s.start)} · ${span(s)} · ${s.roomLabel}',
                style: const TextStyle(fontSize: 13, color: Ep.muted),
              ),
            ],
          ),
        ),
      ],
    ),
  );

  List<Widget> _body() {
    if (options == null) {
      return [
        if (loading)
          const Padding(
            padding: EdgeInsets.all(40),
            child: Center(child: CircularProgressIndicator()),
          )
        else
          Notice(
            error ?? 'Réponse inattendue du serveur.',
            icon: Icons.cloud_off_rounded,
            action: 'Réessayer',
            onAction: () => load(page),
          ),
      ];
    }
    if (kind == null) {
      return [
        Notice(
          options!['pending'] == true
              ? 'Une demande est déjà en cours pour ce cours.'
              : 'Ce cours ne peut plus être changé : il est passé, déjà rattrapé ou n’est plus publié.',
        ),
      ];
    }
    final allowed = (options!['kinds'] as List).where(_kinds.containsKey);
    return [
      if (allowed.length > 1) ...[
        _title('Que voulez-vous faire ?'),
        for (final k in allowed) _choice(k as String),
        const SizedBox(height: 8),
      ],
      if (timed) ..._times(),
      if ((timed && slot != null) || kind == 'room') _roomField(),
      if (kind == 'cancel')
        const _Hint(
          Icons.warning_amber_rounded,
          'Les heures seront perdues tant qu’un rattrapage n’est pas demandé. Si vous connaissez déjà un autre horaire, choisissez plutôt « Déplacer ».',
        ),
      const SizedBox(height: 8),
      _title('Motif'),
      TextField(
        controller: reason,
        minLines: 2,
        maxLines: 4,
        maxLength: 500,
        textCapitalization: TextCapitalization.sentences,
        onChanged: (_) => setState(() {}),
        decoration: const InputDecoration(
          labelText: 'Motif de la demande',
          floatingLabelBehavior: FloatingLabelBehavior.never,
          helperText: 'Lu par le responsable pédagogique qui décide.',
        ),
      ),
    ];
  }

  Widget _title(String text) => Padding(
    padding: const EdgeInsets.only(bottom: 8),
    child: Text(
      text,
      style: const TextStyle(
        fontSize: 15,
        fontWeight: FontWeight.w700,
        color: Ep.ink,
      ),
    ),
  );

  Widget _choice(String k) {
    final on = kind == k;
    final (label, icon) = _kinds[k]!;
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Semantics(
        inMutuallyExclusiveGroup: true,
        checked: on,
        child: EpCard(
          radius: 13,
          border: on ? Ep.blue : Ep.border,
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          onTap: () => setState(() {
            kind = k;
            room = null;
          }),
          child: Row(
            children: [
              Icon(icon, color: on ? Ep.blue : Ep.navy),
              const SizedBox(width: 14),
              Expanded(
                child: Text(
                  label,
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w600,
                    color: on ? Ep.blue : Ep.ink,
                  ),
                ),
              ),
              Icon(
                on
                    ? Icons.radio_button_checked_rounded
                    : Icons.radio_button_off_rounded,
                color: on ? Ep.blue : const Color(0xFF8A9BC0),
              ),
            ],
          ),
        ),
      ),
    );
  }

  List<Widget> _times() {
    final byDay = <DateTime, List<Map>>{};
    for (final x in slots) {
      final d = DateTime.parse(x['starts_at'].toString()).toLocal();
      byDay.putIfAbsent(DateTime(d.year, d.month, d.day), () => []).add(x);
    }
    final from = day(page);
    final to = DateTime(from.year, from.month, from.day + 13);
    return [
      _title('Horaires libres'),
      const Text(
        'Vous et les étudiants êtes libres, et une salle adaptée aussi.',
        style: TextStyle(fontSize: 13, color: Ep.muted),
      ),
      const SizedBox(height: 4),
      Row(
        children: [
          IconButton(
            tooltip: 'Deux semaines avant',
            onPressed: page == 0 || loading ? null : () => load(page - 1),
            icon: const Icon(Icons.chevron_left_rounded),
          ),
          Expanded(
            child: Text(
              'Du ${from.day} ${fullMonth(from)} au ${to.day} ${fullMonth(to)}',
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontWeight: FontWeight.w700,
                color: Ep.ink,
              ),
            ),
          ),
          IconButton(
            tooltip: 'Deux semaines après',
            onPressed: last || loading ? null : () => load(page + 1),
            icon: const Icon(Icons.chevron_right_rounded),
          ),
        ],
      ),
      if (loading)
        const Padding(
          padding: EdgeInsets.all(24),
          child: Center(child: CircularProgressIndicator()),
        )
      else if (error != null)
        Notice(
          error!,
          icon: Icons.cloud_off_rounded,
          action: 'Réessayer',
          onAction: () => load(page),
        )
      else if (slots.isEmpty)
        const Padding(
          padding: EdgeInsets.symmetric(vertical: 14),
          child: Text(
            'Aucun horaire libre sur ces deux semaines.',
            textAlign: TextAlign.center,
            style: TextStyle(color: Ep.muted),
          ),
        )
      else ...[
        for (final MapEntry(key: d, value: list) in byDay.entries) ...[
          Padding(
            padding: const EdgeInsets.only(top: 8, bottom: 6),
            child: Text(
              fullDay(d),
              style: const TextStyle(fontSize: 14, color: Ep.ink),
            ),
          ),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [for (final x in list) _slot(x)],
          ),
        ],
        if (slots.any((x) => x['outside'] == true))
          const Padding(
            padding: EdgeInsets.only(top: 10),
            child: Text(
              '* En dehors de vos disponibilités déclarées.',
              style: TextStyle(fontSize: 12.5, color: Ep.muted),
            ),
          ),
      ],
      const SizedBox(height: 16),
    ];
  }

  Widget _slot(Map x) {
    final on = slot?['starts_at'] == x['starts_at'];
    final a = DateTime.parse(x['starts_at'].toString()).toLocal();
    final b = DateTime.parse(x['ends_at'].toString()).toLocal();
    return ChoiceChip(
      selected: on,
      showCheckmark: false,
      materialTapTargetSize: MaterialTapTargetSize.padded,
      onSelected: (_) => setState(() {
        slot = x;
        room = null;
      }),
      label: Text(
        '${clock(a)} – ${clock(b)}${x['outside'] == true ? ' *' : ''}',
      ),
      labelStyle: TextStyle(
        fontSize: 14,
        fontWeight: FontWeight.w700,
        fontFeatures: Ep.tabular,
        color: on ? Colors.white : Ep.ink,
      ),
      backgroundColor: Colors.white,
      selectedColor: Ep.blue,
      side: BorderSide(color: on ? Ep.blue : const Color(0xFFB8CEF8)),
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 8),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(11)),
    );
  }

  Widget _roomField() {
    final current = ((options!['session'] as Map)['rooms'] as List)
        .map((r) => (r as Map)['id'])
        .toSet();
    final free = freeRooms;
    if (free.isEmpty) {
      return const _Hint(
        Icons.info_outline_rounded,
        'Aucune autre salle adaptée n’est libre à cet horaire.',
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _title(timed ? 'Salle' : 'Nouvelle salle'),
        DropdownButtonFormField<String>(
          // reconstruit quand le créneau change la liste
          key: ValueKey('$kind-${slot?['starts_at']}'),
          initialValue: chosenRoom,
          isExpanded: true,
          hint: const Text('Choisir une salle'),
          items: [
            for (final r in free)
              DropdownMenuItem(
                value: r['id'].toString(),
                child: Text(
                  '${r['code']} (${r['capacity']} places)${current.contains(r['id']) ? ', actuelle' : ''}',
                  overflow: TextOverflow.ellipsis,
                ),
              ),
          ],
          onChanged: (v) => setState(() => room = v),
        ),
        const SizedBox(height: 8),
      ],
    );
  }
}

class _Hint extends StatelessWidget {
  const _Hint(this.icon, this.text);
  final IconData icon;
  final String text;
  @override
  Widget build(BuildContext context) => Container(
    margin: const EdgeInsets.only(bottom: 8),
    padding: const EdgeInsets.all(12),
    decoration: BoxDecoration(
      color: const Color(0xFFFFF6E5),
      borderRadius: BorderRadius.circular(12),
      border: Border.all(color: const Color(0xFFF5DDAE)),
    ),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(icon, size: 20, color: const Color(0xFF8A5200)),
        const SizedBox(width: 10),
        Expanded(
          child: Text(
            text,
            style: const TextStyle(
              fontSize: 13.5,
              height: 1.4,
              color: Color(0xFF6B4000),
            ),
          ),
        ),
      ],
    ),
  );
}
