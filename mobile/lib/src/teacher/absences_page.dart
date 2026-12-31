/* Absences : ce que l'enseignant a déclaré, et le formulaire.
   Déclarer bloque toute nouvelle séance sur la période ; les séances déjà
   publiées restent au planning jusqu'à ce que la scolarité les traite. */
import 'package:flutter/material.dart';

import '../app_state.dart';
import '../theme.dart';
import 'models.dart';
import 'widgets.dart';

bool _midnight(DateTime d) => d.hour == 0 && d.minute == 0;

/// « Jeudi 14 janvier », « Du … au … », avec les heures si la journée n'est pas entière.
String absenceSpan(DateTime from, DateTime to) {
  if (_midnight(from) && _midnight(to)) {
    final last = DateTime(to.year, to.month, to.day - 1);
    return sameDay(from, last)
        ? fullDay(from)
        : 'Du ${shortDay(from).toLowerCase()} au ${shortDay(last).toLowerCase()}';
  }
  return sameDay(from, to)
      ? '${fullDay(from)}, ${clock(from)} – ${clock(to)}'
      : 'Du ${moment(from).toLowerCase()} au ${moment(to).toLowerCase()}';
}

/// Séances publiées que cette période empêche.
List<Session> missedBy(AppState state, DateTime from, DateTime to) => state
    .sessions
    .where((s) => !s.lost && s.start.isBefore(to) && s.end.isAfter(from))
    .toList();

class AbsencesPage extends StatefulWidget {
  const AbsencesPage({super.key, required this.state, required this.onOpen});
  final AppState state;
  final ValueChanged<Session> onOpen;
  @override
  State<AbsencesPage> createState() => _AbsencesPageState();
}

class _AbsencesPageState extends State<AbsencesPage> {
  bool loading = true;
  String? error;

  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    try {
      await widget.state.loadAbsences();
      error = null;
    } catch (e) {
      error = '$e';
    }
    if (mounted) setState(() => loading = false);
  }

  Future<void> declare() async {
    final hit = await Navigator.of(
      context,
    ).push(epRoute<int>(AbsenceFormPage(state: widget.state)));
    if (hit == null || !mounted) return;
    setState(() {});
    toast(
      context,
      hit == 0
          ? 'Absence déclarée. Aucun cours publié n’est touché.'
          : 'Absence déclarée. La scolarité a $hit cours à traiter.',
    );
  }

  Future<void> cancel(Map<String, dynamic> b) async {
    final sure = await confirm(
      context,
      'Annuler cette absence ?',
      'Vous serez de nouveau considéré comme disponible. La scolarité en est prévenue.',
      yes: 'Annuler l’absence',
      no: 'Garder',
    );
    if (!sure) return;
    String text;
    try {
      await widget.state.cancelAbsence(b['id'].toString());
      text = 'Absence annulée.';
    } catch (e) {
      text = 'Absence non annulée : $e';
    }
    if (!mounted) return;
    setState(() {});
    toast(context, text);
  }

  @override
  Widget build(BuildContext context) {
    final all = widget.state.absences;
    return EpPage(
      title: 'Mes absences',
      onRefresh: load,
      bottom: FilledButton.icon(
        onPressed: declare,
        icon: const Icon(Icons.add_rounded),
        label: const Text('Déclarer une absence'),
      ),
      children: [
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
        else if (all.isEmpty)
          const Notice(
            'Aucune absence déclarée. Prévenez la scolarité dès que vous savez que vous serez absent.',
            icon: Icons.event_busy_outlined,
          ),
        for (final (i, b) in all.indexed) Reveal(order: i, child: _card(b)),
      ],
    );
  }

  Widget _card(Map<String, dynamic> b) {
    final from = DateTime.parse(b['from'].toString()).toLocal();
    final to = DateTime.parse(b['to'].toString()).toLocal();
    final active = b['state'] == 'active';
    final hit = active ? const <Session>[] : missedBy(widget.state, from, to);
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: EpCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const SubjectTile(Icons.event_busy_outlined),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        absenceSpan(from, to),
                        style: const TextStyle(
                          fontSize: 16,
                          height: 1.3,
                          fontWeight: FontWeight.w700,
                          color: Ep.ink,
                        ),
                      ),
                      Text(
                        '${b['reason']}',
                        style: const TextStyle(fontSize: 13.5, color: Ep.muted),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            active
                ? const Pill(
                    'Prise en compte',
                    color: Ep.success,
                    background: Ep.successBg,
                  )
                : const Pill(
                    'Déclarée, à traiter par la scolarité',
                    color: Color(0xFF8A5200),
                    background: Color(0xFFFFF0D6),
                  ),
            if (hit.isNotEmpty) ...[
              PartTitle('${hit.length} cours encore au planning'),
              for (final s in hit)
                InkWell(
                  borderRadius: BorderRadius.circular(10),
                  onTap: () => widget.onOpen(s),
                  child: SessionLine(s, open: true),
                ),
              Text(
                hit.length == 1
                    ? 'Touchez-le pour proposer un autre horaire.'
                    : 'Touchez un cours pour proposer un autre horaire.',
                style: TextStyle(fontSize: 12.5, color: Ep.muted),
              ),
            ],
            if (!active)
              Padding(
                padding: const EdgeInsets.only(top: 12),
                child: OutlinedButton.icon(
                  onPressed: () => cancel(b),
                  icon: const Icon(Icons.undo_rounded),
                  label: const Text('Annuler l’absence'),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

/// Une séance sur une ligne : quand, quoi, où.
class SessionLine extends StatelessWidget {
  const SessionLine(this.session, {super.key, this.open = false});
  final Session session;
  final bool open;
  @override
  Widget build(BuildContext context) => ConstrainedBox(
    constraints: const BoxConstraints(minHeight: 48),
    child: Row(
      children: [
        Expanded(
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                '${shortDay(session.start)} · ${span(session)}',
                style: const TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w700,
                  color: Ep.blue,
                  fontFeatures: Ep.tabular,
                ),
              ),
              Text(
                '${session.course} (${session.modality}) · ${session.groups}',
                style: const TextStyle(fontSize: 13.5, color: Ep.ink),
              ),
            ],
          ),
        ),
        if (open)
          const Icon(Icons.chevron_right_rounded, color: Color(0xFF8A9BC0)),
      ],
    ),
  );
}

/// Se ferme avec le nombre de séances touchées, une fois reçue par le serveur.
class AbsenceFormPage extends StatefulWidget {
  const AbsenceFormPage({super.key, required this.state});
  final AppState state;
  @override
  State<AbsenceFormPage> createState() => _AbsenceFormPageState();
}

class _AbsenceFormPageState extends State<AbsenceFormPage> {
  final reason = TextEditingController();
  late DateTime first = _today, last = _today;
  bool whole = true, sending = false;
  TimeOfDay start = const TimeOfDay(hour: 8, minute: 0);
  TimeOfDay end = const TimeOfDay(hour: 18, minute: 0);

  DateTime get _today {
    final n = widget.state.now();
    return DateTime(n.year, n.month, n.day);
  }

  DateTime get from => whole
      ? first
      : DateTime(first.year, first.month, first.day, start.hour, start.minute);
  DateTime get to => whole
      ? DateTime(last.year, last.month, last.day + 1)
      : DateTime(last.year, last.month, last.day, end.hour, end.minute);
  bool get valid => to.isAfter(from);

  @override
  void dispose() {
    reason.dispose();
    super.dispose();
  }

  Future<void> pickDay(bool isFirst) async {
    final d = await showDatePicker(
      context: context,
      initialDate: isFirst ? first : last,
      // une maladie se déclare parfois au retour
      firstDate: isFirst ? _today.subtract(const Duration(days: 31)) : first,
      lastDate: DateTime(_today.year + 1, _today.month, _today.day),
      helpText: isFirst ? 'Premier jour d’absence' : 'Dernier jour d’absence',
    );
    if (d == null || !mounted) return;
    setState(() {
      if (isFirst) {
        first = d;
        if (last.isBefore(d)) last = d;
      } else {
        last = d;
      }
    });
  }

  Future<void> pickTime(bool isStart) async {
    final t = await showTimePicker(
      context: context,
      initialTime: isStart ? start : end,
      helpText: isStart ? 'À partir de' : 'Jusqu’à',
    );
    if (t != null && mounted) setState(() => isStart ? start = t : end = t);
  }

  Future<void> send() async {
    setState(() => sending = true);
    try {
      final hit = await widget.state.declareAbsence(
        from,
        to,
        reason.text.trim(),
      );
      if (mounted) Navigator.of(context).pop(hit);
    } catch (e) {
      if (!mounted) return;
      setState(() => sending = false);
      toast(context, 'Absence non déclarée : $e');
    }
  }

  @override
  Widget build(BuildContext context) {
    final hit = valid ? missedBy(widget.state, from, to) : const <Session>[];
    return EpPage(
      title: 'Déclarer une absence',
      bottom: SendButton(
        'Déclarer l’absence',
        icon: Icons.send_rounded,
        busy: sending,
        onPressed: valid && reason.text.trim().isNotEmpty ? send : null,
      ),
      children: [
        const PartTitle('Quand serez-vous absent ?'),
        const SizedBox(height: 4), // place du libellé posé sur le cadre
        Row(
          children: [
            Expanded(
              child: _Pick(
                'Du',
                dayLabel(first),
                Icons.calendar_today_outlined,
                () => pickDay(true),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: _Pick(
                'Au',
                dayLabel(last),
                Icons.calendar_today_outlined,
                () => pickDay(false),
              ),
            ),
          ],
        ),
        SwitchListTile(
          contentPadding: const EdgeInsets.symmetric(horizontal: 4),
          title: const Text(
            'Journées entières',
            style: TextStyle(
              fontSize: 15,
              fontWeight: FontWeight.w600,
              color: Ep.ink,
            ),
          ),
          value: whole,
          onChanged: (v) => setState(() => whole = v),
        ),
        if (!whole)
          Row(
            children: [
              Expanded(
                child: _Pick(
                  'À partir de',
                  _hour(start),
                  Icons.schedule_rounded,
                  () => pickTime(true),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: _Pick(
                  'Jusqu’à',
                  _hour(end),
                  Icons.schedule_rounded,
                  () => pickTime(false),
                ),
              ),
            ],
          ),
        if (!valid)
          const Padding(
            padding: EdgeInsets.only(top: 8),
            child: Text(
              'La fin doit suivre le début.',
              style: TextStyle(color: Ep.error, fontWeight: FontWeight.w600),
            ),
          ),
        const SizedBox(height: 8),
        const PartTitle('Cours touchés'),
        if (hit.isEmpty)
          Text(
            widget.state.offline
                ? 'Aucun d’après le dernier planning lu.'
                : 'Aucun cours publié sur cette période.',
            style: const TextStyle(color: Ep.muted),
          )
        else ...[
          EpCard(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
            child: Column(
              children: [
                for (final (i, s) in hit.indexed) ...[
                  if (i > 0) const Divider(height: 1),
                  SessionLine(s),
                ],
              ],
            ),
          ),
          const SizedBox(height: 10),
          Hint(
            Icons.info_outline_rounded,
            '${hit.length == 1 ? 'Ce cours reste au planning jusqu’à ce que la scolarité le déplace ou l’annule.' : 'Ces cours restent au planning jusqu’à ce que la scolarité les déplace ou les annule.'} Elle est prévenue tout de suite.',
          ),
        ],
        const SizedBox(height: 8),
        const PartTitle('Motif'),
        TextField(
          controller: reason,
          minLines: 2,
          maxLines: 4,
          maxLength: 500,
          textCapitalization: TextCapitalization.sentences,
          onChanged: (_) => setState(() {}),
          decoration: const InputDecoration(
            labelText: 'Motif de l’absence',
            floatingLabelBehavior: FloatingLabelBehavior.never,
            helperText:
                'Lu par la scolarité. Restez général si c’est personnel.',
            helperMaxLines: 2,
          ),
        ),
      ],
    );
  }

  static String _hour(TimeOfDay t) =>
      '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}';
}

/// Champ qui ouvre un sélecteur.
class _Pick extends StatelessWidget {
  const _Pick(this.label, this.value, this.icon, this.onTap);
  final String label, value;
  final IconData icon;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    child: InkWell(
      borderRadius: BorderRadius.circular(12),
      onTap: onTap,
      child: InputDecorator(
        decoration: InputDecoration(
          labelText: label,
          suffixIcon: Icon(icon, size: 20, color: Ep.blue),
        ),
        child: FittedBox(
          fit: BoxFit.scaleDown,
          alignment: Alignment.centerLeft,
          child: Text(
            value,
            style: const TextStyle(
              fontSize: 15,
              fontWeight: FontWeight.w600,
              color: Ep.ink,
              fontFeatures: Ep.tabular,
            ),
          ),
        ),
      ),
    ),
  );
}
